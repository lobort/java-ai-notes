---
title: "3. 技术选型与架构总览"
description: "前两篇我们把业务讲清楚了：API 开放平台的技术支持要解决首响慢、反复追问、跨系统定位这些老问题，目标是做一套能理解技术问题、能查文档、能查日志、能解释账单、搞不定时带着完整证据自动建单转人工的多 Agent 系统。需求定了，下一步绕不…"
pubDate: 2026-12-22
category: "AI 应用开发"
tags: [RAG, Agent, MySQL]
draft: true
---
# 3. 技术选型与架构总览

前两篇我们把业务讲清楚了：API 开放平台的技术支持要解决首响慢、反复追问、跨系统定位这些老问题，目标是做一套能理解技术问题、能查文档、能查日志、能解释账单、搞不定时带着完整证据自动建单转人工的多 Agent 系统。需求定了，下一步绕不开的就是选型：用什么语言、什么 Web 框架、什么编排框架、什么模型、什么向量库和数据库，再把它们拼成一套能跑、能演示、能压测的系统。

这一篇就把整套技术栈摊开讲清楚——为什么是 LangGraph 而不是直接堆 Prompt，为什么是混合检索的 Milvus 而不是纯向量库，为什么模型统一走通义千问 DashScope。最后给出三层架构的预览和后端目录结构的规划，作为后面方案设计篇、代码实践篇的地图。

## 1. 技术栈全景

先把整套技术栈一次性摆出来，后面再逐个解释为什么。DevSupport AI 是一个典型的"Python 后端 + 大模型应用"项目，技术栈大致可以分成五块：服务框架、Agent 编排、模型能力、存储、前端。

![这张图是DevSupport AI的技术栈全景图，将该项目的技术栈分为五大核心板块，从上至下依次为前端、服务框架、Agent编排、模型能力、存储板块。前端板块涉及React、Vite、Ant Design、React Flow；服务框架板块为Python搭配FastAPI；Agent编排板块使用LangGraph，还标注了编号为1到3的步骤流程；模型能力依托通义千问DashScope，包含qwen-turbo、qwen-plus、text-embedding-v3、gte-rerank-v2等工具；存储板块则包含Milvus、MySQL、Redis，和上下文介绍的技术栈内容完全对应。](https://cdn.example.com/blog/ZgUrb0JrZorzm2xa9EvcZIhonje.png)

服务框架这块是 Python 3.11 加 FastAPI。FastAPI 原生支持异步和 SSE 流式输出，对话接口要做打字机效果靠的就是它；Pydantic 做请求校验和配置管理也很顺手，配合 pydantic-settings 把所有模型档位、阈值、连接地址都收进一个 Settings 类。

Agent 编排用 LangGraph。它把多个 Agent 的协作建模成一张显式的状态图（StateGraph），节点是各个 Agent，边是流转关系，支持条件分支和并行节点。这正好对上我们的需求：意图路由后要按问题类型分流，429 这种复合问题要并行调用多个专业 Agent，安全审查必须串在最终回复之前。

模型能力（对话、向量化、重排）统一走通义千问 DashScope 的 OpenAI 兼容接口。对话用 qwen-turbo 和 qwen-plus 两个档位做分层，向量化用 text-embedding-v3（1024 维），重排用 gte-rerank-v2。一个 DashScope API Key 就把这三件事全办了，不用再各自接不同厂商。

存储是三件套：Milvus 存知识切片的向量，做语义检索和标量过滤；MySQL 8 存业务数据，包括租户、用户、会话、消息、工单、调用日志、错误码、套餐账单和链路 trace；Redis 存会话记忆、语义缓存和路由缓存。三者都用 Docker 起，一条 `docker compose up -d` 拉齐。

把上面的选型汇成一张表，方便速查，表后面会逐块解释。

| 层次 | 选型 | 说明 |
|-|-|-|
| 语言 | Python 3.11+ | 后端主语言、AI 生态最全 |
| Web 框架 | FastAPI | 异步 + 原生 SSE + Pydantic 校验 |
| 认证 | JWT(python-jose) + passlib(bcrypt) | 登录鉴权、租户/角色注入 |
| Agent 编排 | LangGraph | 显式状态图、条件分支、并行节点 |
| LLM | 通义千问 Qwen（DashScope） | OpenAI 兼容，qwen-turbo / qwen-plus |
| Embedding | DashScope text-embedding-v3 | 1024 维向量 |
| Rerank | DashScope gte-rerank-v2 | 混合检索后精排 |
| 向量库 | Milvus（Standalone, Docker） | 混合检索、标量过滤、HNSW 索引 |
| 关系库 | MySQL 8（Docker） | SQLAlchemy 2.0 异步驱动 |
| 缓存/会话 | Redis（Docker） | 会话记忆、语义缓存、路由缓存 |
| 前端 | React + Vite + Ant Design | 对话页 + 工作台 + 链路可视化 |
| 链路可视化 | React Flow | AgentTrace 节点图 |
| 配置 | pydantic-settings + .env | provider/模型/阈值配置化 |
| 评估/压测 | pytest + 评测脚本 + asyncio | 评估集与性能对比 |

这张表里有一个贯穿始终的设计原则：LLM、Embedding、Rerank、向量库、关系库都走接口抽象，具体实现可替换。选型变了，不影响主体代码。这一点在后面讲代码时会反复看到。

## 2. 为什么选这些技术

表里的每一项都不是随手定的。下面按块展开，讲清楚每个选择背后的权衡。

### 2.1 Python 与 FastAPI

选 Python 几乎是不用犹豫的。大模型应用的生态——不管是 LangGraph、LangChain，还是各种向量库的 SDK、分词库、评估工具——都是 Python 生态最齐全。用别的语言不是不能做，而是一路上要自己补轮子，不划算。

Web 框架选 FastAPI 主要看中三点。第一是异步，整个 Agent 链路里到处是 I/O 等待：调 DashScope、查 Milvus、查 MySQL、读 Redis，用 async/await 能把这些等待重叠起来，尤其是 429 场景下多个工具并发调用，异步是天然合适的。第二是原生 SSE，对话要做流式输出，用 FastAPI 的 StreamingResponse 几行就能把模型生成的 token 一段段推给前端。第三是 Pydantic，请求体校验、响应序列化、配置管理一套下来，代码里很少出现手写的参数校验。

配置集中放在一个 Settings 类里，用 pydantic-settings 从 `.env` 读。这是项目里真实的配置骨架：

```Python
class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    # ----- LLM / Embedding / Rerank (DashScope, OpenAI 兼容) -----
    dashscope_api_key: str = ""
    llm_base_url: str = "https://dashscope.aliyuncs.com/compatible-mode/v1"
    llm_model_small: str = "qwen-turbo"
    llm_model_large: str = "qwen-plus"
    embedding_model: str = "text-embedding-v3"
    embedding_dim: int = 1024
    rerank_model: str = "gte-rerank-v2"

    # ----- 业务阈值 -----
    intent_confidence_threshold: float = 0.6    # 意图置信度低于此值触发澄清追问
    rag_score_threshold: float = 0.3            # rerank 分达标即判文档命中
    rag_vec_hit_threshold: float = 0.45         # 向量余弦达标即判文档命中（与上者取其一）
    tool_timeout_seconds: float = 3.0           # 单次工具调用超时
    semantic_cache_sim_threshold: float = 0.95  # 语义缓存命中所需的最低相似度
```

把模型档位、各类阈值（意图置信度 0.6、RAG 得分阈值 0.3、工具超时 3 秒、语义缓存相似度 0.95）都收进配置，好处是调优时不用改代码——调个 `.env` 里的值重启就生效。后面讲语义缓存、模型分层时会一直用到这些配置项。

### 2.2 为什么是 LangGraph

这是整个选型里最值得展开的一条。很多人一听"多 Agent"就觉得玩虚的，一个足够强的大模型加一堆 Prompt 不是也能干吗？要说清楚为什么不行，得先看看单 LLM 方案到底卡在哪里。

#### 2.2.1 单 LLM 方案的局限性

设想一下用一次大模型调用把所有事都干了：把用户问题、一堆文档、所有工具说明、脱敏规则、建单格式全塞进一个超长 Prompt，让模型自己去想该查什么、该怎么答。刚开始看着能跑，但一上量、一复杂，问题全出来了。

第一是**控制不住**。我们需要"安全审查必须在最终回复之前执行"这类硬约束，但单 LLM 是个黑盒，你只能在 Prompt 里"拜托"它先脱敏再输出，模型偶尔忘了你拿它没辙。跨系统的项目不能把安全建立在"模型希望听话"上。

第二是**不能并行**。429 复合问题要同时查调用量、查套餐 QPS、检索限流文档，这三件事本可以同时进行。单 LLM 只能一步步顺序调工具，慢不说，还浪费了可并行的机会。

第三是**出错难隔离**。某个子能力出了问题（比如账单工具超时），整个回答就垃圾了。我们希望单个 Agent 出错能单独降级，不拖垮整条链路，这在一个黑盒调用里是做不到的。

第四是**观测不了**。出了 Badcase 要定位是哪一步错了——意图识错、还是检索没命中、还是工具返回有问题。单 LLM 一顿输出，中间过程全黑，根本无从拆解。

一句话总结：单 LLM 适合"一问一答"的简单场景，但我们要的是一个有状态、要分流、要并行、要分步可控、要能跟踪的工作流，这是两回事。

#### 2.2.2 LangGraph 带来什么

LangGraph 的核心是把业务逻辑建成一张显式的状态图。你先定义一个共享状态 `AgentState`，里面装着意图、实体、检索片段、工具结果、草稿答案、最终答案、链路记录这些字段；然后把每个 Agent 定义成一个节点，节点之间用边连起来，边上可以挂条件。整个管线是这样的：

```Plain Text
load_context → intent → [clarify?] → specialists（并行）→ ticket → summarize → security
```

这张图把前面单 LLM 的四个痛点一个一个接住了。管线是串行的，security 节点被放在最后，从结构上保证了安全审查一定在最终回复之前执行，不靠"拜托模型"。specialists 这一步用并行边 fan-out，429 场景下多个专业 Agent 同时跑，跑完再 fan-in 汇总。每个节点进出都写一条 AgentTrace，耗时、token、状态、命中文档都落库，出了 Badcase 能逐节点回放。任一节点异常走 fallback 分支，单 Agent 出错不拖垮整体。

还有一点很实际：LangGraph 的状态图是"看得见"的。节点、边、条件都是代码里明确写出来的，而不是藏在一大段 Prompt 的自然语言里。这让整个编排逻辑可读、可测、可改，新增一个专业 Agent 就是加一个节点、接几条边，不用动别的部分。

![图片展示了单LLM（黑盒）与多Agent（LangGraph DAG）的对比。左侧单LLM黑盒中，用户意图、检索、工具、脱敏等环节控制不住、不能并行、出错不隔离、链路不可观测。右侧多Agent（LangGraph DAG）中，load_context、intent、specialists、summarize、security等环节节点计时可测，诊断、账单、文档等环节节点计时可测，呈现了清晰的编排逻辑。该图与上下文紧密相关，直观呈现了多Agent编排逻辑的优势。](https://cdn.example.com/blog/AUuDbw66FokKsNxpQVkcGYgjnod.png)

#### 2.2.3 为什么选LangGraph

选 LangGraph 还要和同类方案比一比。一种思路是用 LangChain 的 AgentExecutor 这类"模型自主决策"的 ReAct 循环，让模型自己决定下一步调什么工具。这种方式灵活，但控制力太弱：你很难强制要求"安全审查必须最后跑"，也难以做确定性的并行，调试起来跟单 LLM 一样难。另一种思路是用多个 Agent 自由对话的框架（比如 AutoGen 那种群聊式），适合开放式探索，但对我们这种"流程固定、结果可验证、要压测"的生产场景反而太发散。

LangGraph 恰好在中间：它用显式的图把流程固定下来（哪些节点、怎么流转、哪里并行、哪里条件分支），同时又保留了每个节点内部调用大模型的灵活。对一个要上线、要可控、要能量化的项目来说，这种"结构明确 + 局部智能"的组合是最贴合的。

### 2.3 为什么选择通义千问 DashScope

模型这块，对话、向量化、重排三件事统一走通义千问 DashScope。选它有几个很现实的理由。

第一，DashScope 提供 OpenAI 兼容模式，接口形状跟 OpenAI 一致，用官方的 openai 库改个 base_url 和 api_key 就能调，迁移成本极低。第二，一套 DashScope 同时提供了对话模型（qwen 系列）、Embedding（text-embedding-v3）和 Rerank（gte-rerank-v2），一个 API Key 把三件事全办了，不用在几家供应商之间凑。第三，国内访问稳定、合规上也省心，对一个要跑实验、要演示的项目来说这很重要。

项目里把这些都封在一个 LLM 客户端里，对外提供 chat / embed / rerank 三个方法。因为走的是 OpenAI 兼容接口，调用起来就是这个样子：

```Python
from openai import OpenAI

client = OpenAI(
    api_key=settings.dashscope_api_key,
    base_url=settings.llm_base_url,  # https://dashscope.aliyuncs.com/compatible-mode/v1
)

# 对话（分层后传入 qwen-turbo 或 qwen-plus）
resp = client.chat.completions.create(
    model=settings.llm_model_large,
    messages=[{"role": "user", "content": "..."}],
)

# 向量化
emb = client.embeddings.create(
    model=settings.embedding_model,  # text-embedding-v3
    input=["..."],
)
```

这里要特别注意：本项目的大模型调用统一用通义千问 DashScope，不是 OpenAI。只是因为 DashScope 实现了 OpenAI 兼容协议，所以能用 openai 这个客户端库来调，本质调的是阿里云的 qwen 模型。这也是前面说的"接口抽象"的一个体现：哪天要换别的 OpenAI 兼容 provider，改配置就行，不用动业务代码。

模型还做了分层。简单任务走小模型降本降延迟，复杂任务走大模型保质量，路由逻辑是一个简单的 `model_for` 函数：

```Python
# 任务 -> 模型档位
_SMALL_TASKS = {"intent", "clarify", "chitchat", "route", "cache_match"}
_LARGE_TASKS = {"diagnose", "summarize", "rag_generate", "billing_explain"}


def model_for(task: str) -> str:
    """根据任务类型返回模型名。未知任务默认大模型（偏保守）。"""
    if task in _SMALL_TASKS:
        return settings.llm_model_small   # qwen-turbo
    return settings.llm_model_large       # qwen-plus
```

意图识别、澄清追问、闲聊、路由、缓存匹配这些轻任务走 qwen-turbo；诊断、汇总、RAG 生成、账单解释这些重任务走 qwen-plus。未知任务默认走大模型，宁可多花点也不出错。这个分层后面会在缓存与模型分层篇展开算账。

### 2.4 为什么选择 Milvus

向量库选 Milvus，最核心的原因是我们要的不是"纯向量检索"，而是"向量 + 标量过滤"的混合能力。API 文档场景有一个很明显的特点：错误码、接口名这类问题需要精确匹配，而"签名怎么生成"这类问题需要语义检索。如果我问的是错误码 SIGN_INVALID，最好能直接按 error_code 标量字段精确过滤出来，而不是只靠向量相似度猜。

Milvus 同时支持向量检索、标量过滤和 HNSW 索引，一个 collection 里除了 embedding 向量，还能存 doc_title、section、error_code、version 这些标量字段。这让我们能把"错误码精确匹配热路径"和"文档语义检索"放在同一个库里，不用额外再接一套检索系统。知识切片的 collection 结构是这样的：

```Python
schema = client.create_schema(auto_id=True, enable_dynamic_field=False)
schema.add_field("pk", DataType.INT64, is_primary=True)
schema.add_field("embedding", DataType.FLOAT_VECTOR, dim=VECTOR_DIM)  # 1024 维
schema.add_field("content", DataType.VARCHAR, max_length=4000)        # 原文片段
schema.add_field("doc_title", DataType.VARCHAR, max_length=256)       # 标题（引用 + 标量过滤）
schema.add_field("section", DataType.VARCHAR, max_length=256)         # 章节
schema.add_field("category", DataType.VARCHAR, max_length=64)         # 分类
schema.add_field("error_code", DataType.VARCHAR, max_length=64)       # 错误码（标量精确匹配）
schema.add_field("version", DataType.VARCHAR, max_length=32)          # 版本

index_params.add_index(
    field_name="embedding", index_type="HNSW", metric_type="COSINE",
    params={"M": 16, "efConstruction": 200},
)
```

向量索引用的是 HNSW，度量方式是 COSINE（余弦相似度，值越大越相似）。HNSW 是一种基于图的近似最近邻索引，在召回率和查询速度之间平衡得很好，适合这种几千到几万切片规模的知识库。

那为什么不用更轻量的 pgvector？早期方案确实考虑过 pgvector，但考虑到后期要做混合检索、HNSW 索引、标量过滤这些偏向向量检索的能力，Milvus 作为专业向量库更合适，也更贴近生产环境的选型。Standalone 版本用 Docker 一键起，自带 etcd 和 minio 依赖。

### 2.5 MySQL、Redis 与前端

关系库用 MySQL 8，业务数据都是结构化的，表与表之间有明确的关系（租户—用户—会话—消息—工单—调用日志），用关系库最自然。配合 SQLAlchemy 2.0 的异步驱动，跟 FastAPI 的异步一贯到底。项目用 init 脚本自动建表并灌入种子数据（mock 的日志、套餐、账单、工单、租户、预置账号），开箱即可登录演示。

Redis 承担三个角色：会话记忆（历史窗口加已收集实体）、语义缓存（query embedding 余弦相似度命中则跳过整条链路）、路由缓存（相同意图的路由结果缓存）。这些都是读写频繁、对延迟敏感、不需要持久化的数据，Redis 是天生适合的。

前端选 React + Vite + Ant Design 是出于演示效率：Ant Design 现成组件多，对话页、表格、看板都能快速搭起来。链路可视化特意选了 React Flow，因为 AgentTrace 是一张节点图，用 React Flow 能把意图→路由→Agent→工具→安全这条链路画出来、逐步点亮，每步显示耗时和 token，这是最能体现项目价值的一个画面。Markdown 渲染用 react-markdown。客户侧的对话页、内部侧的工单工作台、观测侧的指标看板都在这一套里。

## 3. 三层架构预览

技术栈选定后，把它们怎么组织成一个系统？整个 DevSupport AI 可以看成三层：交互层、Agent 编排层、基础能力层。这里先给一个预览，方案设计篇的《系统架构总览》会把每一层拆开详讲。

![图片展示了DevSupport AI系统架构。交互层包括对话页、工作台和链路可视化，API层为FastAPI，提供对话等接口并做鉴权和租户隔离。Agent编排层有load_context、intent、Supervisor等环节，涉及专业Agent、API诊断、Biling等。基础能力层有RAG服务、工具服务、记忆服务等，还包含Milvus、MySQL、Redis等数据库。该图与上文介绍的DevSupport AI三层架构相呼应，直观呈现了各层具体内容及关系。](https://cdn.example.com/blog/OMVWb1Av0oGmidxCKkkc1xQpnbe.png)

### 3.1 交互层

最上层是前端加 API 层。前端是 React 的对话页、工作台和链路可视化；API 层是 FastAPI，提供对话（SSE 流式）、会话、工单、工作台、链路、评估这些接口，并在这一层做鉴权和租户上下文注入。外部用户只能访问本租户的数据，这一道隔离就是在进入业务逻辑之前做的。

### 3.2 Agent 编排层

中间是 LangGraph 的 Supervisor 状态图。Supervisor 是中央调度器，按 `load_context → intent → [clarify?] → 专业 Agent（可并行）→ summarize → security` 的顺序调度，全程落 trace。专业 Agent 包括 Intent Router、Doc RAG、API Diagnostic、Billing、Ticket、Security。每个 Agent 职责单一，由状态图把它们串起来。

### 3.3 基础能力层

最下层是支撑 Agent 运转的能力服务：RAG 服务（切片、向量化、混合检索、Rerank、压缩、引用）、工具服务（业务工具注册、调用、脱敏、日志）、记忆/会话服务、兜底/降级控制、缓存与模型分层、可观测（trace 落库）、成本统计、评估服务。再往下就是 MySQL、Milvus、Redis 三个存储。

这三层的职责边界很清楚：交互层只管接入和鉴权，编排层只管调度和编排，能力层只管提供具体能力。一次请求从上往下穿一遍，再把结果从下往上返回，职责不交叉。

### 3.4 一次请求怎么走

把三层串起来看一次完整请求：用户在对话页发一条"接口一直返回 401"，请求先进 FastAPI 的对话接口，鉴权、注入租户上下文；进入 Supervisor 状态图后，先 load_context 读会话记忆，再由 Intent Router 识别出意图是 API 报错、抽取出缺的 request_id；缺关键实体就走 clarify 追问，信息齐了就路由到 API Diagnostic Agent，调日志工具和 API Key 状态工具、同时走 Doc RAG 检索 401 文档；然后 summarize 汇总，security 脱敏密钥，最后落 trace 返回。这一整条链路，正是三层架构和技术栈协同工作的结果。

## 4. 目录结构规划

技术栈和架构落到代码里，就是一套目录结构。后端代码全部在 `backend/app/` 下，按职责分包，跟上面三层架构一一对应。这是项目里真实的后端目录：

```Python
backend/app/
├─ main.py             FastAPI 入口
├─ config.py           pydantic-settings 配置
├─ security.py         JWT 签发/校验 + 密码哈希
├─ deps.py             依赖注入：当前用户 / 租户上下文
├─ db.py               数据库连接
├─ models.py           SQLAlchemy ORM
├─ api/                对外接口层
│  ├─ auth.py          登录 / 当前用户
│  ├─ chat.py          SSE 对话
│  └─ conversations.py / tickets.py / workbench.py / traces.py / docs.py / eval.py
├─ agents/             Agent 编排层
│  ├─ supervisor.py    LangGraph 状态图组装 + 调度
│  ├─ state.py         AgentState
│  └─ intent_router.py / doc_rag.py / api_diagnostic.py / billing.py / ticket.py / security.py
├─ rag/                RAG 服务
│  └─ ingest.py / retriever.py / reranker.py / compressor.py / store.py
├─ tools/              工具调用中心
│  └─ registry.py / logs.py / apikey.py / billing_tools.py / ticket_tools.py
├─ memory/session.py   会话记忆
├─ llm/                模型能力
│  ├─ client.py        DashScope OpenAI 兼容封装
│  └─ router.py        模型分层 model_for
├─ guardrail/          脱敏与兜底
│  └─ desensitize.py / fallback.py
├─ observability/      可观测与成本
│  └─ trace.py / cost.py
├─ cache/              缓存
│  └─ semantic_cache.py / route_cache.py / redis_client.py
└─ schemas/            Pydantic DTO
```

这个目录的分包逻辑跟架构是对得上的：`api/` 是交互层，`agents/` 是编排层，剩下的 `rag/`、`tools/`、`memory/`、`llm/`、`guardrail/`、`observability/`、`cache/` 都是基础能力层。每个包职责单一，后面代码实践篇的每一篇几乎都对应这里的一个包。

还有几个同级目录值得一提：`data/` 放知识库源文档和 mock 种子数据，`eval/` 放评测集和评估脚本，`benchmark/` 放压测脚本，`scripts/` 放建表和知识库 ingest 脚本。前端在 `frontend/src/` 下，按 `pages/`（Chat、Workbench 等）和 `components/`（ChatStream、DiagnosisCard、TraceFlow、EntityHighlight）分。

![图片为后端目录结构与三层架构映射图，展示了`backend/app/`下的`api/`、`agents/`、`rag/`、`tools/`、`memory/`、`llm/`、`guardrail/`、`observability/`、`cache/`等目录与三层架构的关系。其中，`api/`对应交互层，`agents/`、`rag/`、`tools/`等对应编排层，`memory/`、`llm/`、`guardrail/`、`observability/`、`cache/`等对应能力层。该图与文档中目录结构规划部分上下文对应，直观呈现了后端架构设计。](https://cdn.example.com/blog/HHpubiNosogMkMxVhFrcGggCnRe.png)

项目还有一个很重要的工程化特点：一键起。基础设施（MySQL、Redis、Milvus）统一由 docker-compose.yml 拉起，一条 `docker compose up -d` 起全套；MySQL 通过初始化脚本自动建表并写入种子数据，Milvus Standalone 自带 etcd 和 minio。应用通过 `.env` 配置连接地址，一个 DashScope API Key 就能跑起来。这也是"完整工程化"这个亮点的由来。

## 5. 小结

项目技术栈是 Python 3.11 + FastAPI + LangGraph + Milvus + MySQL + Redis + 通义千问 DashScope，每一项背后都有明确的理由：Python 生态最齐，FastAPI 的异步和 SSE 合适多工具并发与流式输出，LangGraph 用显式状态图解决了单 LLM 的黑盒问题，Milvus 的混合检索兜上了错误码精确匹配和文档语义检索共存的需求，MySQL 和 Redis 各司其职，DashScope 一个 Key 拿下对话、向量化、重排。

架构上，整个系统分交互层、Agent 编排层、基础能力层三层，职责清晰、上下依赖单向；后端目录按这三层分包，`api/`、`agents/` 和一批能力包一一对应。有了这张地图，后面方案设计篇会把每一层、每一个能力拆开详讲，代码实践篇再手把手把它们写出来。需求分析篇到这里就告一段落，接下来我们进入怎么设计的阶段。