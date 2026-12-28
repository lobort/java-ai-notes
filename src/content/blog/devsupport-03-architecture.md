---
title: "3. 技术选型与架构总览"
description: "前两篇我们把业务讲清楚了：API 开放平台的技术支持要解决首响慢、反复追问、跨系统定位这些老问题，目标是做一套能理解技术问题、能查文档、能查日志、能解释账单、搞不定时带着完整证据自动建单转人工的多 Agent 系统。需求定了，下一步绕不…"
pubDate: 2026-12-22
category: "AI 应用开发"
tags: [RAG, Agent, MySQL]
draft: true
---
# 3. 技术选型与架构总览

需求分析搞清楚了"做什么"，接下来要回答的就是"用什么做"和"怎么组织"。技术选型不是挑最火的技术堆上去，而是在项目需求、团队能力、生态成熟度之间找到那个最合适的平衡点。选对了技术栈，后面的开发过程会顺畅很多；选错了，轻则绕弯路，重则推倒重来。

这篇文章会做两件事。第一，把 InterviewAgent 用到的每一项技术都交代清楚——不仅告诉你选了什么，更重要的是告诉你为什么选它、有没有考虑过别的选项、别的选项差在哪。第二，给出整个系统的三层架构设计和项目目录结构，让你在写第一行代码之前就对整个项目的骨架有清晰的认知。

## **1. 技术栈全景**

先把 InterviewAgent 的完整技术栈摊开来看一眼，有个整体印象，后面再逐个展开。

| 类别 | 技术选型 | 用途 |
|-|-|-|
| 编程语言 | Go 1.22+ | 主语言 |
| AI 框架 | 字节跳动 Eino（CloudWeGo） | Agent 编排、工具调用、RAG |
| 大模型 | 通义千问（DashScope API） | LLM 推理 |
| Embedding | 通义千问 text-embedding-v3 | 文本向量化 |
| 向量数据库 | Milvus | 向量存储与检索 |
| 缓存 | Redis | 会话缓存、短期记忆 |
| 持久化存储 | MySQL | 用户画像、面试历史、长期记忆 |
| MCP 工具 | GitHub MCP / Web Scraper MCP | 外部工具集成 |
| 容器化 | Docker + Docker Compose | 基础设施一键部署 |

这张表里的每一项都不是随便选的。接下来我们按"语言和框架""大模型和 Embedding""存储层""工具和部署"四个维度逐个聊。

![](/images/BOCDbaUrIoALWSxVA0Vcfx6Yn8g.webp)

## **2. 编程语言**

这个问题对于"Go Agent 系列教程"的读者来说可能不需要过多解释——你来看这个系列，大概率就是冲着 Go 来的。但还是值得简单说一下 Go 在大模型应用开发领域的定位。

目前大模型应用开发领域最主流的语言是 Python，这没什么好争的。LangChain、LlamaIndex、CrewAI 这些最知名的 Agent 框架都是 Python 生态的，社区最活跃、教程最多、上手最快。如果你的目标只是"最快做出一个 demo"，Python 确实是第一选择。

但 Go 在这个领域有自己独特的价值。首先是**性能和并发**。Go 的 goroutine 和 channel 天然适合处理多 Agent 并发执行、流式输出、异步工具调用这些场景。一个 Python 的 async/await 能做的事情，Go 用 goroutine 做起来更自然、性能更好。在实际生产环境中，很多公司的后端服务是 Go 写的，如果 AI 能力要集成到现有的 Go 服务里，用 Go 开发 Agent 就省去了跨语言调用的麻烦。

其次是**工程化能力**。Go 的静态类型、编译检查、标准化的项目结构，都让大型项目的维护成本比 Python 低不少。当你的 Agent 系统从 demo 走向生产级别时，Go 的这些工程化优势会越来越明显。

最后是**生态在快速补齐**。字节跳动的 Eino 框架已经提供了和 LangChain 对标的核心能力——ChatModel、Tool、Prompt、Graph 编排、RAG 组件一应俱全。虽然生态规模还不能和 Python 比，但用来做一个完整的 Agent 应用已经完全够用了。

## **3. AI 框架**

AI 框架是整个项目的骨架，它决定了你用什么方式定义 Agent、编排工作流、调用工具、集成 RAG。这个选型至关重要。

### **3.1 Go 生态的 AI 框架有哪些**

目前 Go 生态中能用来做大模型应用开发的框架主要有三个。

**LangChainGo** 是 LangChain 的 Go 语言移植版。优点是概念和 Python 版的 LangChain 基本一致，如果你之前用过 Python 版 LangChain，上手会很快。但它的问题也很明显：维护不够活跃，版本更新慢，很多 Python 版已经有的功能（比如 LangGraph 图编排）在 Go 版本中还没有实现。而且因为是"移植"而不是"原生设计"，有些 API 用起来比较别扭，Go 的风格不够纯粹。

**Ollama Go SDK** 严格来说不是一个 Agent 框架，而是 Ollama（本地大模型推理引擎）的 Go 客户端。它只管和 Ollama 服务通信，能做模型推理调用，但不提供 Agent 编排、工具调用、RAG 这些上层能力。用它来做 InterviewAgent 这种多 Agent 系统，需要自己造大量的轮子。

**Eino（字节跳动 CloudWeGo）** 是字节跳动开源的 Go 语言 AI 应用开发框架。它的定位就是"Go 语言的 LangChain + LangGraph"，从设计之初就是按照 Go 的风格来做的，而不是从 Python 移植。它提供了 ChatModel、Tool、Prompt Template、Graph/Chain 编排、RAG（Retriever/Indexer）、Callback 等核心组件，并且通过 `eino-ext` 扩展包支持接入各种大模型、向量数据库和工具。

### **3.2 为什么选 Eino**

选 Eino 的核心理由有三个。

第一是 **Graph 编排能力**。InterviewAgent 的核心就是七个 Agent 通过 DAG 编排协作（一个聊天 Agent + 六个面试流程 Agent），这需要框架有成熟的图编排能力。Eino 的 Graph 组件支持节点定义、边连接、条件分支、并行执行等特性，可以很自然地表达"JD 分析完成后，同时启动简历匹配"这样的并行逻辑，也能表达"根据匹配度高低走不同的出题策略"这样的条件分支。LangChainGo 目前不支持这种图编排，用它来做的话只能自己写调度逻辑。

第二是**组件生态完整**。Eino 通过 `eino-ext` 提供了丰富的扩展组件：OpenAI 兼容接口的模型接入（可以直接对接通义千问）、Milvus 向量数据库的 Retriever/Indexer、Redis 的缓存组件、MCP 协议的客户端支持。InterviewAgent 需要的核心能力，在 Eino 的生态中基本都有现成的组件可用，不需要从零实现。

第三是**活跃维护和企业级验证**。Eino 是字节跳动内部大规模使用的框架，经过了实际业务场景的验证，代码质量和稳定性有保障。而且它在 GitHub 上的维护非常活跃，issue 响应快，功能迭代频率高。

![](/images/CXJFbjjDto59jjxEMa2caOHOnld.webp)

### **3.3 Eino 和 Python 生态的对比**

大家可能会想：既然 Python 生态的 LangChain 和 CrewAI 那么成熟，为什么不直接用 Python 呢？这个问题值得正面回应一下。

如果你是纯粹想学大模型应用开发、不在乎用什么语言，Python 生态确实选择更多、社区更大。但如果你的情况属于以下任何一种——你是 Go 开发者想拓展 AI 技能树、你的公司后端主要用 Go、你想把 Agent 能力集成到现有 Go 服务中——那用 Go + Eino 就是更合理的选择。

从框架能力上看，Eino 和 LangChain 的核心功能已经基本对齐。ChatModel 对应 LangChain 的 LLM/ChatModel，Tool 对应 LangChain 的 Tool，Graph 编排对应 LangGraph，Retriever/Indexer 对应 LangChain 的 Retriever/VectorStore。API 设计风格不同（Go 风格 vs Python 风格），但能做的事情基本一样。

和 Spring AI（Java 生态）的对比也类似。Spring AI 走的是 Java 生态路线，依赖 Spring Boot 框架，对于 Java 开发者来说很友好，但对于 Go 开发者来说完全用不上。而且 Spring AI 目前也处于比较早期的阶段，Graph 编排能力还不如 Eino 成熟。

总结一下：**在 Go 生态中，Eino 是目前做多 Agent 应用开发的最佳选择，没有之一**。

## **4. 大模型与 Embedding**

### **4.1 大模型选型**

InterviewAgent 统一使用**通义千问**作为大模型。具体来说，通过通义千问 DashScope 平台提供的 OpenAI 兼容接口来调用。

选择通义千问的理由很实际。首先，它提供 OpenAI 兼容的 API 接口（`https://dashscope.aliyuncs.com/compatible-mode/v1`），这意味着所有支持 OpenAI 接口格式的客户端都能直接对接，Eino 的 `openai` 模型组件可以零成本接入。其次，通义千问的中文能力在国内大模型中属于第一梯队，对于一个中文面试场景来说非常合适。最后，DashScope 平台新用户注册就有免费额度，足够你把整个教程跑完，学习成本几乎为零。

我们会用到通义千问的三个模型档位。**qwen-plus** 是默认使用的通用模型，性价比高，适合 JD 分析、简历匹配、出题规划、面试对话等大多数场景。**qwen-turbo** 是轻量级模型，推理速度最快，适合对延迟要求高但任务不复杂的场景，比如面试过程中的实时评判。**qwen-max** 是最强能力的模型，适合需要复杂推理的场景，比如生成最终的评估报告和复习计划。

在代码中，切换模型只需要修改一个配置项，不影响任何业务逻辑。这也是使用 OpenAI 兼容接口的好处——模型是可以热插拔的。

### **4.2 Embedding 模型**

RAG 系统需要把文本转化为向量，这就需要 Embedding 模型。我们使用通义千问的 **text-embedding-v3** 模型，同样通过 DashScope API 调用。

text-embedding-v3 支持 8192 token 的输入长度，输出 1024 维的向量，在中文语义理解上表现优秀。对于面试题和技术文档这类中文技术内容的向量化，它的效果完全够用。

Embedding 模型的选择有一个原则：**和你的文本语言、领域保持一致**。比如你的面试题库全是中文的，那就应该选一个中文能力强的 Embedding 模型。如果选了一个主要针对英文训练的模型（比如 OpenAI 的 text-embedding-ada-002），中文语义的匹配质量就会打折扣。

## **5. 存储层选型**

InterviewAgent 的存储需求分三类：向量存储（RAG 检索）、会话缓存（短期记忆）、持久化存储（长期记忆和用户数据）。我们分别用 Milvus、Redis、MySQL 来承担这三类需求。

### **5.1 向量数据库：Milvus**

向量数据库是 RAG 系统的核心基础设施。InterviewAgent 的面试题库、技术文档都会被 Embedding 成向量存入向量数据库，检索时通过向量相似度来找到最相关的内容。

目前主流的开源向量数据库有 Milvus、Chroma、Weaviate、Qdrant 等。选择 Milvus 的理由主要有几个方面。

从功能角度看，Milvus 的检索能力是最完善的。它支持多种索引类型（IVF_FLAT、IVF_SQ8、HNSW，以及 AUTOINDEX），支持混合检索（向量检索 + 标量过滤），支持 Collection 管理。InterviewAgent 的题库存在单个 collection（`interview_questions`）里，靠 `user_id` 标量字段做用户隔离过滤——检索时只返回当前用户上传的题目，这种"向量检索 + 标量过滤"的混合查询正是 Milvus 原生擅长的。

从生态角度看，Eino 的 `eino-ext` 提供了 Milvus 的 Retriever 和 Indexer 组件（`github.com/cloudwego/eino-ext/components/retriever/milvus`），可以直接在 Eino 的 RAG 流程中使用，不需要自己封装。这省了不少工作量。

从部署角度看，Milvus 提供 Docker 镜像，一条命令就能启动。对于学习项目来说，使用 Milvus Standalone 模式（单机版）就足够了，资源占用也可以接受。

![图片展示了向量数据库Milvus、Redis缓存和MySQL持久化三者协作的存储层选型架构。Milvus负责RAG向量检索，存面试题/文档的Embedding向量，通过Top-K相似度检索+标量过滤查找；Redis缓存用于会话缓存&短期记忆，存当前面试的对话上下文，特点为快速读写/会话结束自动过期；MySQL持久化负责长期记忆&用户数据，存用户画像/面试历史/薄弱点，特点为国内主流/生态成熟/生产级可靠。三者协作实现向量检索+实时缓存+持久存储。](/images/GbDCbaBomovzLJx14QlcOv2MnEc.webp)

至于 Chroma 和 Weaviate，它们也是不错的向量数据库，但在 Go/Eino 生态中的集成度不如 Milvus。Chroma 的官方 SDK 主要面向 Python，Go 客户端是社区维护的，成熟度差一些。Weaviate 功能全面但比较重量级，对于学习项目来说有点杀鸡用牛刀。

### **5.2 会话缓存：Redis**

面试过程中，面试官 Agent 需要快速访问当前会话的上下文——之前问了什么、用户答了什么、当前的面试进度、每道题的实时评判结果。这些数据有两个特点：读写频率高（每轮对话都要读写），生命周期短（面试结束就可以清理）。

Redis 天然适合这类场景。它的内存读写速度远超磁盘型数据库，简单的 key-value 模型用起来也没有什么心智负担。实际实现里，Redis 主要用 key-value（JSON 序列化）存用户画像缓存和会话数据，并用 TTL 机制实现会话过期自动清理。需要说明的是，面试当前轮次的**对话历史是纯内存的滑动窗口**（最近 20 条），并不落到 Redis——会话结束即释放，需要长期保留的信息（薄弱点等）才走 Redis/MySQL。

有人可能会问：直接放内存里不行吗，非要用 Redis？如果系统只需要支持单个进程、单次面试，放内存确实够了。但引入 Redis 有两个好处：一是如果将来要支持多用户并发，各用户的会话数据天然隔离在不同的 key 下；二是如果进程意外重启，Redis 中的数据还在，面试可以恢复（内存里的就丢了）。这些都是花很小的代价换来的可扩展性。

### **5.3 持久化存储：MySQL**

长期记忆需要跨会话持久保存——用户的能力画像、面试历史、薄弱点记录，这些数据要一直保留，下次用户再来做面试的时候还能用上。

持久化存储选 MySQL，理由很直接。第一，**国内开发者最熟悉**。MySQL 是国内后端开发的标配数据库，几乎每个做过后端的同学都用过。把它写到简历和面试中，面试官一看就懂，不需要额外解释"这是什么数据库"。第二，**生态成熟可靠**。Go 语言对 MySQL 的支持非常完善，`go-sql-driver/mysql` 是最成熟的驱动之一，配合 `database/sql` 标准库或 GORM 等 ORM 框架，开发体验很好。第三，**生产级能力**。MySQL 天然支持并发读写、事务、索引优化，如果将来想把这个项目部署成多用户的在线服务，存储层不需要做任何切换。

MySQL 的性能对于 InterviewAgent 的使用场景完全够用。长期记忆的读写频率很低（每次面试结束写一次，每次面试开始读一次），数据量也不大（一个用户的面试历史最多也就几百条记录），MySQL 处理这种工作负载绰绰有余。

部署方面，MySQL 和 Milvus、Redis 一样通过 Docker Compose 统一编排，一条 `docker-compose up` 命令就能拉起来，不需要手动安装。

## **6. MCP 与外部工具**

MCP（Model Context Protocol）是 Anthropic 提出的一套开放协议，让 AI 应用能够以标准化的方式调用外部工具和数据源。你可以把 MCP 理解成"AI 版的 USB 接口"——只要工具实现了 MCP 协议，Agent 就能即插即用地调用它。

InterviewAgent 通过 MCP 集成两类外部工具。

**GitHub MCP** 用于在复习规划阶段推荐相关的开源项目。比如用户在 Redis 相关的面试题上表现不好，复习规划 Agent 可以通过 GitHub MCP 搜索"Redis 源码解析""Redis 实战"相关的高星开源仓库，推荐给用户学习。

**网页抓取 MCP** 用于获取最新的技术博客文章作为学习资料。面试题的知识是会更新的——比如某个框架发布了新版本，面试官可能会考新特性——通过网页抓取 MCP，系统可以获取最新的技术内容来丰富推荐。

![](/images/KgvVbBvDuoqqsKx0sTgc3HLKncg.webp)

为什么用 MCP 而不是直接在代码里写 HTTP 调用？因为 MCP 提供了一套标准化的工具描述和调用规范。Agent 不需要知道具体怎么调用 GitHub API、怎么解析返回结果，它只需要知道"有一个工具能搜索 GitHub 项目"就行了，具体的调用细节由 MCP Server 来处理。这种解耦让 Agent 的代码更干净，也让工具的替换和扩展更容易。

## **7. 容器化部署**

InterviewAgent 的基础设施（Milvus、Redis、MySQL）通过 Docker Compose 统一管理。这是一个重要的工程决策——让学员 clone 项目后，不需要手动安装这些服务，一条 `docker compose up` 就能把所有依赖启动起来。

为什么不让学员手动安装？因为环境问题是技术教程中最消磨积极性的环节。我见过太多学员在"安装 Milvus"这一步就折腾了半天——版本不对、端口冲突、依赖缺失——还没写第一行代码就想放弃了。Docker 把这些环境问题全部封装起来，不管你是 macOS、Linux 还是 Windows（通过 WSL），体验都是一致的。

Docker Compose 的编排文件也不复杂。Milvus Standalone 需要 etcd（元数据存储）和 MinIO（对象存储）两个依赖服务，加上 Milvus 本身，再加上 Redis 和 MySQL，总共五个容器。项目的 Go 应用本身不需要容器化，直接在本机运行就行——毕竟这是一个学习项目，开发调试的便利性比部署的标准化更重要。

当然，我们也会提供一个 Dockerfile，让有需要的学员可以把 Go 应用也容器化。但这不是必需的步骤。

## **8. 三层架构设计**

技术选型搞定了，接下来要解决"怎么组织"的问题。InterviewAgent 采用经典的**三层架构**：用户交互层 → Agent 编排层 → 基础能力层。

![](/images/YXr4bFSC8o170Yxr6rucb78Qn3g.webp)

### **8.1 用户交互层**

交互层是用户和系统的接触点。InterviewAgent 同时支持两种交互层：一种是 **CLI 程序**（命令行里输入 JD、提供简历、和面试官对话），另一种是 **WebSocket/Web 前端**（通过 `/ws` 长连接，配合一个独立的前端页面，是目前主要的使用方式）。两种交互层共用同一套编排逻辑——靠的是编排器只通过一组回调（`InterviewCallbacks`）和外界打交道，CLI 把回调实现成"打印到终端"，Web 把回调实现成"WebSocket 推送给前端"。

交互层的职责很明确：**接收用户输入、展示系统输出**。它不包含任何业务逻辑，不知道什么是 JD 分析、什么是出题策略。它做的事情只有三件：把用户输入的文本传递给 Agent 编排层，把 Agent 编排层返回的结果渲染成用户友好的格式，以及处理用户的控制指令（比如中途终止面试）。

这种"瘦交互层"的设计让系统的核心逻辑完全不依赖于展示方式——正因如此，从 CLI 扩展出 WebSocket/Web 前端时，Agent 编排层和基础能力层一行没动，只新增了交互层的回调实现。

### **8.2 Agent 编排层**

编排层是整个系统的大脑，负责协调七个 Agent 的执行流程。其中聊天 Agent 独立运行处理日常对话，六个面试 Agent 通过 Eino 的 Graph DAG 编排——定义为 Graph 中的节点，用边来定义它们之间的数据流和执行顺序。

编排层的核心是一个 Eino Graph 实例。它定义了这样的执行流程：用户输入 JD 和简历后，先执行 JD 分析节点和简历解析节点（可以并行），然后执行简历匹配节点，接着执行出题规划节点，然后进入面试官节点（这里会有多轮循环），面试结束后执行评估节点，最后执行复习规划节点。节点之间通过结构化数据传递信息，编排层负责确保数据按正确的格式在节点之间流转。

编排层还要处理一些"交叉关切"的逻辑——比如错误处理（准备阶段某个 Agent 调用 LLM 失败就上抛终止，面试阶段画像/薄弱点等增强步骤失败则记日志跳过、不中断面试）、用户中途退出的边界处理、日志记录（记录每个阶段的输入输出，方便调试）。这些逻辑不属于任何一个 Agent，而是属于编排层的职责。

### **8.3 基础能力层**

基础能力层提供 Agent 运行所需的底层能力，包括大模型调用、RAG 检索、记忆系统、MCP 工具调用等。

这一层的设计原则是**Agent 无感知**。也就是说，Agent 不需要知道它用的是通义千问还是 GPT-4（模型通过配置切换），不需要知道向量数据库是 Milvus 还是 Chroma（通过统一的 Retriever 接口访问），不需要知道记忆存在 Redis 还是内存里（通过统一的 Store 接口访问）。这种抽象让 Agent 的业务逻辑和基础设施解耦，方便后续替换底层组件。

### **8.4 三层之间的数据流**

为了让架构不只是一个抽象概念，我们来看一下一次完整面试中数据在三层之间是怎么流动的。

![](/images/AoKfbK1LmoT12kx3OvKcUmKhnQb.webp)

用户在交互层输入 JD 文本，交互层把文本传递给编排层。编排层启动 Graph 的第一个节点（JD 分析 Agent），JD 分析 Agent 需要调用大模型来理解 JD 文本，于是向基础能力层发起 LLM 调用。基础能力层通过 DashScope API 调用通义千问，拿到结构化的 JD 分析结果，返回给 Agent。Agent 把结果传递回编排层，编排层根据 Graph 定义，把这个结果作为输入传递给下一个节点。

面试对话阶段稍微复杂一些。面试官 Agent 每收到用户的一条回答，需要做几件事：把回答存入 Redis（短期记忆）、从 Milvus 检索相关的面试题（RAG）、调用 LLM 生成追问——这三件事分别涉及基础能力层的三个组件。但对于面试官 Agent 来说，它只需要调用"保存对话""检索题目""生成回复"三个接口，不需要关心底层是 Redis、Milvus 还是什么别的东西。

这种分层的好处在面试结束后体现得更明显。评估 Agent 需要读取完整的对话记录（从 Redis），结合面试题的标准答案（从 Milvus），调用 LLM 做多维度评估。复习规划 Agent 需要读取用户的历史面试记录（从 MySQL），调用 MCP 搜索学习资源，调用 LLM 生成复习计划。这些复杂的数据流在三层架构的组织下，每一层只关心自己的职责，互不干扰。

## **9. 项目目录结构**

最后，把前面的架构设计落实到具体的代码组织上。一个清晰的目录结构能让你在写代码的时候不纠结"这个文件该放哪"，也能让别人看你的代码时快速定位到想看的部分。

```Plain Text
interview-agent/
├── cmd/
│   └── main.go                    # 程序入口
├── internal/
│   ├── agent/                     # 各 Agent 实现
│   │   ├── jd_analyzer.go         # JD 分析 Agent
│   │   ├── resume_matcher.go      # 简历匹配 Agent
│   │   ├── question_planner.go    # 出题规划 Agent（含 AdjustDifficulty）
│   │   ├── interviewer.go         # 面试官 Agent
│   │   ├── evaluator.go           # 评估 Agent
│   │   ├── review_planner.go      # 复习规划 Agent（ReAct + MCP）
│   │   ├── chat_agent.go          # 聊天 Agent
│   │   └── router.go              # 意图路由器（IntentRouter）
│   ├── skill/                     # Skill 技能系统
│   │   ├── skill.go               # Skill 接口与状态定义
│   │   ├── registry.go            # SkillRegistry 注册中心
│   │   ├── quick_quiz.go          # 快速测验 Skill
│   │   ├── concept_tutor.go       # 知识讲解 Skill
│   │   ├── project_highlight.go   # 项目亮点提炼 Skill
│   │   └── tech_compare.go        # 技术对比 Skill
│   ├── rag/                       # RAG 相关
│   │   ├── embedding.go           # Embedding 封装
│   │   ├── retriever_vector.go    # Milvus 向量检索
│   │   ├── retriever_bm25.go      # BM25 检索 + BM25Manager
│   │   ├── fusion.go              # RRF 融合（MultiRetriever）
│   │   ├── rerank.go              # Rerank 重排序
│   │   ├── evaluation_metrics.go  # RAG 离线评估指标
│   │   ├── evaluation_types.go    # 评估数据结构
│   │   └── eval_report.go         # 评估报告渲染
│   ├── memory/                    # 记忆系统
│   │   ├── short_term.go          # 短期记忆（内存滑动窗口）
│   │   ├── long_term.go           # 长期记忆（用户画像 + 薄弱点）
│   │   ├── store.go               # Store 接口 + Redis/内存实现
│   │   ├── mysql_store.go         # MySQL 持久化
│   │   └── combined_store.go      # Redis + MySQL 组合存储
│   ├── mcp/                       # MCP 工具
│   │   ├── github_tool.go         # GitHub 搜索器（MCP）
│   │   └── web_scraper.go         # 网页抓取（MCP）
│   ├── graph/                     # Graph 编排
│   │   ├── orchestrator.go        # Eino compose.Graph 编排
│   │   ├── question_pool.go       # 分档候选题池
│   │   └── stage_scheduler.go     # 阶段化自适应取题
│   ├── loader/                    # 文档加载与题库解析
│   │   ├── document.go            # 文件加载入口（PDF/DOCX/TXT）
│   │   ├── pdf.go / docx.go       # 格式解析
│   │   └── question_parser.go     # LLM 题库解析
│   ├── auth/                      # 用户认证
│   │   ├── auth.go                # Service（注册/登录/JWT）
│   │   └── handler.go             # 认证 HTTP 接口
│   ├── handler/                   # HTTP/WebSocket 交互层
│   │   ├── server.go              # 路由 + WebSocket 鉴权
│   │   └── ws_handler.go          # WSSession 会话管理
│   ├── model/                     # 数据模型
│   │   └── types.go               # 数据结构定义
│   └── config/                    # 配置管理
│       └── config.go              # 配置加载与管理
├── data/
│   ├── questions/                 # 面试题库数据
│   └── docs/                      # 技术文档数据
├── docker-compose.yml             # 基础设施编排
├── Dockerfile                     # 项目容器化（可选）
├── Makefile                       # 常用命令
├── go.mod
├── go.sum
├── .env.example                   # 环境变量模板
└── README.md
```

这个目录结构遵循了 Go 社区的几个惯例。

`cmd/` 放程序入口，`main.go` 只做初始化和启动，不放业务逻辑。这是 Go 项目的标准实践，如果将来有多个入口（比如一个 CLI 版本和一个 Web 版本），在 `cmd/` 下加子目录就行。

`internal/` 放所有内部代码，Go 的 `internal` 包访问规则保证这些代码不会被外部包误引用。内部按照功能模块拆分：`agent/` 放各 Agent 的实现（聊天 Agent + 意图路由 + 六个面试流程 Agent），`skill/` 放 Skill 技能系统，`rag/` 放 RAG 检索和评估代码，`memory/` 放记忆系统，`mcp/` 放 MCP 工具，`graph/` 放 Graph 编排与分档取题逻辑，`loader/` 放文档加载和题库解析，`auth/` 放用户认证，`handler/` 放 HTTP/WebSocket 交互层，`model/` 放共享的数据结构定义，`config/` 放配置管理。

`data/` 放运行时需要的数据文件——面试题库和技术文档。这些数据在项目初始化的时候会被 Embedding 并写入 Milvus，后续通过 RAG 检索使用。

![](/images/MpKTbZE9xoPyjFxKaIwcV5O6nSe.webp)

根目录的几个文件各有用途：`docker-compose.yml` 一键启动 Milvus、Redis 和 MySQL，`.env.example` 是环境变量模板（学员复制一份改成 `.env`，填入自己的 API Key），`Makefile` 封装常用命令（`make run`、`make test`、`make docker-up` 等）。

### **9.1 关于目录结构的几个设计决策**

为什么 Agent 的实现放在 `internal/agent/` 而不是每个 Agent 一个包？因为七个 Agent 之间会共享一些公共的类型定义和工具函数（比如统一的 Agent 配置结构、统一的日志打印方式），放在同一个包里可以直接访问这些共享的东西，不需要再抽一个公共包。当然，如果某个 Agent 的代码量特别大（比如面试官 Agent 涉及追问策略、多轮对话管理等复杂逻辑），可以在 `agent/` 下再建子包来组织。

为什么 Graph 编排单独一个包而不是放在 `agent/` 里？因为 Graph 编排是"管理 Agent 的逻辑"，而不是"Agent 本身的逻辑"。把编排和 Agent 实现分开，修改 Agent 的编排流程时不会动到 Agent 的代码，反之亦然。

为什么数据模型单独一个包？因为 `model/types.go` 里定义的数据结构（比如 JD 分析结果、匹配报告、出题计划等）是多个包共享的——Agent 要用、Graph 要用、记忆系统也要用。如果把这些类型定义分散在各个包里，很容易出现循环依赖。放在一个独立的 `model` 包里，所有包都可以引用它，不会有依赖问题。

为什么 Skill 单独一个包而不是放在 `agent/` 里？因为 Skill 和 Agent 是不同层级的能力。Agent 是编排器调度的固定角色（通过 DAG 按依赖顺序执行），Skill 是 ChatAgent 动态切入的能力模块（用户意图触发，有自己的交互状态和生命周期）。把它们混在一个包里概念不清晰，代码也容易耦合。独立的 `skill/` 包让 Skill 的注册、匹配、状态管理都自成体系，新增一个 Skill 只需要在 `skill/` 下新建文件并注册，不需要改动 Agent 层的任何代码。

## **10. 小结**

技术选型从来不是选"最好的"技术，而是选"最合适的"组合。Go + Eino 的组合给了我们在 Go 生态中做多 Agent 应用的完整能力；通义千问通过 OpenAI 兼容接口实现了模型的即插即用；Milvus、Redis、MySQL 三件套分别承担向量检索、实时缓存和持久存储三类不同的数据需求，各得其所；MCP 协议让 Agent 调用外部工具变得标准化；Docker Compose 把环境搭建的成本降到一条命令。三层架构把交互、编排、基础能力干净地分离开来，让每一层可以独立演进。这些选择背后的思考过程——怎么权衡、为什么取舍——其实比选择本身更值得记住，因为在你做自己的项目时，面对的选项会不同，但思考框架是通用的。
