---
title: "14. 可观测与成本实现"
description: "多 Agent 系统出了 Badcase，一轮请求走了哪几个 Agent、各花了多久、哪一步出错了，全藏在异步调用里。这一篇动手实现可观测：写一个轻量的链路采集器，把每个节点的耗时、token、命中文档、状态逐条记下来落库，再写按租户统…"
pubDate: 2026-12-22
category: "AI 应用开发"
tags: [Agent]
draft: true
---
# 14. 可观测与成本实现

多 Agent 系统出了 Badcase，一轮请求走了哪几个 Agent、各花了多久、哪一步出错了，全藏在异步调用里。这一篇动手实现可观测：写一个轻量的链路采集器，把每个节点的耗时、token、命中文档、状态逐条记下来落库，再写按租户统计 token 的成本逻辑，最后写查询接口供前端画链路图。

跟着这一篇做完，你会得到一套链路追踪：每次请求一个 trace_id、逐节点落库，能按 trace_id 查详情、按 request_id 或工单号反查，还能按租户算 token 成本。

## 1. 流程梳理

可观测的核心抽象是：一次请求等于一个 trace，一个 trace 由若干有序的 step 组成，每个 step 对应链路里一个节点。请求过程中 `TraceCollector` 逐节点采集耗时、token、状态等，请求结束 persist 落库到 agent_trace 表。成本这条线复用 trace 聚合好的总 token，按租户记进 token_usage 表。最后查询接口把数据取出来供前端可视化。

![图片展示了TraceCollector逐节点采集一次请求的Trace流程。用户发起请求生成trace_id，trace_id为trace_a1b2c3d4e5f67890，全链路共享同一trace_id。流程依次经过inter_router、api_diagnostic、billing、doc_reg、summarize、security等步骤，每个步骤有耗时、Token用量、命中知识/文档数量等KPI示例。箭头和数字序号标识了各步骤，绿色、红色标识执行状态，直观呈现了请求在各环节的执行情况。](https://cdn.example.com/blog/JxSLbNpVRob92gx2OxhclhXBncJ.png)

代码分三块：`trace.py` 是采集器、`cost.py` 是成本统计、`api/traces.py` 是查询接口。按"先写采集、再写落库、然后成本、最后查询"的顺序，这一篇分四步：

| 步骤 | 创建/编辑的文件 | 做什么 |
|-|-|-|
| 第一步 | `backend/app/observability/trace.py` | TraceCollector：逐节点采集 step + timer |
| 第二步 | （续 `trace.py`） | persist 落库 agent_trace 表 |
| 第三步 | `backend/app/observability/cost.py` | record 记 token + summary_by_tenant 聚合 |
| 第四步 | `backend/app/api/traces.py` | 链路查询接口（按 trace_id / 反查） |

## 2. 第一步：链路采集器

创建 `backend/app/observability/trace.py`，写 `TraceCollector`。一次请求构造一个，生成唯一 trace_id：

```Python
class TraceCollector:
    def __init__(self, tenant_id: str, conversation_id: str | None = None):
        self.trace_id = "trace_" + uuid.uuid4().hex[:16]
        self.tenant_id = tenant_id
        self.conversation_id = conversation_id
        self.message_id: str | None = None
        self.steps: list[dict] = []
        self._order = 0
```

trace_id 是 `trace_` 前缀加 16 位随机十六进制。tenant_id、conversation_id 创建时绑定（查询和成本统计要按租户、按会话切）。`steps` 列表按顺序追加每个节点记录，`_order` 自增计数器保证每个 step 有稳定的执行序号。

记录一个节点用 `step` 方法，它定义了采集的"数据契约"：

```Python
    def step(self, agent_name: str, *, input_summary: str = "", output_summary: str = "",
             status: str = "ok", duration_ms: int = 0, token_usage: int = 0,
             hit_docs: list | None = None, error: str | None = None) -> None:
        """记录一个编排节点的执行情况，step_order 自增以还原链路顺序。"""
        self._order += 1
        self.steps.append({
            "agent_name": agent_name, "step_order": self._order,
            "input_summary": input_summary[:500], "output_summary": output_summary[:500],
            "status": status, "duration_ms": duration_ms, "token_usage": token_usage,
            "hit_docs": hit_docs or [], "error_message": error,
        })

    @property
    def total_tokens(self) -> int:
        return sum(s["token_usage"] for s in self.steps)
```

agent_name 是节点名，status 三态（ok/error/skip），input/output_summary 都 `[:500]` 截断（存摘要不存全文）。`total_tokens` 是个 property，把所有 step 的 token 聚合——不用单独维护，这份聚合后面成本统计直接用。

耗时怎么测？一个极简的 timer 上下文管理器，把测量和业务逻辑解耦：

```Python
class timer:
    def __enter__(self):
        self._t = time.perf_counter(); return self
    def __exit__(self, *exc):
        self.ms = int((time.perf_counter() - self._t) * 1000); return False
```

节点代码里只需 `with timer() as t`，结束读 `t.ms` 就是毫秒耗时。前面各篇节点里 `trace.step(..., duration_ms=t.ms)` 用的就是它。

采集器有了，下一步把采集的数据落库。

## 3. 第二步：落库 agent_trace

继续 `trace.py`，写 `persist`。请求结束时把内存里的 steps 一条条写进 agent_trace 表：

```Python
    async def persist(self, message_id: str | None = None) -> None:
        async with AsyncSessionLocal() as s:
            for step in self.steps:
                s.add(AgentTrace(
                    trace_id=self.trace_id, conversation_id=self.conversation_id,
                    message_id=message_id or self.message_id, tenant_id=self.tenant_id,
                    **step,
                ))
            await s.commit()
```

这里有个小技巧：`**step` 解包。step 字典里的 key 和 AgentTrace 模型的字段名是一一对应的（agent_name、step_order、duration_ms 等），所以直接 `**step` 就能构造 ORM 对象，不用一个字段一个字段手填。这要求采集时的字段名必须和模型严格一致——少一个或拼错就报错。一个 trace 对应多行：链路几个节点就插几行，共享同一 trace_id，靠 step_order 还原顺序。

`TraceCollector` 在编排入口（supervisor.run）创建，通过闭包传进 build_graph 的图里，每个节点执行时调 `trace.step`。trace.trace_id 还被塞进 ToolContext，这样工具调用日志（tool_call_log）也带同一个 trace_id，trace 和工具调用就关联起来了。

![图片展示了Trace落库与查询流程。左侧是内存中的step列表，包含name、status、input、output、error等信息。中间是agent_trace表，记录step_id、trace_id、step_order、latency等数据，有persist步骤解包、持久化等操作。右侧是Trace列表，有trace_id、conversation_id等字段。底部有“一条Trace = 一个trace_id 贯穿全链路：每个step一条记录（step_order 保序），便于可视化与定位排查”说明。该图与上下文介绍的Trace落库相关，直观呈现了Trace的落库与查询步骤。](https://cdn.example.com/blog/TsXybxYvJoPwT6xwwDzcK2GunHb.png)

落库有了，下一步写成本统计。

## 4. 第三步：按租户成本统计

创建 `backend/app/observability/cost.py`。每轮请求结束、trace 落库后，把这轮总 token 记进 token_usage 表：

```Python
async def record(tenant_id: str, conversation_id: str, model: str, total_tokens: int) -> None:
    if total_tokens <= 0:
        return
    async with AsyncSessionLocal() as s:
        s.add(TokenUsage(tenant_id=tenant_id, conversation_id=conversation_id,
                         model=model, total_tokens=total_tokens))
        await s.commit()
```

`record` 很简单，但有个 `total_tokens <= 0` 就跳过的判断——缓存命中（零 token）的请求不污染成本表。在 supervisor 里调用时 model 传 "mixed"（一轮请求不同节点用了不同模型，意图走 turbo、诊断走 plus，用量混合），total_tokens 直接取 `trace.total_tokens`——可观测和成本统计复用同一份数据，不重复计算。

看板要聚合视图，`summary_by_tenant` 用一句 group by 把每个租户的对话轮数和总 token 算出来：

```Python
async def summary_by_tenant() -> list[dict]:
    """按租户汇总 token 用量（成本看板用）。"""
    async with AsyncSessionLocal() as s:
        rows = (await s.execute(
            select(TokenUsage.tenant_id, func.count().label("turns"),
                   func.sum(TokenUsage.total_tokens).label("tokens"))
            .group_by(TokenUsage.tenant_id))).all()
        return [{"tenant_id": r.tenant_id, "turns": int(r.turns),
                 "total_tokens": int(r.tokens or 0)} for r in rows]
```

按 tenant_id 分组，count 算对话轮数、sum 算总 token。这个聚合结果最终通过指标接口返回，组成前端 Metrics 看板的成本数据源。语义缓存命中的请求 token 是 0 不进表、路由缓存命中那步 token 也是 0，这些优化省下的 token 在按租户聚合的数字里都能体现。

成本统计有了，下一步写查询接口。

## 5. 第四步：链路查询接口

创建 `backend/app/api/traces.py`，提供两个查询端点，都挂在 `require_internal` 下（链路是内部运维数据，不暴露给终端用户）。第一个按 trace_id 取单条链路详情，是前端可视化的主力接口：

```Python
@router.get("/{trace_id}")
async def get_trace(trace_id, user=Depends(require_internal), db=Depends(get_db)) -> dict:
    steps = (await db.execute(
        select(AgentTrace).where(AgentTrace.trace_id == trace_id).order_by(AgentTrace.step_order)
    )).scalars().all()
    if not steps:
        raise HTTPException(404, "未找到该 trace")
    tools = (await db.execute(
        select(ToolCallLog).where(ToolCallLog.trace_id == trace_id))).scalars().all()
    return {
        "trace_id": trace_id,
        "total_duration_ms": sum(s.duration_ms for s in steps),
        "total_tokens": sum(s.token_usage for s in steps),
        "steps": [...],       # 逐节点明细
        "tool_calls": [...],  # 逐工具明细
    }
```

把同一 trace_id 的 step 按 step_order 排好，带上关联的工具调用，顺手算总耗时总 token。返回结构是 trace 维度汇总 + steps 逐节点 + tool_calls 逐工具，前端拿到既能画节点链路，又能下钻看工具调用。

第二个是列表接口，支持按 request_id、ticket_id 反查——这对应排障的真实场景：

```Python
@router.get("")
async def list_traces(conversation_id=None, tenant_id=None, request_id=None,
                      ticket_id=None, limit=20, user=Depends(require_internal), db=Depends(get_db)):
    stmt = select(AgentTrace).order_by(AgentTrace.id.desc())
    if request_id:
        # 经工具调用日志反查：哪些 trace 调用过含该 request_id 的工具
        tids = (await db.execute(
            select(ToolCallLog.trace_id).where(ToolCallLog.args_summary.like(f"%{request_id}%"))
        )).scalars().all()
        stmt = stmt.where(AgentTrace.trace_id.in_(tids or ["__none__"]))
    if ticket_id:
        # 经工单关联会话反查
        t = (await db.execute(select(Ticket).where(Ticket.ticket_id == ticket_id))).scalar_one_or_none()
        stmt = stmt.where(AgentTrace.conversation_id == (t.conversation_id if t else "__none__"))
    # ... 去重 trace_id 后返回
```

两个反查的巧妙处：按 request_id 查时，先去 tool_call_log 找参数摘要里含这个 request_id 的工具调用、再反查出对应 trace；按 ticket_id 查时，先找工单关联的会话、再查这个会话的 trace。用户报障时往往只给得出一个 request_id 或工单号，运维就能凭这个反查出当时那条完整链路，不用先知道 trace_id。

![图片展示了可观测与成本实现中成本统计数据流，从trace到记录、存储、按租户聚合再到成本看板。trace生成的总token被写入token_usage表表，按租户聚合后，各租户Token用量（总耗）在Metrics看板呈现。此图与上下文紧密相关，直观呈现了可观测与成本复用同一份total_tokens，不重复计算的流程，是可观测与成本实现的可视化说明。](https://cdn.example.com/blog/QC3nbikYzo4YLxxVOURc84Hjngc.png)

至此可观测与成本就完整了。

## 6. 运行验证

跑一次完整请求（会落 trace），再用 trace_id 查链路详情：

```Python
import asyncio
from app.agents import supervisor
from app.api.traces import get_trace  # 直接调函数验证（实际是 HTTP 接口）

async def main():
    r = await supervisor.run(query="实名认证接口返回401，request_id是req_20260615_8842",
        tenant_id="t_acme", user_id="u_acme_dev", conversation_id="conv_obs")
    print("trace_id:", r["trace_id"], "| total_tokens:", r["total_tokens"])
    # 查 agent_trace 表里这条链路的节点（伪代码：实际查库或调接口）
    # SELECT agent_name, status, duration_ms, token_usage FROM agent_trace
    #   WHERE trace_id=? ORDER BY step_order

asyncio.run(main())
```

预期——请求返回 trace_id 和总 token，去 agent_trace 表按 trace_id 查能看到逐节点记录：

```Plain Text
trace_id: trace_7fcda01ccd5b405a | total_tokens: 2400

# agent_trace 表（按 step_order）：
intent_router   ok   503ms   874tok
api_diagnostic  ok   8187ms  1526tok  命中5篇
ticket          ok   11ms    0tok
security        ok   0ms     0tok
```

每个节点的耗时、token、状态都落了库，trace_id 串起整条链路，说明采集和落库都正常。这些数据正是前端 React Flow 链路图的来源（前端实现在前端篇）。

## 7. 小结

这套可观测的实现是"按需选方案"的结果——没上 OpenTelemetry、LangSmith 这类重型方案，而是自研了几十行的 TraceCollector。因为项目链路结构固定、字段需求明确，自研反而更可控、落库结构更贴合业务查询。`persist` 里 `**step` 解包落库是个省事的写法，但代价是采集字段名必须和 ORM 模型严格一致，这是用约定换简洁。

两个实现上的复用值得记。一是可观测和成本复用同一份 `total_tokens`——trace 已经把各节点 token 聚合好了，成本统计直接取，不重复计算。二是查询接口的反查设计，让排障能从用户给得出的 request_id 或工单号反推出 trace_id。这背后是一个排障导向的判断：用户报障时手里只有 request_id 或工单号，查询接口就得支持从这些线索反查，而不是要求他们先知道一个内部的 trace_id。可观测系统好不好用，关键看它支不支持人实际握有的那些线索。