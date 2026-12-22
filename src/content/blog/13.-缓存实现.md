---
title: "13. 缓存实现"
description: "技术支持里有大量重复的、措辞略有不同但意思一样的问题，比如\"怎么创建 API Key\"\"API Key 在哪里申请\"。这些问题每次都走完整文档问答链路又慢又贵。这一篇动手实现语义缓存：把问题转成向量，用相似度判断是不是\"同一个问题\"，命…"
pubDate: 2026-12-22
category: "AI 应用开发"
tags: [Agent]
draft: true
---
# 13. 缓存实现

技术支持里有大量重复的、措辞略有不同但意思一样的问题，比如"怎么创建 API Key""API Key 在哪里申请"。这些问题每次都走完整文档问答链路又慢又贵。这一篇动手实现语义缓存：把问题转成向量，用相似度判断是不是"同一个问题"，命中就直接返回缓存答案、跳过后面的 RAG 生成和专业 Agent 链路。

跟着这一篇做完，你会得到一层语义缓存：热点文档问题命中时少调 chat 生成模型、毫秒级返回，并理解它和路由缓存的分工。这里要先把口径说清楚：语义缓存命中仍然需要一次 embedding 调用，项目接口里的 `total_tokens` 统计的是 trace 里的 chat 生成模型 Token，不包含 embedding。

## 1. 流程梳理

语义缓存的核心是用向量相似度判命中。传统精确匹配缓存对"措辞不同意思相同"的问题无能为力，因为字符串不一样。语义缓存把当前问题做 embedding，跟缓存里每条历史问题的向量算余弦相似度，最高的那个超过阈值就算命中，直接返回它的答案。为了避免把诊断、账单或依赖上下文的问题误命中，缓存查询要放在意图识别之后，只对首轮无历史、且当前已经判定为 `doc_qa` 的请求启用。

代码主要在 `semantic_cache.py`，接入在 supervisor 的 `intent` 节点之后。本篇还会和已经实现过的路由缓存（`route_cache.py`）做个对比，看两层缓存的分工。按"先写命中判定、再写写入、然后接入、最后对比"的顺序，这一篇分四步：

| 步骤 | 创建/编辑的文件 | 做什么 |
|-|-|-|
| 第一步 | `backend/app/cache/semantic_cache.py` | 余弦相似度 + get 命中判定 |
| 第二步 | （续 `semantic_cache.py`） | put 写入缓存（近似 LRU） |
| 第三步 | `backend/app/agents/supervisor.py` | 语义缓存在 intent 之后接入：只对首轮 doc_qa 查缓存 |
| 第四步 | `backend/app/cache/route_cache.py` | 语义缓存 vs 路由缓存对比 |

![图片展示了语义缓存的流程。首先，根据query和tenant调用`semantic_cache.get`。接着，将query向通义千问/ChatGPT嵌入，获取query向量。然后，将query向量存入Redis语义缓存，key为tenant，value为缓存数据。之后，遍历缓存数据，计算query向量与缓存数据中向量的余弦相似度，筛选出相似度大于等于0.95的项。若命中，返回缓存数据和query向量；若未命中，进入主链路。](https://cdn.example.com/blog/LiyLbJvWDofQxrx9owqcQPM7nZb.png)

## 2. 第一步：余弦相似度与命中判定

创建 `backend/app/cache/semantic_cache.py`，先写命中判定。核心是把当前 query 向量化，跟缓存里每条算余弦相似度，取最高：

```Python
import numpy as np
MAX_ENTRIES = 200

def _key(tenant_id: str) -> str:
    return f"semcache:{tenant_id}"

def _cosine(a: np.ndarray, b: np.ndarray) -> float:
    return float(a @ b / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-9))

async def get(tenant_id: str, query: str) -> tuple[dict | None, list[float]]:
    """返回 (命中结果或 None, query 向量)。向量回传以便 put 复用，避免重复 embedding。"""
    qv = await client.embed_one(query)
    r = get_redis()
    raw = await r.lrange(_key(tenant_id), 0, -1)
    if not raw:
        return None, qv
    qa = np.array(qv)
    best, best_sim = None, -1.0
    for item in raw:
        e = json.loads(item)
        sim = _cosine(qa, np.array(e["embedding"]))
        if sim > best_sim:
            best_sim, best = sim, e
    if best is not None and best_sim >= settings.semantic_cache_sim_threshold:
        return (
            {
                "answer": best["answer"],
                "citations": best.get("citations", []),
                "card": best.get("card"),
                "intent": best.get("intent"),
                "similarity": round(best_sim, 4),
            },
            qv,
        )
    return None, qv
```

几个实现点。一是缓存按 tenant_id 分桶，key 是 `semcache:{tenant_id}`，不同租户缓存隔离，避免 A 租户的答案泄漏给 B 租户。二是 `_cosine` 分母加了 `1e-9` 小量，防止向量范数为零时除零出错。三是 `get` 返回的是元组——命中结果之外还把 query 向量一并带出去，这一点后面写入缓存时会复用，避免重复 embedding。

判命中用 `settings.semantic_cache_sim_threshold`（0.95）。这个阈值定得相当高，是有意的：缓存命中就直接拿旧答案返回，万一把"怎么创建 Key"和"怎么删除 Key"这种字面接近、意思相反的问题误判成同一个，返回的就是错答案。阈值定高，宁可漏掉一些本可命中的相似问，也不敢错答。这里 `get` 是遍历全部条目算相似度的 O(N) 线性扫描，所以条目数要有上限——下一步写入时控制。

命中判定有了，下一步写写入。

## 3. 第二步：写入缓存

继续 `semantic_cache.py`，写 `put`。用 lpush 加 ltrim 实现近似 LRU，限制每租户最多缓存 200 条：

```Python
async def put(tenant_id: str, query: str, result: dict, embedding: list[float]) -> None:
    r = get_redis()
    entry = json.dumps(
        {
            "query": query,
            "embedding": embedding,
            "answer": result["answer"],
            "citations": result.get("citations", []),
            "card": result.get("card"),
            "intent": result.get("intent"),
        },
        ensure_ascii=False,
    )
    await r.lpush(_key(tenant_id), entry)
    # 按租户保留最新 MAX_ENTRIES 条，近似 LRU 防止缓存无限膨胀
    await r.ltrim(_key(tenant_id), 0, MAX_ENTRIES - 1)
```

写入时把 query、向量、答案、引用、卡片、意图打成一条 JSON，`lpush` 到列表头部，再 `ltrim(0, MAX_ENTRIES-1)` 截断尾部——保留最新的 200 条，旧的自然淘汰。这是"新进旧出"的近似 LRU。

注意 `put` 接收的 `embedding` 参数——它就是 `get` 返回的那个 query 向量。一次请求里 get 时已经为这个 query 算过 embedding 了，写缓存时直接复用，不用再 embed 一次。这是个不起眼但实在的省钱细节：embedding 也是要花钱的，复用省一次。

这里也诚实说一句：遍历 200 条算余弦是线性扫描的简单实现，真要追求规模化应该上向量索引（如 Milvus 的 ANN）做近邻检索。但对热点集中的场景，200 条线性扫已经足够快。

写入有了，下一步把缓存接进编排节点。

## 4. 第三步：在意图识别后接入

语义缓存不能在请求刚进来时就查，否则当前 query 还没有经过意图识别，系统并不知道它是不是 `doc_qa`。更稳的接入位置是在 `intent` 节点之后：只有当前意图是 `doc_qa`、不需要澄清，并且没有历史上下文时，才进入 `semantic_cache` 节点。

```Python
def after_intent(state: AgentState) -> str:
    if state.get("need_clarify"):
        return "clarify"
    if state.get("intent") == "doc_qa" and not state.get("history"):
        return "semantic_cache"
    return "specialists"

async def semantic_cache_node(state: AgentState) -> dict:
    with timer() as ct:
        cached, query_emb = await semantic_cache.get(state["tenant_id"], state["query"])
    if cached:
        trace.step("semantic_cache", input_summary=state["query"],
                   output_summary=f"命中 similarity={cached['similarity']}", duration_ms=ct.ms)
        return {
            "final_answer": cached["answer"],
            "rag_citations": cached["citations"],
            "card": cached.get("card"),
            "need_human": False,
            "from_cache": True,
            "query_embedding": query_emb,
        }
    trace.step("semantic_cache", input_summary=state["query"],
               output_summary="未命中，继续执行 doc_rag", duration_ms=ct.ms)
    return {"from_cache": False, "query_embedding": query_emb}
```

命中后直接把缓存答案写进 `final_answer`，把引用写进 `rag_citations`，并把 `from_cache` 标成 True。后面的条件边会看到这个标记，然后直接结束，不再进入 `specialists`。注意 `get` 返回的 `query_emb` 被接住了，未命中时后面写缓存要复用它；命中时不再重复写入，避免同一条答案被反复塞进缓存。

节点接好以后，再把图的边补上：

```Python
def after_semantic_cache(state: AgentState) -> str:
    return "cached" if state.get("from_cache") else "miss"

g.add_node("semantic_cache", semantic_cache_node)
g.add_edge(START, "load_context")
g.add_edge("load_context", "intent")
g.add_conditional_edges("intent", after_intent, {
    "clarify": "clarify",
    "semantic_cache": "semantic_cache",
    "specialists": "specialists",
})
g.add_edge("clarify", END)
g.add_conditional_edges("semantic_cache", after_semantic_cache, {
    "cached": END,
    "miss": "specialists",
})
g.add_edge("specialists", "ticket")
g.add_edge("ticket", "summarize")
g.add_edge("summarize", "security")
g.add_edge("security", END)
```

写入仍然在 `run` 的末尾，且有严格条件——只缓存真正跑完整链路得到的通用文档问答：

```Python
# run 末尾：
if (final.get("intent") == "doc_qa"
        and not final.get("need_clarify")
        and not final.get("need_human")
        and not final.get("history")
        and not result["from_cache"]
        and result["answer"]
        and final.get("query_embedding") is not None):
    await semantic_cache.put(tenant_id, query, result, final["query_embedding"])
```

这些条件全满足才写：意图是 doc_qa、不需要澄清、不需要转人工、没有历史上下文、不是本轮已经命中的缓存答案、答案非空，并且有本轮查询时算出的 query 向量。最核心的是第一个——只缓存 doc_qa。为什么？因为通用文档问答的答案来自平台文档，对所有租户、所有时刻都稳定，缓存了没问题。而诊断、账单的答案跟具体租户、具体请求、具体时刻强相关（同样问 429，A 租户超配额、B 租户并发高），缓存下来再返回给别人就是错的、过期的、甚至跨租户泄漏的。所以诊断和账单坚决不进缓存。多轮历史也不写缓存，是因为答案可能依赖前文里的接口、错误码或业务对象。`put` 传的 `query_embedding` 就是语义缓存节点里算好的向量，复用不重算。

接入完成，下一步对比一下另一层缓存。

![图片展示了意图识别后接入的流程图。从load_context加载上下文开始，经intent意图识别后，有两条分支：一条是无历史的doc_qa，进入semantic_cache语义缓存；另一条是其他意图，进入specialists专业处理。specialists处理后，若被跳过，进入ticket工单处理，生成答案；若不被跳过，进入summarize结果总结，再经security安全校验，生成答案。底部还展示了run末尾put（写入缓存）的流程，包括首次写入doc_qa、非命中存中、answer非空、复用query_embedding等步骤。](https://cdn.example.com/blog/YLwobmTaaosFGixVXJ9cOgz1nld.png)

## 5. 第四步：与路由缓存对比

项目里其实有两层缓存：语义缓存（本篇）和路由缓存（意图路由篇已实现）。它们解决不同层面的重复，对比一下就清楚分工。路由缓存的实现是精确匹配：

```Python
# route_cache.py（意图路由篇已实现）
def _key(query: str) -> str:
    norm = query.strip().lower()
    return "routecache:" + hashlib.md5(norm.encode("utf-8")).hexdigest()
# get/put 用 Redis get/set，TTL 24 小时
```

两层的区别在几个维度。命中粒度上：语义缓存命中跳过 doc_qa 后续 RAG 链路，路由缓存只跳过意图识别那一次 LLM。匹配方式上：语义缓存用向量余弦相似度（措辞不同也能命中），路由缓存用 MD5 精确匹配（一字不差才命中）。为什么路由缓存不用语义匹配？因为路由缓存里存的是 `intent + entities + route`，语义相似不代表实体相同，例如两个不同的 `request_id` 如果复用同一个路由结果，后面的诊断就会跑偏。适用范围上：语义缓存只在首轮无历史且当前意图已确认是 doc_qa 后使用，路由缓存只在首轮无历史时用（同句话在不同上下文意图可能不同）。过期上：语义缓存靠 200 条容量淘汰、路由缓存设 24 小时 TTL。

![图片展示了语义缓存（semantic_cache）和路由缓存（route_cache）的对比。语义缓存使用Redis列表存储，Key为`semcache:{tenant}`，存储文档问答相关数据，过期通过200条容量淘汰；路由缓存也用Redis，但Key为`routecache:md5(query)`，存储意图识别结果，过期设24小时TTL。图片用红色箭头和文字“实体不同，不做语义复用”强调两者差异，还说明语义缓存命中可跳过重链路，路由缓存省意图识别。](https://cdn.example.com/blog/GfZWbwMwLoJS87xNJLZcpJMEnFd.png)

简单说，语义缓存省的是文档问答后半段的重链路，路由缓存省的是一次意图识别，两者各管各的重复，互不替代。

## 6. 运行验证

验证语义缓存的命中：同一个问题问两次，第二次应命中缓存；如果走端到端接口，chat Token 还取决于路由缓存是否命中。这里只验证 `semantic_cache.get/put` 本身，所以手动 put 一条再 get：

```Python
import asyncio
from app.cache import semantic_cache

async def main():
    tenant = "t_acme"
    # 先写一条缓存（第一次问"怎么创建 API Key"的结果）
    _, emb = await semantic_cache.get(tenant, "怎么创建 API Key")
    await semantic_cache.put(tenant, "怎么创建 API Key",
        {"answer": "在控制台-应用管理新建应用后生成 Key", "intent": "doc_qa", "citations": []}, emb)
    # 换个措辞再问，应命中
    cached, _ = await semantic_cache.get(tenant, "API Key 在哪里申请")
    print("命中:", cached is not None)
    if cached:
        print("similarity:", cached["similarity"], "| answer:", cached["answer"])

asyncio.run(main())
```

预期输出——措辞不同的问题命中了缓存，相似度高于阈值：

```Plain Text
命中: True
similarity: 0.96 | answer: 在控制台-应用管理新建应用后生成 Key
```

"API Key 在哪里申请"和缓存里的"怎么创建 API Key"措辞不同，但语义相近、余弦相似度 0.96 超过 0.95 阈值，命中返回了缓存答案——这正是精确匹配做不到、语义缓存能做到的。

## 7. 小结

语义缓存的实现里，阈值 0.95 这个数是最需要斟酌的。它定得高，是因为缓存命中直接拿旧答案返回，错答的代价远大于漏命中——把字面接近、意思相反的问题误判成同一个，返回的就是错的。在"错了代价很大"的地方，阈值往保守方向调是对的。另一个实现细节是 get 返回 query 向量供 put 复用，一次请求里 embedding 只算一次，这是顺手省下的成本。

最关键的设计决策是只缓存 doc_qa。判断一个结果能不能缓存，本质是判断它的答案可不可复用——通用文档问答的答案对所有租户所有时刻都稳定，能缓存；诊断、账单的答案嵌着实时证据、跟具体租户和时刻强相关，缓存了就是错的、过期的、甚至跨租户泄漏的。缓存这件事，难的不是怎么存，而是判断什么该存——存错了比不存更危险。