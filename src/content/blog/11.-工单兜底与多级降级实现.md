---
title: "11. 工单兜底与多级降级实现"
description: "AI 解决不了问题，或者用户直接要人工，系统得有个体面的收场——不是甩一句\"请求失败\"，而是带着 AI 已经查到的诊断上下文，自动建一张工单转人工。这一篇动手实现工单兜底和多级降级：先写建单工具，再写把诊断证据打包成工单的 create…"
pubDate: 2026-12-22
category: "AI 应用开发"
tags: [Agent, MySQL]
draft: true
---
# 11. 工单兜底与多级降级实现

AI 解决不了问题，或者用户直接要人工，系统得有个体面的收场——不是甩一句"请求失败"，而是带着 AI 已经查到的诊断上下文，自动建一张工单转人工。这一篇动手实现工单兜底和多级降级：先写建单工具，再写把诊断证据打包成工单的 `create_from_context`，然后写多级兜底的规则话术，最后看它们在编排里怎么被触发。

跟着这一篇做完，你会得到一套兜底机制：需要人工时自动建单（带 AI 诊断摘要），整条链路崩了也能返回规则话术加工单号、不白屏。

## 1. 流程梳理

兜底分两个层面。一是建单：专业 Agent 判断证据不足、用户要求人工、或高风险操作时，把已收集的诊断上下文打包成工单转人工。二是多级降级：从单 Agent 异常隔离，到 RAG 无命中转人工，到工具超时降级，一直到整条管线崩溃后的规则话术加自动建单——每一级有确定的降级动作。

工单兜底的多个触发源：

![图片展示了工单兜底的触发源及流程。专业Agent、用户/租户、环境信息等触发源，经create_from_context打包上下文后，统一收口至create_ticket工具，写入MySQL Ticket表，生成工单记录。其中，专业Agent触发时，证据不足；用户触发时，人工/高风险；环境信息触发时，整图崩溃。此图与文档中工单兜底触发源的介绍相呼应，直观呈现了触发源与流程的关系。](https://cdn.example.com/blog/XS7JbhXxZok4zFxQiObcFrpunsg.png)

代码涉及三块：`ticket_tools.py` 是建单工具、`ticket.py` 是建单 Agent（打包上下文）、`fallback.py` 是多级兜底的规则话术。按"先写工具、再写建单、然后写兜底话术、最后看编排触发"的顺序，这一篇分四步：

| 步骤 | 创建/编辑的文件 | 做什么 |
|-|-|-|
| 第一步 | `backend/app/tools/ticket_tools.py` | create_ticket/query_ticket 工具 + 高风险占位 |
| 第二步 | `backend/app/agents/ticket.py` | `create_from_context`：打包诊断证据建单 |
| 第三步 | `backend/app/guardrail/fallback.py` | 多级兜底分级 + rule_reply 规则话术 |
| 第四步 | `backend/app/agents/supervisor.py` | 兜底在编排里的触发：按需建单 + 管线级兜底 |

## 2. 第一步：建单工具

创建 `backend/app/tools/ticket_tools.py`，写 `create_ticket` 工具，真实写入 MySQL 的 Ticket 表：

```Python
async def create_ticket(args: dict, ctx: ToolContext) -> dict:
    """创建技术支持工单（含 AI 诊断摘要与证据）。"""
    ticket_id = "tk_" + datetime(2026, 6, 15).strftime("%Y%m%d") + "_" + uuid.uuid4().hex[:6]
    async with AsyncSessionLocal() as s:
        s.add(Ticket(
            ticket_id=ticket_id, tenant_id=ctx.tenant_id,
            user_id=args.get("user_id", ""),
            category=args.get("category", "其它"), priority=args.get("priority", "P2"),
            status="new", title=args.get("title", "技术支持工单"),
            summary=args.get("summary", ""),
            related_request_ids=args.get("related_request_ids", []),
            related_endpoint=args.get("related_endpoint"), error_code=args.get("error_code"),
            evidence=args.get("evidence", ""), ai_diagnosis=args.get("ai_diagnosis", ""),
            conversation_id=args.get("conversation_id"),
        ))
        await s.commit()
    return {"ticket_id": ticket_id, "status": "new", "priority": args.get("priority", "P2")}
```

工单 ID 用 `tk_日期_随机` 格式。tenant_id 来自 ctx 保证租户归属，status 默认 new。关键是 `evidence` 和 `ai_diagnosis` 这两个字段——它们把 AI 已经查到的证据和诊断结论随工单落库，这是后面"人工接手不用从头问"的基础。

同文件里还有 `query_ticket`（按 ticket_id 查状态，带租户校验）和三个高风险占位工具，注册写法和工具调用篇一致

```Python
# 高风险工具：注册但标记 high_risk，不暴露给 AI
for _name, _desc in [("reset_api_key", "重置 API Key"),
                     ("change_plan", "变更套餐"), ("refund", "退款/账单调整")]:
    register(ToolSpec(name=_name, description=_desc, parameters={"type": "object", "properties": {}},
                      func=_high_risk_blocked, high_risk=True, category="high_risk"))
```

create_ticket 的 register 里 description 写"当问题无法自助解决、需人工介入或用户要求人工时"创建工单，required 是 title/category/summary。工具有了，下一步写打包上下文的建单 Agent。

## 3. 第二步：打包诊断证据建单

创建 `backend/app/agents/ticket.py`，写 `create_from_context`。它的职责是把诊断上下文组织好、调 create_ticket 工具。先看意图到工单类型的映射：

```Python
# 意图 -> 工单类型 / 默认优先级
CATEGORY_MAP = {
    "api_error": ("API报错", "P1"),
    "rate_limit": ("API报错", "P1"),
    "billing": ("套餐账单", "P2"),
    "data_quality": ("数据质量", "P2"),
    "ticket": ("故障投诉", "P2"),
    "doc_qa": ("咨询", "P3"),
}
```

不同意图对应不同工单类型和默认优先级——API 报错是 P1（高），账单、数据质量是 P2，咨询是 P3。建单函数据此自动分类定级：

```Python
async def create_from_context(*, query, intent, entities, ai_diagnosis, evidence,
                              ctx, user_id, conversation_id) -> TicketResult:
    # 按意图映射工单类型与优先级，未知意图按低优先级咨询处理
    category, priority = CATEGORY_MAP.get(intent, ("咨询", "P3"))
    request_ids = [entities["request_id"]] if entities.get("request_id") else []
    title = query.strip()[:60] or f"{category}工单"

    args = {
        "title": title, "category": category, "priority": priority,
        "summary": query.strip()[:500],
        "related_request_ids": request_ids,
        "related_endpoint": entities.get("endpoint"),
        "error_code": entities.get("error_code"),
        "evidence": json.dumps(evidence, ensure_ascii=False)[:2000],
        "ai_diagnosis": (ai_diagnosis or "")[:2000],
        "user_id": user_id, "conversation_id": conversation_id,
    }
    # 经工具中心建单，证据与诊断随单落库
    r = await execute("create_ticket", args, ctx)
    if not r["ok"]:
        return TicketResult(ticket_id=None, message=f"工单创建失败：{r.get('error')}")
    tid = r["data"]["ticket_id"]
    return TicketResult(ticket_id=tid,
        message=f"已为你创建工单 {tid}（{category}，优先级 {priority}），技术支持会尽快跟进。")
```

它把传进来的诊断结论 `ai_diagnosis`、证据 `evidence`、关联的 request_id、错误码、接口都打包进 args，调 `execute("create_ticket", ...)` 建单（走统一工具入口，带落库和脱敏）。`evidence` 序列化成 JSON 并截断 2000 字。建单成功返回工单号和友好提示，失败返回错误。

这里的核心价值是：工单不是一句"用户报了个问题"，而是带着 AI 已经查到的结论和证据。人工打开工单时，能直接看到"AI 已经诊断到这一步、证据如下"，不用重读完整会话、不用再找用户要 request_id。

![图片展示了“create_from_context打包上下文”流程。从意图（intent）经CATEGORY_MAP映射到类别和优先级，再到entities（request_id、endpoint/error_code）、AI诊断、证据等信息，通过“打包”操作，将这些信息组装成args。最终执行“create_ticket”操作，将工单卡片（Ticket）存入MySQL。该图与上下文紧密相关，直观呈现了建单函数据自动分类定级时，诊断结论、证据等信息打包成args并建单的整个流程。](https://cdn.example.com/blog/LXz1bx4OMo0oZmxODLecNOwJnnd.png)

建单有了，下一步写整条链路崩溃时的兜底话术。

## 4. 第三步：多级兜底话术

创建 `backend/app/guardrail/fallback.py`。整套兜底分七级，从轻到重，模块注释写得很清楚：

```Python
"""多级兜底策略。
层级：
1. LLM 瞬时失败 → 自动重试（见 llm.client 的 @_retry）。
2. 单个 Agent 异常 → 在编排中被 try/except 隔离，不影响整体。
3. RAG 无命中 → doc_rag 返回不确定提示并建议转人工。
4. 意图低置信 / 缺关键信息 → 进入澄清追问。
5. 工具超时/失败 → registry 返回降级结果，Agent 据此提示证据不足并可建单。
6. 用户要求人工 / 高风险操作 → 创建工单转人工。
7. 整个编排不可恢复异常 → 规则兜底回复 + 自动建单（本模块）。
"""
```

前六级散落在前面各篇实现里（重试在 LLM 客户端、单 Agent 隔离在编排、RAG 无命中在 doc_rag、澄清在意图节点、工具超时在 registry）。本模块负责最后一级——整条编排崩溃时的规则话术：

```Python
RULE_REPLIES = {
    "api_error": "抱歉，诊断服务暂时不可用。我已为你登记问题并转交人工技术支持，请稍候。",
    "rate_limit": "抱歉，诊断服务暂时不可用。常见的 429 处理是本地限速 + 指数退避重试，必要时升级套餐。我已转交人工进一步核查。",
    "billing": "抱歉，账单服务暂时不可用。我已登记你的账单问题并转交人工处理。",
    # ... data_quality / doc_qa / ticket / chitchat
}
DEFAULT_RULE_REPLY = "抱歉，服务暂时不可用。我已登记你的问题并转交人工技术支持，请稍候。"

def rule_reply(intent: str | None) -> str:
    return RULE_REPLIES.get(intent or "", DEFAULT_RULE_REPLY)
```

`rule_reply` 按意图查一张预置话术表，查不到返回默认话术。为什么是查表而不是再调一次模型？因为这是最后兜底——模型链路本身可能就是崩的源头，这时候再调模型很可能二次失败。规则话术是纯字符串查表，不依赖任何外部服务，绝对不会再出错。越是底层的兜底，越要简单可靠。

多级兜底分级如下图所示：

![这张图展示了工单兜底的五级分级机制，是对文档中“第三步：多级兜底话术”模块的对应说明，从第1层到第5层，按严重程度由轻到重排序，各层级对应不同的异常场景与处理逻辑。第1层针对LLM瞬时失败，触发自动重试；第2层处理单Agent异常，仅隔离问题不影响整体；第3层针对RAG无命中或低置信度问题，需转人工处理；第4层聚焦工具超时、不可用等故障，做降级提示；第5层针对管线级异常，通过规则话术自动建单与提报。整个机制通过多级兜底确保绝对不会出现“不白屏”的最终保障，不同层级对应不同的故障场景，且均采用对应可靠的处理方式，避免二次失败。](https://cdn.example.com/blog/GFWEbovXEolKKqxtEOEcAmoknBb.png)

话术有了，下一步看这些兜底在编排里怎么被触发。

## 5. 第四步：兜底在编排里的触发

兜底不是孤立的，它在编排管线里有两个触发点。一是 specialists 节点收集到 need_ticket/need_human 后，ticket 节点按需建单：

```Python
# ticket_node 里：
need_ticket = state.get("pending_ticket") or state.get("need_human")
if not need_ticket:
    return {}
# ... 取诊断结论作为上下文
tk = await ticket.create_from_context(
    query=state["query"], intent=state["intent"], entities=state.get("entities", {}),
    ai_diagnosis=ai_diag, evidence=evidence, ctx=ctx,
    user_id=state.get("user_id", ""), conversation_id=state["conversation_id"])
return {"ticket_id": tk.ticket_id, "ticket_message": tk.message}
```

哪个专业 Agent 报了证据不足（need_ticket）或要转人工（need_human），就调 `create_from_context` 把它的诊断结论和证据打包建单。

二是 run 入口的管线级兜底——整图崩溃时用 rule_reply 加自动建单：

```Python
# run 里：
try:
    final = await graph.ainvoke(init)
except Exception as e:  # 管线级兜底：规则回复 + 自动建单转人工
    trace.step("fallback", status="error", error=f"{type(e).__name__}: {e}")
    tk = await ticket.create_from_context(
        query=query, intent="ticket", entities={}, ai_diagnosis="",
        evidence={"pipeline_error": f"{type(e).__name__}: {e}"}, ctx=ctx,
        user_id=user_id, conversation_id=conversation_id)
    await trace.persist()
    return {"answer": f"{fallback.rule_reply(None)}（工单号 {tk.ticket_id}）",
            "need_human": True, "ticket_id": tk.ticket_id, ...}
```

注意这里把异常信息当作 `pipeline_error` 记进工单 evidence，人工接手能看到崩在哪。`rule_reply(None)` 拿默认话术，拼上工单号返回。可以看到，不管是正常路径的按需建单，还是异常路径的兜底建单，都收口到同一个 `create_from_context`——建单逻辑只有一处。

至此工单兜底和多级降级就完整了。

## 6. 运行验证

直接调 `create_from_context` 建一张工单，验证诊断上下文随单落库：

```Python
import asyncio
from app.agents import ticket
from app.tools.registry import ToolContext

async def main():
    ctx = ToolContext(tenant_id="t_acme", trace_id="test", is_internal=False)
    r = await ticket.create_from_context(
        query="接口返回数据和官网不一致", intent="data_quality",
        entities={"request_id": "req_abc", "endpoint": "/v1/idcard/verify"},
        ai_diagnosis="初步判断为数据同步延迟，建议人工核查", evidence={"call_log": {"http_status": 200}},
        ctx=ctx, user_id="u_acme_dev", conversation_id="conv_test")
    print("ticket_id:", r.ticket_id)
    print("message:", r.message)

asyncio.run(main())
```

预期输出——建单成功，返回工单号和分类（data_quality→数据质量 P2）：

```Plain Text
ticket_id: tk_20260615_a1b2c3
message: 已为你创建工单 tk_20260615_a1b2c3（数据质量，优先级 P2），技术支持会尽快跟进。
```

工单号生成、意图正确映射成"数据质量 P2"，说明建单链路通了。去 Ticket 表查这条记录，能看到 ai_diagnosis 和 evidence 字段都落了库——这正是人工接手时要看的诊断上下文。

## 7. 小结

工单兜底的实现重点不在"建一张单"本身，而在 `create_from_context` 把 AI 已收集的诊断结论、证据、关联 request_id 一并打包进工单。传统人工客服最耗时的不是解决问题，而是反复跟客户要 request_id、要调用时间；建单时把这些上下文一次补全，人工接手就能直接看证据下手。这也是 evidence、ai_diagnosis 这两个工单字段存在的意义。

多级兜底的实现思路是按严重程度分级、每级有确定的降级动作，而不是对每种失败临时打补丁。最值得记的是最底层那级——整条链路崩了用纯字符串查表的规则话术，不调模型、不依赖任何外部服务。原因很实际：兜底是最后防线，而模型链路本身可能就是故障源，越底层的兜底越要简单到不可能再失败。建单虽然出现在主动转人工、证据不足、管线崩溃多个场景，但都收口到一个 create_from_context，保证这条"永不裸奔"的退路只有一处实现、不会各写各的。