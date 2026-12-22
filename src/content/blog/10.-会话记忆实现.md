---
title: "10. 会话记忆实现"
description: "多轮对话里，用户第一轮给了 requestid，第二轮只说\"那这个怎么解决\"，系统得记得住第一轮的 requestid，不能再问一遍。这一篇动手实现会话记忆：用 Redis 存两层记忆——短期对话历史和累积的实体，再把它接进编排管线，让…"
pubDate: 2026-12-22
category: "AI 应用开发"
tags: [Redis]
draft: true
---
# 10. 会话记忆实现

多轮对话里，用户第一轮给了 request_id，第二轮只说"那这个怎么解决"，系统得记得住第一轮的 request_id，不能再问一遍。这一篇动手实现会话记忆：用 Redis 存两层记忆——短期对话历史和累积的实体，再把它接进编排管线，让多轮对话不重复追问。

跟着这一篇做完，你会得到一组记忆读写函数：历史按窗口滑动、实体只补充不抹除，编排管线在开头读、末尾写回。

## 1. 流程梳理

会话记忆拆成两层，各用不同的 Redis 结构。短期对话历史保留最近若干轮原始问答，给意图识别提供语境，用 List 存（天然适合按时间追加、按窗口裁剪）。实体记忆把抽取到的 request_id、错误码等关键信息累积起来，用 String 存一个 JSON。两层都设过期时间，靠 TTL 自动回收。

![这张图展示的是两层记忆与编排读写闭环架构，以Redis作为数据存储载体，分为对话历史和实体状态两层存储。对话历史以有序List类型存储，键为hist:{conv}，保留用户问题、助手回答等内容，TTL为6小时；实体状态以String类型存储，键为ent:{conv}，格式为JSON，记录请求、模型、上下文等信息，TTL同样为6小时。该架构的读写流程分为三步，第一步load_context从Redis读取历史与实体内容；第二步编排管线完成意图识别、并行检索、生成结果等操作，同时通过update_entities更新实体记忆；第三步append_message将对话内容写回Redis，同步更新实体状态。](https://cdn.example.com/blog/Lejvb7z5Yomij8xMzNlcgI7enrf.png)

代码主要在 `session.py`，底层连接在 `redis_client.py`，编排接入在 `supervisor.py`。按"先建连接、再写历史、然后写实体、最后接入编排"的顺序，这一篇分四步：

| 步骤 | 创建/编辑的文件 | 做什么 |
|-|-|-|
| 第一步 | `backend/app/cache/redis_client.py` | Redis 异步客户端 + session 的 key/TTL 常量 |
| 第二步 | `backend/app/memory/session.py` | 短期对话历史读写（滑动窗口） |
| 第三步 | （续 `session.py`） | 实体记忆累积 update_entities（空值过滤） |
| 第四步 | `backend/app/agents/supervisor.py` | 记忆在编排里的读 / 用 / 写回 |

## 2. 第一步：Redis 连接与常量

先建底层连接。创建 `backend/app/cache/redis_client.py`，一个异步 Redis 客户端，全项目（会话记忆、语义缓存、路由缓存）共用：

```Python
import redis.asyncio as aioredis
from functools import lru_cache
from app.config import settings

@lru_cache
def get_redis() -> aioredis.Redis:
    return aioredis.from_url(settings.redis_url, decode_responses=True)
```

用 `redis.asyncio` 建异步客户端，配合 FastAPI 的异步一贯到底。`@lru_cache` 保证连接只建一次、复用。`decode_responses=True` 让返回值自动解码成 str，省得每次手动 decode。

接着在 `backend/app/memory/session.py` 开头定义常量和 key 生成函数：

```Python
import json
from app.cache.redis_client import get_redis

HISTORY_MAX = 20          # 历史消息窗口
ENTITY_TTL = 60 * 60 * 6  # 实体记忆 6 小时

def _hist_key(conv_id: str) -> str:
    return f"mem:hist:{conv_id}"

def _ent_key(conv_id: str) -> str:
    return f"mem:ent:{conv_id}"
```

`HISTORY_MAX=20` 是历史窗口大小，`ENTITY_TTL` 是 6 小时过期。两个 key 函数按会话 ID 生成 key——历史用 `mem:hist:`、实体用 `mem:ent:`，前缀区分两层。

连接和常量有了，下一步写历史读写。

## 3. 第二步：短期历史滑动窗口

继续 `session.py`，写历史的读写。每说一句话往 List 尾部追加，同时裁掉超窗的旧消息：

```Python
async def append_message(conv_id: str, role: str, content: str) -> None:
    r = get_redis()
    await r.rpush(_hist_key(conv_id), json.dumps({"role": role, "content": content}, ensure_ascii=False))
    await r.ltrim(_hist_key(conv_id), -HISTORY_MAX, -1)
    await r.expire(_hist_key(conv_id), ENTITY_TTL)

async def get_history(conv_id: str) -> list[dict]:
    r = get_redis()
    items = await r.lrange(_hist_key(conv_id), 0, -1)
    return [json.loads(x) for x in items]
```

`append_message` 三步缺一不可：`rpush` 把一条 `{role, content}` 的 JSON 追加到列表尾部；`ltrim(-HISTORY_MAX, -1)` 把列表裁到只剩最后 20 条——这一步是滑动窗口的关键，不管对话多长，Redis 里始终只留最近 20 条，内存恒定；`expire` 续上过期时间，每次活跃都刷新存活期。

`ltrim` 那两个参数 `-HISTORY_MAX` 到 `-1` 用的是负索引，表示"从倒数第 20 个到最后一个"——这样裁完精确保留最新的 20 条。`get_history` 直接 `lrange 0 -1` 全取出来反序列化，顺序天然从旧到新，正好是对话时间序。

一个实现细节：写历史发生在编排的最后（一次请求处理完才把这轮问答写进去），不是开头——这样保证写进历史的回答是最终答案，而不是中间态。

![图片展示了append_message滑动窗口（Redis List）的实现。窗口每次活跃续期expire 6h，保留最右20条消息，越靠左越旧（更早的历史），越靠右越新（最近的对话）。新消息从尾部追加，旧消息通过ltrim(-20,-1)裁掉，只保留最右20条，裁掉旧消息。窗口内容从旧到新返回（1 → 2 → 20），并有颜色标识保留、裁掉、对话消息。该图与上下文介绍的会话记忆实现中短期历史滑动窗口相关，直观呈现了窗口操作过程。](https://cdn.example.com/blog/QCesbMCYLo2ybHxINsgcBWC1nQb.png)

历史有了，下一步写实体记忆。

## 4. 第三步：实体记忆累积

继续 `session.py`，写实体记忆。实体用 String 存一个 JSON 对象，核心是 `update_entities` 的合并逻辑：

```Python
async def get_entities(conv_id: str) -> dict:
    r = get_redis()
    raw = await r.get(_ent_key(conv_id))
    return json.loads(raw) if raw else {}

async def update_entities(conv_id: str, new_entities: dict) -> dict:
    """合并新抽取到的非空实体到记忆，返回合并后的实体。"""
    current = await get_entities(conv_id)
    for k, v in (new_entities or {}).items():
        if v not in (None, "", [], {}):
            current[k] = v
    r = get_redis()
    await r.set(_ent_key(conv_id), json.dumps(current, ensure_ascii=False), ex=ENTITY_TTL)
    return current
```

`update_entities` 短短几行，藏着两个关键决策。一是**空值过滤**：`if v not in (None, "", [], {})`，只有非空的新实体才写进记忆。这一步至关重要——意图识别每轮都输出完整的实体字段，但大多数字段本轮是空的（用户这句没提到）。如果不过滤，本轮的空 request_id 会把上一轮记下的 request_id 覆盖成空，记忆等于白记。空值过滤保证"只补充、不抹除"。二是**新值覆盖**：新实体有值就 `current[k] = v` 覆盖，因为用户最新提供的信息通常代表当前真正想问的。

还有个设计是**读改写一体、返回合并结果**：先 `get_entities` 读当前记忆，合并后 `set` 写回，并把合并后的完整实体返回——调用方拿到的是"所有累积下来的实体"，而不只是本轮新抽的几个。写回带 `ex=ENTITY_TTL` 续期。

为什么实体用 String、历史用 List？因为访问模式不同：历史是"按时间追加、按窗口裁剪、顺序读"，List 正好对上；实体是"整体读、合并、整体写回"，没有按元素增删的需求，String 存 JSON 最简单。

![图片展示了update_entities函数中空值过滤与覆盖的流程。左侧为本轮新抽取实体，有request_id、error_code、endpoint三个字段。中间是判断v是否非空，非空则覆盖写入，空值跳过保留。右侧是记忆中已有实体，同样有request_id、error_code、endpoint字段。最终合并后写回记忆，request_id、endpoint保持不变，error_code被覆盖为AUTH_KEY_EXPIRED。该图与上下文介绍的实体记忆累积设计相关，直观呈现了实体读写逻辑。](https://cdn.example.com/blog/I4o8bwueAo4TLCxkJgPcOZtsnBd.png)

读写函数齐了，下一步把它接进编排。

## 5. 第四步：接进编排

记忆的价值在"读得出、用得上"。它在编排管线里走一个闭环——开头读、中间用、末尾写回。这部分在 `supervisor.py`。开头 `load_context` 节点读出历史和实体写进状态：

```Python
async def load_context(state: AgentState) -> dict:
    conv = state["conversation_id"]
    history = await session.get_history(conv)
    entities = await session.get_entities(conv)
    return {"history": history, "collected_entities": entities}
```

中间意图节点消费历史做指代消解、并把本轮新实体合并进记忆：

```Python
# intent_node 里：
merged = await session.update_entities(state["conversation_id"], res["entities"]
```

`update_entities` 返回的 merged 是合并后的完整实体——这意味着第二轮哪怕只说"怎么解决"，merged 里依然带着第一轮的 request_id，api_error 的澄清判定就不会再触发追问。这就是"多轮不重复追问"落地的地方。

末尾把本轮问答写回历史（正常路径和缓存命中路径都写，保证缓存命中也不破坏多轮上下文）：

```Python
# run 末尾：
await session.append_message(conversation_id, "user", query)
await session.append_message(conversation_id, "assistant", result["answer"])
```

一进一出，下一轮 load_context 就能拿到包含本轮的完整上下文。至此记忆模块和它的编排接入就齐了。

## 6. 运行验证

模拟两轮对话验证"不重复追问"。第一轮给 request_id，第二轮只问"怎么解决"，看第二轮还会不会追问：

```Python
import asyncio
from app.memory import session

async def main():
    conv = "conv_mem_test"
    # 第一轮抽到的实体写进记忆
    m1 = await session.update_entities(conv, {"request_id": "req_abc", "error_code": ""})
    print("第一轮 merged:", m1)
    # 第二轮没抽到新实体（空），记忆应保留 request_id
    m2 = await session.update_entities(conv, {"request_id": "", "endpoint": ""})
    print("第二轮 merged:", m2)
    # 历史读写
    await session.append_message(conv, "user", "接口401")
    await session.append_message(conv, "assistant", "请提供 request_id")
    print("history:", await session.get_history(conv))

asyncio.run(main())
```

预期输出——第二轮虽然传了空 request_id，记忆里的 req_abc 仍在（空值没覆盖）：

```Plain Text
第一轮 merged: {'request_id': 'req_abc'}
第二轮 merged: {'request_id': 'req_abc'}
history: [{'role': 'user', 'content': '接口401'}, {'role': 'assistant', 'content': '请提供 request_id'}]
```

第二轮的空 request_id 没有把第一轮的 req_abc 抹掉（空值过滤生效），历史也正确读写，说明记忆按预期工作。在真实编排里，这就让第二轮诊断能直接复用 req_abc，不再追问。

## 7. 小结

会话记忆的实现里，`update_entities` 的空值过滤是最关键的一行。意图识别每轮都输出完整的实体字段，绝大多数字段本轮为空，如果原样合并，空值会把之前累积的关键信息冲掉。`if v not in (None, "", [], {})` 这个判断决定了记忆是"只补充不抹除"还是"每轮重置"，多轮不重复追问能否成立全看它。

两层记忆用不同 Redis 结构，是按访问模式选的——历史要按时间追加、按窗口裁剪、顺序读，用 List 配 rpush+ltrim+lrange 正好；实体要整体读、合并、整体写回，用 String 存 JSON 最直接。配上 6 小时 TTL 自动过期，不需要任何定时清理逻辑。这是选数据结构时一条通用的判断依据：先看数据怎么被读写，再决定用什么结构，而不是反过来。