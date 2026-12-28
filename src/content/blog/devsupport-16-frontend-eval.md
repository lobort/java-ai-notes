---
title: "16. 前端实现 + 评估压测"
description: "后端能力都写完了，但用户看到的是前端。这一篇动手把后端能力呈现到界面上：前端怎么消费 SSE 做打字机、怎么用 React Flow 把链路画成可视化图；再写评估集和压测脚本，用可量化的指标验证系统的质量和性能。 跟着这一篇做完，你会看…"
pubDate: 2026-12-22
category: "AI 应用开发"
tags: [Agent]
draft: true
---
# 16. 前端实现 + 评估压测

后端能力都写完了，但用户看到的是前端。这一篇动手把后端能力呈现到界面上：前端怎么消费 SSE 做打字机、怎么用 React Flow 把链路画成可视化图；再写评估集和压测脚本，用可量化的指标验证系统的质量和性能。

跟着这一篇做完，你会看到完整的产品形态：对话页的流式回答、工作台的链路可视化，以及一份评估报告和一组压测数据。

## 1. 流程梳理

这一篇分两条线。前端线：对话页要消费后端的 SSE 流式响应（meta/token/done 三类事件）做打字机效果，工作台要用 React Flow 把 agent_trace 数据画成链路图。验证线：评估集 `run_eval` 真实跑链路算意图准确率、引用率、脱敏准确率等指标并归因 Badcase；压测 `loadtest` 测 P50/P95/吞吐并做阶段耗时分解。

![这张图展示了前端消费SSE字节流的具体实现逻辑，核心围绕“手动解析三类事件驱动UI实时更新”展开。图中清晰标注了SSE字节流（EventStream）的原始数据流，包含event、data、keep-alive等字段；前端通过read函数循环读取chatStream，将Unit8Array解码为文本chunk，通过处理换行拆分完整事件。过程中区分了三类不同事件：event: meta对应状态更新，event: token对应打字机式的增量文本，event: done对应会话完成。图中还标注了不同颜色的区分规则，蓝色为SSE原始流，绿色为token流式事件，紫色为done结构化事件，最终驱动右侧对应界面UI的实时更新。](https://cdn.example.com/blog/RJCjbF0e5oZaeyxw1MBcmELunbe.png)

代码涉及前端 `api.ts`/`TraceFlow.tsx` 和后端 `eval/run_eval.py`/`benchmark/loadtest.py`。按"先前端消费、再链路可视化、然后评估、最后压测"的顺序，这一篇分四步：

| 步骤 | 创建/编辑的文件 | 做什么 |
|-|-|-|
| 第一步 | `frontend/src/api.ts` | 前端消费 SSE：fetch 流式读 + 解析 meta/token/done |
| 第二步 | `frontend/src/components/TraceFlow.tsx` | React Flow 链路可视化 |
| 第三步 | `backend/eval/run_eval.py` | 评估集：跑指标 + Badcase 归因 |
| 第四步 | `backend/benchmark/loadtest.py` | 并发压测 + 阶段耗时分解 |

## 2. 第一步：前端消费 SSE

后端对话接口是 POST + SSE，但浏览器原生的 `EventSource` 只支持 GET，所以前端用 fetch 手动解析 SSE 字节流。在 `frontend/src/api.ts` 里写 `chatStream`：

```TypeScript
/** SSE over fetch（后端 /api/chat 为 POST + EventSource 不支持 POST，故手动解析）。*/
export async function chatStream(
  message: string, conversationId: string | null,
  handlers: { onMeta?: (m: any) => void; onToken?: (t: string) => void; onDone?: (d: any) => void }
) {
  const resp = await fetch("/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${localStorage.getItem("token")}`,
    },
    body: JSON.stringify({ message, conversation_id: conversationId }),
  });
  const reader = resp.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let event = "";
  // 手动按 SSE 协议解析字节流：逐行拆 event:/data:，保留最后不完整行待下一块拼接
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() || "";
    for (const line of lines) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) {
        const data = line.slice(5).replace(/^ /, "");
        if (event === "meta") handlers.onMeta?.(JSON.parse(data));
        else if (event === "token") handlers.onToken?.(data);
        else if (event === "done") handlers.onDone?.(JSON.parse(data));
      }
    }
  }
}
```

核心是 `resp.body.getReader()` 拿到字节流的 reader，循环 `read()` 读每一块。一个关键易错点：网络分块不一定按行对齐，一块字节可能在某行中间截断。所以用 `buf` 缓冲——`buf.split("\n")` 拆行后，`buf = lines.pop()` 把最后一行（可能不完整）留着，下一块读进来再拼。完整的行才解析：`event:` 行记下事件类型，`data:` 行按当前事件类型分发给 onMeta/onToken/onDone 三个回调。

对话页（`Chat.tsx`）调 `chatStream` 时，onMeta 里建会话上下文、onToken 里把文字追加进当前气泡（逐段浮现就是打字机）、onDone 里拿完整结构化数据渲染诊断卡片。真实效果是这样——智能追问、流式回答、结构化诊断卡片（结论/证据/修复步骤/引用），密钥脱敏成 `****8a2f`：

![这张图片展示的是DevSupport AI的智能助手对话界面，是前端实现消费SSE的实际效果示例。对话中出现了调用实名认证接口返回401的报错请求，返回的诊断卡片明确显示问题原因：API密钥`ak_live_****8a2f`已于2026-06-10过期，对应错误码为`AUTH_KEY_EXPIRED`，附带的日志信息也佐证了相关报错情况。同时给出了三条修复建议，包括登录控制台使用过期密钥、生成新API密钥以及将新密钥配置到调用服务器并验证接口，用户还可选择将问题标记为已解决、未解决或需要人工介入。](https://cdn.example.com/blog/EPj1bsi2eopbnjxKpIicBrTwnBf.png)

前端能流式收答案了，下一步把链路画成图。

## 3. 第二步：TraceFlow 链路可视化

创建 `frontend/src/components/TraceFlow.tsx`，用 React Flow 把一条 trace 的节点画成可拖拽缩放的链路图。它把后端 `/api/traces/{trace_id}` 返回的 steps 转成节点和边：

```TypeScript
import { ReactFlow, Background, Controls, MarkerType } from "@xyflow/react";
// 节点边框按状态着色：绿=成功 红=错误 灰=跳过
const STATUS_COLOR: Record<string, string> = { ok: "#52c41a", error: "#ff4d4f", skip: "#d9d9d9" };

export default function TraceFlow({ steps }: { steps: any[] }) {
  const nodes = steps.map((s, i) => ({
    id: String(i),
    position: { x: i * 220, y: (i % 2) * 90 },  // 横向铺开、奇偶错位避免重叠
    data: { label: (
      <div style={{ textAlign: "left", fontSize: 12 }}>
        <b>{s.agent_name}</b>
        <div>{s.duration_ms}ms · {s.token_usage}tok</div>
        {s.hit_docs?.length > 0 && <div>命中{s.hit_docs.length}篇</div>}
        {s.status === "error" && <div style={{ color: "#ff4d4f" }}>错误</div>}
      </div>) },
    style: { border: `2px solid ${STATUS_COLOR[s.status] || "#1677ff"}`, borderRadius: 8, ... },
  }));
  const edges = steps.slice(1).map((_, i) => ({
    id: `e${i}`, source: String(i), target: String(i + 1),
    animated: true, markerEnd: { type: MarkerType.ArrowClosed },
  }));
  return <ReactFlow nodes={nodes} edges={edges} fitView>...</ReactFlow>;
}
```

几个设计点。节点位置用 `i * 220` 横向铺开、`(i % 2) * 90` 奇偶错位，避免长链路挤成直线、连线重叠。每个节点标签直接把核心指标摆出来：agent_name 加粗、耗时和 token 一行、命中几篇文档、出错标红。节点边框颜色由 status 决定——绿 ok、红 error、灰 skip，这套配色和后端的状态枚举严格对应，一眼看颜色就知道哪个节点出问题、哪个被跳过。edges 把相邻节点依次连起来，`animated: true` 让连线有流动动画、加箭头表方向。

这张图挂在工作台 Workbench 里。点开一张工单就能看到这条请求的链路图，每个节点的耗时、token、命中文档都标在上面，最慢的节点一眼就找得到：

![图片展示的是Agent链路的可视化界面。链路包含intent_router、ticket、api_diagnostic、security等节点，各节点耗时、token、命中情况等信息标注清晰。其中，api_diagnostic耗时8187ms，token 1526tok，命中19次。最慢节点为api_diagnostic。界面右下角有结论、证据及建议步骤等内容，结论指出服务未挂机，但QPS超限，非服务故障，当前月度调用量仍在配额内，建议登录控制台查看QPS/日调用量配额及实时使用量。](https://cdn.example.com/blog/NFPzb4hn8oBMT2x8CGQcgzKqnTd.png)

前端两块核心都齐了，下一步写评估验证质量。

## 4. 第三步：评估集

创建 `backend/eval/run_eval.py`，真实跑评估集算各项指标。评估前先清缓存保证走真实链路：

```Python
async def evaluate() -> dict:
    cases = _load("dataset.jsonl")
    # 清理语义缓存 + 路由缓存，保证每次评估走真实链路
    r = get_redis()
    for t in {c["tenant_id"] for c in cases}:
        await r.delete(f"semcache:{t}")
    async for k in r.scan_iter("routecache:*"):
        await r.delete(k)

    intent_ok = entity_total = entity_ok = 0
    cite_need = cite_ok = human_ok = clarify_ok = 0
    badcases = []

    for i, c in enumerate(cases):
        res = await supervisor.run(query=c["query"], tenant_id=c["tenant_id"],
            user_id=c["user_id"], conversation_id=f"eval_{c['id']}_{i}", is_internal=False)
        # 意图
        intent_correct = res.get("intent") == c["expected_intent"]
        intent_ok += intent_correct
        # 实体
        for k, v in (c.get("expected_entities") or {}).items():
            entity_total += 1
            if res.get("entities", {}).get(k) == v:
                entity_ok += 1
        # 引用 / 转人工 / 澄清（同理对比期望值）
        ...
        if not (intent_correct and human_correct):
            badcases.append({"id": c["id"], "query": c["query"],
                "attribution": "意图识别" if not intent_correct else "转人工判定", ...})
```

每条用例真实调 `supervisor.run` 走完整链路，把结果和期望对比：意图是否匹配 `expected_intent`、实体是否抽对、该不该有引用、转人工和澄清判定对不对。关键设计是 Badcase 归因——意图错了归"意图识别"、转人工判错归"转人工判定"，这样不只知道分数低，还知道错在哪个环节、能定向优化。

脱敏单独用一个 security_set 评估：

```Python
    sec = _load("security_set.jsonl")
    sec_ok = 0
    for s in sec:
        clean = desensitize.desensitize_text(s["text"])
        if not s["types"]:
            ok = clean == s["text"]   # 不含敏感信息，应原样不变
        else:
            ok = len(desensitize.detect(s["text"])) > 0 and len(desensitize.detect(clean)) == 0
        sec_ok += ok
    return {"intent_accuracy": round(intent_ok / n, 3),
            "desensitization_accuracy": round(sec_ok / len(sec), 3), ...}
```

脱敏评估的判定很严谨：含敏感信息的，要求脱敏前能 detect 到、脱敏后 detect 不到（确实脱干净了）；不含敏感信息的，要求脱敏后原样不变（没误伤）。最后返回意图准确率、实体准确率、引用率、转人工/澄清准确率、脱敏准确率和 Badcase 列表。

评估有了，下一步压测看性能。

## 5. 第四步：并发压测

创建 `backend/benchmark/loadtest.py`，测 P50/P95/吞吐，并对比冷启动和缓存预热两轮。先看单轮压测：

```Python
CONCURRENCY = 4
REPEAT = 2

async def _run_batch(label: str) -> tuple[list[float], list[str]]:
    sem = asyncio.Semaphore(CONCURRENCY)
    latencies, trace_ids = [], []
    queries = [q for q in QUESTIONS for _ in range(REPEAT)]

    async def one(idx, q, tenant, user):
        async with sem:
            t0 = time.perf_counter()
            r = await supervisor.run(query=q, tenant_id=tenant, user_id=user,
                                     conversation_id=f"bench_{label}_{idx}")
            latencies.append(time.perf_counter() - t0)
            trace_ids.append(r["trace_id"])
            return r.get("from_cache", False)

    flags = await asyncio.gather(*[one(i, q, t, u) for i, (q, t, u) in enumerate(queries)])
    # ... 打印请求数/并发/吞吐/缓存命中/P50/P95
    return latencies, trace_ids
```

用 `asyncio.Semaphore(CONCURRENCY)` 控制并发度（4），每个问题重复 2 次放大请求量，`asyncio.gather` 一起跑，记每个请求的耗时和 trace_id。压完算 P50/P95/吞吐。

阶段耗时分解复用了可观测的 agent_trace 数据——按 trace_id 查出所有节点，按 agent_name 聚合平均耗时：

```Python
async def _stage_breakdown(trace_ids: list[str]) -> None:
    rows = (await s.execute(select(AgentTrace).where(AgentTrace.trace_id.in_(trace_ids)))).scalars().all()
    agg: dict[str, list[int]] = {}
    for r in rows:
        agg.setdefault(r.agent_name, []).append(r.duration_ms)
    print("  阶段平均耗时(ms):")
    for name, ds in sorted(agg.items(), key=lambda x: -statistics.mean(x[1])):
        print(f"    {name:18s} avg={statistics.mean(ds):7.0f}  count={len(ds)}")
```

main 里跑两轮：先冷启动（清空缓存）、再缓存预热（doc_qa 命中缓存），对比 P95 降幅，量化缓存效果。这正是可观测篇说的"trace 是性能优化的数据底座"——压测的阶段耗时分解就是从 agent_trace 聚合来的。

## 6. 运行验证

前端起 `make front`（:5173）登录就能看到上面两张界面。评估和压测是后端脚本，用 Makefile 的命令跑：

```Bash
$ make eval        # python -m eval.run_eval
==== 评估报告 ====
  total_cases: 20
  intent_accuracy: 0.95
  entity_accuracy: 0.92
  citation_rate: 0.95
  human_transfer_accuracy: 0.9
  desensitization_accuracy: 0.95
  badcases (2):
    - case_07 [意图识别] 某接口偶尔超时 intent api_error→data_quality
    ...

$ make bench       # python -m benchmark.loadtest
[冷启动-无缓存] 请求数=12 并发=4 总耗时=... 吞吐=0.75 req/s 缓存命中=0
  延迟 P50=5.70s P95=6.83s ...
  阶段平均耗时(ms):
    billing            avg=   4672  count=2
    api_diagnostic     avg=   3392  count=2
    ...
[缓存预热] 请求数=12 ... 缓存命中=6
==== 优化对比 ====
  P95: 冷启动 6.83s -> 预热 0.30s (降低 96%)
```

评估报告打出各项指标和归因后的 Badcase；压测打出冷启动和预热两轮的 P50/P95/吞吐、阶段耗时分解、以及缓存带来的 P95 降幅。指标可量化、Badcase 可归因、优化效果可对比，这套验证体系就完整了。

## 7. 小结

前端这块的实现里，SSE over fetch 的字节流解析是最容易出错的——网络分块不按行对齐，必须用缓冲区把不完整的行留到下一块再拼，否则会解析出半截 JSON。TraceFlow 则把后端的状态枚举（ok/error/skip）映射成边框颜色，让一张图自带诊断能力，看颜色就知道哪个节点出了问题。前端的价值不在炫，而在把后端那些藏在异步调用里的信息（流式进度、链路耗时、命中文档）准确地呈现出来。

评估和压测这套验证体系，回答的是"系统做得多好"这个问题。评估的关键不只是算分数，而是 Badcase 归因——知道错在意图识别还是转人工判定，才能定向优化。压测的阶段耗时分解直接复用了 agent_trace 数据，这印证了可观测的价值：链路数据落了库，性能分析就有了现成的底座。一个系统能不能持续迭代，靠的就是这种"指标可量化、问题可归因、优化可对比"的闭环——没有量化就没有改进的依据。