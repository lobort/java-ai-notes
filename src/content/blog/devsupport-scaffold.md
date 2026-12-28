---
title: "1. 项目脚手架与基础设施"
description: "环境装好不等于项目搭起来了。这一篇我们动手搭出 DevSupport AI 的基础骨架：用 Docker Compose 一键拉起 MySQL、Redis、Milvus 三件套，写好集中配置、数据库连接、FastAPI 入口，再用两个脚…"
pubDate: 2026-12-22
category: "AI 应用开发"
tags: [RAG, MySQL, Redis]
draft: true
---
# 1. 项目脚手架与基础设施

环境装好不等于项目搭起来了。这一篇我们动手搭出 DevSupport AI 的基础骨架：用 Docker Compose 一键拉起 MySQL、Redis、Milvus 三件套，写好集中配置、数据库连接、FastAPI 入口，再用两个脚本把表建好、把种子数据灌进去，最后跑通一个最简端到端请求。后续所有功能（多 Agent 编排、RAG、工具诊断……）都是在这个骨架上添砖加瓦。

跟着这一篇做完，你会得到一个能登录、能连库、能健康检查的后端，也会清楚这个项目"从一条 docker compose 到一个 API Key 就能跑起来"的工程化骨架是怎么搭的。

## 1. 流程梳理

先把要做的事理清楚。一个请求从前端进来，要经过 FastAPI 入口的鉴权和路由，进到业务逻辑里查 MySQL（业务数据）、读 Redis（会话/缓存）、查 Milvus（知识向量）。所以骨架要立起来，得先有这三个存储、有连接它们的配置和代码、有对外的 HTTP 入口，最后还得让库里有表、有数据。

![图片展示了项目脚手架六步与文件流程。步骤1为起MySQL/Redis/Milvus，使用docker compose；步骤2是配置，包含config.py和.env文件；步骤3为数据库连接，异步+同步双引擎，对应db.py；步骤4是FastAPI入口，有main.py、CORS/健康检查/路由；步骤5是建表，有init_db.py、MySQL表+Milvus collection；步骤6是种子数据，包括账号/日志/账单，对应seed_data.py。底部还列出执行顺序：docker compose up → 配置 → 数据库连接 → FastAPI入口 → 建表 → 种子数据 → uvicorn。](https://cdn.example.com/blog/HFfIb5vEoobV4ZxfzOhcZQu8nnd.png)

这一篇有个特点：很多"地基"工作不用你写——FastAPI、SQLAlchemy 这些框架把异步引擎、依赖注入、路由注册都包了。我们聚焦的是必须自己动手串起来的几件事：**起基础设施、配连接、接数据库、搭入口、建表灌数据**，最后再写一个 Makefile 把这些操作收成几条顺手的命令。按"先有中间件、再配连接、然后接入口、最后建表灌数据"的顺序，这一篇分七步：

| 步骤 | 创建/编辑的文件 | 做什么 |
|-|-|-|
| 第一步 | `docker-compose.yml` | 一键起 MySQL / Redis / Milvus（含 etcd、minio） |
| 第二步 | `backend/app/config.py`、`.env` | 集中配置：连接地址、模型档位、业务阈值 |
| 第三步 | `backend/app/db.py` | 接数据库：异步 + 同步双引擎，共享一套 ORM |
| 第四步 | `backend/app/main.py` | FastAPI 入口：CORS、健康检查、注册路由 |
| 第五步 | `backend/scripts/init_db.py` | 建 MySQL 全部表 + Milvus collection |
| 第六步 | `backend/scripts/seed_data.py` | 灌种子数据、预置登录账号 |
| 第七步 | `Makefile` | 把启动/建表/灌数据/健康检查收成 `make` 命令 |

## 2. 第一步：起基础设施

先创建 `docker-compose.yml`，把要用的存储一次性起齐。DevSupport AI 用 MySQL、Redis、Milvus 三种存储，加上 Milvus 自身依赖的 etcd 和 minio，一共五个容器。手动起这么多很麻烦，统一交给 Docker Compose。先看 MySQL 和 Redis：

```YAML
services:
  mysql:
    image: mysql:8.0
    container_name: devsupport-mysql
    environment:
      MYSQL_ROOT_PASSWORD: root123
      MYSQL_DATABASE: devsupport
      MYSQL_USER: devsupport
      MYSQL_PASSWORD: devsupport123
    ports:
      - "3307:3306"
    command:
      - --character-set-server=utf8mb4
      - --collation-server=utf8mb4_unicode_ci
    healthcheck:
      test: ["CMD", "mysqladmin", "ping", "-h", "localhost", "-uroot", "-proot123"]
      interval: 5s
      timeout: 5s
      retries: 10

  redis:
    image: redis:7.2
    ports:
      - "6380:6379"
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
```

两个细节。一是端口刻意错开：MySQL 映射到宿主机 3307（而非默认 3306）、Redis 映射到 6380（而非 6379），这样不会跟本机已有的 MySQL/Redis 冲突——开发机上常常已经跑着别的实例，这是新手最容易卡住的地方。二是每个服务都配了 healthcheck（MySQL 用 `mysqladmin ping`、Redis 用 `redis-cli ping`），有依赖的服务可以靠它判断依赖是否就绪。MySQL 还在 command 里指定了 utf8mb4，避免中文乱码。

Milvus 是重头，它不能单独跑，得带上 etcd（存元数据）和 minio（存对象），并声明依赖：

```YAML
  milvus:
    image: milvusdb/milvus:v2.4.13
    command: ["milvus", "run", "standalone"]
    environment:
      ETCD_ENDPOINTS: etcd:2379
      MINIO_ADDRESS: minio:9000
    ports:
      - "19531:19530"     # Milvus gRPC，同样错开默认 19530
    depends_on:
      - etcd
      - minio
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:9091/healthz"]
      start_period: 90s
```

这里最容易踩的坑是 Milvus 的启动时间。它的 healthcheck 特意配了 `start_period: 90s`——Milvus standalone 启动比较慢，要先等 etcd、minio 就绪再自己初始化，给它 90 秒宽限期，否则容器刚起来就被判成不健康。`depends_on` 保证 etcd、minio 先于 milvus 启动。所有数据都挂了具名 volume，容器重启数据不丢。

一条命令起全套：

```Bash
docker compose up -d
```

![图片展示了Milvus等五容器的Docker Compose一键起的拓扑结构。上方是Docker Compose，下方有mysql:8.0、redis:7.2、milvus:v2.4.13、etcd、minio等容器，其中mysql、redis、milvus有绿色心形标识，etcd、minio有绿色问号标识。mysql、redis、milvus分别有业务数据、缓存/会话、向量等说明。etcd、minio分别标注元数据、对象存储9002/9003。箭头显示依赖关系，如milvus依赖etcd、minio。底部说明Milvus依赖etcd与minio才能完整启动。](https://cdn.example.com/blog/Jfeebe28KosznaxFJkFcpKkknxc.png)

基础设施有了，但应用还不知道怎么连它们。下一步把连接信息配起来。

## 3. 第二步：写配置中心

创建 `backend/app/config.py`，把所有配置集中到一个 Settings 类里，用 pydantic-settings 从 `.env` 读：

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

    # ----- MySQL / Milvus / Redis（默认值对上第一步错开的端口）-----
    mysql_host: str = "127.0.0.1"
    mysql_port: int = 3307
    mysql_user: str = "devsupport"
    mysql_password: str = "devsupport123"
    mysql_db: str = "devsupport"
    milvus_uri: str = "http://localhost:19531"
    milvus_collection: str = "knowledge_chunk"
    redis_url: str = "redis://localhost:6380/0"

    # ----- 业务阈值 -----
    intent_confidence_threshold: float = 0.6
    semantic_cache_sim_threshold: float = 0.95
    tool_timeout_seconds: float = 3.0
```

每个字段都有默认值，会被 `.env` 里的同名变量覆盖。注意 MySQL 端口默认就是 3307、Redis 6380、Milvus 19531，正好对上第一步 Docker Compose 里错开的端口——配置和基础设施一一对应。`extra="ignore"` 表示 `.env` 里多出来的变量不报错。把模型档位、连接地址、各类阈值全收进一个类，好处是调优时改 `.env` 重启就生效，不用动代码。

为了让连接串集中生成，Settings 再加两个 property 拼 DSN：

```Python
    @property
    def mysql_dsn_async(self) -> str:
        return (f"mysql+aiomysql://{self.mysql_user}:{self.mysql_password}"
                f"@{self.mysql_host}:{self.mysql_port}/{self.mysql_db}?charset=utf8mb4")

    @property
    def mysql_dsn_sync(self) -> str:
        return (f"mysql+pymysql://{self.mysql_user}:{self.mysql_password}"
                f"@{self.mysql_host}:{self.mysql_port}/{self.mysql_db}?charset=utf8mb4")
```

这里有两个 DSN：异步的用 aiomysql 驱动，同步的用 pymysql 驱动——下一步接数据库时就知道为什么要两套了。文件末尾用 `@lru_cache` 包一个 `get_settings()` 保证全局只实例化一次，再 `settings = get_settings()` 导出给全项目用。一个必须做的事：把 `.env` 里的 `DASHSCOPE_API_KEY` 填上真实值，这是唯一一个没有合理默认、必须自己填的配置，否则后面调模型全会失败。

配置有了，下一步用它把数据库连上。

## 4. 第三步：接数据库

创建 `backend/app/db.py`。这个文件不长，但藏了一个关键设计：同时维护异步和同步两套引擎。

```Python
class Base(DeclarativeBase):
    pass

# ----- 异步（应用运行时） -----
async_engine = create_async_engine(
    settings.mysql_dsn_async,
    pool_pre_ping=False,
    pool_recycle=1800,
    echo=False,
)
AsyncSessionLocal = async_sessionmaker(
    bind=async_engine, expire_on_commit=False, class_=AsyncSession
)

async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI 依赖：提供异步数据库会话。"""
    async with AsyncSessionLocal() as session:
        yield session

# ----- 同步（脚本） -----
sync_engine = create_engine(settings.mysql_dsn_sync, pool_pre_ping=True, echo=False)
SyncSessionLocal = sessionmaker(bind=sync_engine, expire_on_commit=False)
```

为什么要两套引擎？因为运行时和脚本需求不同。FastAPI 应用全程异步——对话接口要并发调模型、查库，必须用 `create_async_engine` 加 aiomysql，配合 `get_db` 这个依赖注入给接口提供异步会话。而建表、灌数据这类脚本是一次性批处理，用同步的 `create_engine` 加 pymysql 更简单。两套引擎共享同一个 `Base`（所有 ORM 模型都继承它，模型定义在 `app/models.py`，是数据模型篇的内容），表结构只有一份。

一个真实踩过的坑：异步引擎特意把 `pool_pre_ping` 关了、同步引擎开着。因为 aiomysql 0.2 的 ping() 签名和 SQLAlchemy 的 pre_ping 不兼容，开着会报错；作为替代，异步引擎用 `pool_recycle=1800` 每 30 分钟回收旧连接，避免 MySQL 主动断连后拿到失效连接。`expire_on_commit=False` 让对象 commit 后还能访问属性。

库连上了，下一步把对外的 HTTP 入口搭起来。

## 5. 第四步：搭 FastAPI 入口

创建 `backend/app/main.py`，做四件事：建 app、配 CORS、提供健康检查、注册路由。

```Python
app = FastAPI(
    title="DevSupport AI",
    description="面向 API 开放平台的多 Agent 智能技术支持系统",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health", tags=["system"])
@app.get("/api/health", tags=["system"])
async def health() -> dict:
    return {"status": "ok", "env": settings.app_env, "version": app.version}

app.include_router(auth.router)
app.include_router(chat.router)
app.include_router(conversations.router)
app.include_router(docs.router)
app.include_router(tickets.router)
app.include_router(workbench.router)
app.include_router(traces.router)
app.include_router(eval_api.router)
```

CORS 中间件只放行 5173 端口（前端 Vite 开发服务器），前后端分离开发时必须配，否则浏览器会拦掉前端请求。健康检查同时挂 `/health` 和 `/api/health` 两个路径——前者方便直接探活，后者匹配前端统一走 `/api` 前缀的代理规则。最后用 `include_router` 把八个业务路由一一注册进来，每个模块各自定义 prefix，职责清晰。注意 `eval` 是 Python 关键字，import 时用 `eval as eval_api` 重命名了。

到这里应用入口就齐了，但库还是空的。下一步建表。

## 6. 第五步：建表

创建 `backend/scripts/init_db.py`，一个脚本同时建 MySQL 表和 Milvus collection：

```Python
from app import models  # noqa: F401  确保所有模型注册到 Base.metadata
from app.db import Base, sync_engine
from app.rag import store

def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--recreate", action="store_true", help="删表重建")
    args = parser.parse_args()

    if args.recreate:
        print("[init_db] 删除所有表 ...")
        Base.metadata.drop_all(sync_engine)
    print("[init_db] 创建 MySQL 表 ...")
    Base.metadata.create_all(sync_engine)
    tables = sorted(Base.metadata.tables.keys())
    print(f"[init_db] MySQL 表就绪（{len(tables)}）：{tables}")

    print("[init_db] 创建 Milvus collection ...")
    store.ensure_collection(recreate=args.recreate)
    print(f"[init_db] Milvus collection '{store.COLLECTION}' 就绪。")
```

这里有个新手最容易栽的坑：第一行 `from app import models` 看着没用到（所以加了 `# noqa: F401` 压掉 lint 警告），但绝对不能删。因为 `Base.metadata.create_all` 只会创建"已经被导入、注册进 metadata"的模型对应的表；不 import models，Base.metadata 是空的，建出来一张表都没有。`create_all` 本身幂等，已存在的表会跳过；`--recreate` 则先 `drop_all` 删表重建，改了表结构要重置时用它。MySQL 用 `create_all`，Milvus 调 `store.ensure_collection` 建 knowledge_chunk collection，两个存储一个脚本搞定。

表建好了还是空库，下一步灌数据。

## 7. 第六步：灌种子数据

创建 `backend/scripts/seed_data.py`，把租户、用户、密钥、日志、套餐、账单灌进去。它的几个设计原则在开头就定了：

```Python
"""种子数据：真实写入 MySQL（幂等，可重复执行）。"""
import random
from app.db import SyncSessionLocal
from app.security import hash_password

random.seed(20260615)
NOW = datetime(2026, 6, 15, 18, 0, 0)

USERS = [
    dict(id="u_acme_dev", tenant_id="t_acme", username="dev_acme", role="customer_dev", display_name="Acme 开发者"),
    dict(id="u_acme_admin", tenant_id="t_acme", username="admin_acme", role="customer_admin", display_name="Acme 管理员"),
    # ...
    dict(id="u_support1", tenant_id="t_platform", username="support1", role="support", display_name="技术支持-小王"),
    dict(id="u_admin", tenant_id="t_platform", username="admin", role="admin", display_name="系统管理员"),
]
```

两个关键设计。一是固定随机种子 `random.seed(20260615)` 加固定基准时间 `NOW = 2026-06-15 18:00`——保证每次跑生成的"随机"背景数据完全一致，黄金演示场景（比如 401 的 req_20260615_8842）每次都能复现。二是预置了多种角色账号：客户侧 dev_acme、admin_acme，内部侧 support1、admin，统一密码 password123，开箱即可登录不同角色演示。USERS 里没写 password_hash，是在写入时统一用 `hash_password` 哈希的，密码绝不存明文。

写入逻辑先清空再批量写，保证幂等：

```Python
def main() -> None:
    with SyncSessionLocal() as s:
        # （先 delete 清空各表，省略）
        s.add_all([Plan(**p) for p in PLANS]); s.flush()
        s.add_all([Tenant(**t) for t in TENANTS]); s.flush()
        s.add_all([User(password_hash=hash_password(PWD), **u) for u in USERS]); s.flush()
        # ... 应用、密钥、错误码
        logs = _gen_scripted_logs() + _gen_background_logs()
        s.add_all([ApiCallLog(**row) for row in logs])
        s.commit()
        print("[seed] 完成。统一密码: password123")
```

调用日志分两部分：`_gen_scripted_logs()` 是写死的剧本数据（401、429、账单三个黄金场景），`_gen_background_logs()` 是近 30 天随机背景流量。剧本数据保证关键场景一查就在，背景数据让库看起来有血有肉。用 `s.flush()` 分批刷是为了让有外键依赖的表（如 User 依赖 Tenant）按顺序写入不报错。

六个文件都齐了，但你也看到了——起容器、建表、灌数据、跑服务、健康检查是一长串命令，每次都敲很烦。下一步用一个 Makefile 把它们收成几条顺手的命令。

## 8. 第七步：写 Makefile 收口命令

创建项目根目录的 `Makefile`，把前面这些零散操作收成语义化的命令，记不住一长串参数也没关系：

```Makefile
.PHONY: infra-up infra-down infra-status init-db seed ingest setup run front health clean

# ---------- 基础设施（MySQL / Redis / Milvus）----------
infra-up:        ## 启动基础设施
        docker compose up -d
infra-status:    ## 查看基础设施状态
        docker compose ps

# ---------- 数据准备（在 backend 下执行）----------
init-db:         ## 建 MySQL 表 + Milvus collection
        cd backend && python -m scripts.init_db --recreate
seed:            ## 灌种子数据
        cd backend && python -m scripts.seed_data
ingest:          ## 知识库切片向量化入库
        cd backend && python -m scripts.ingest_knowledge
setup: init-db seed ingest   ## 一键准备数据（建表 + 种子 + 知识库）

# ---------- 运行 ----------
run:             ## 启动后端 :8000
        cd backend && uvicorn app.main:app --reload
front:           ## 启动前端 :5173
        cd frontend && npm run dev
health:          ## 健康检查
        curl -s http://localhost:8000/api/health
```

几个要点。`setup: init-db seed ingest` 用了 Make 的依赖语法——`make setup` 会按顺序把建表、灌种子、知识库入库三件事一次跑完，这是最常用的"准备数据"组合。每个数据准备命令都带 `cd backend &&`，因为这些脚本要在 backend 目录下作为模块运行；Make 的每条 recipe 在独立 shell 里执行，`cd` 不会污染别的命令。`##` 后面的注释是给自己看的命令说明。把这些收进 Makefile 后，新人不用记 `python -m scripts.init_db --recreate` 这种细节，敲 `make init-db` 就行。

收口完成，整个脚手架就齐了，最后跑通端到端验证。

## 9. 运行验证

有了 Makefile，把脚手架跑起来就是几条清爽的命令。先起基础设施并确认五个容器健康：

```Bash
$ make infra-up        # docker compose up -d
$ make infra-status    # docker compose ps

NAME                STATUS                   PORTS
devsupport-mysql    Up (healthy)             0.0.0.0:3307->3306/tcp
devsupport-redis    Up (healthy)             0.0.0.0:6380->6379/tcp
devsupport-milvus   Up (healthy)             0.0.0.0:19531->19530/tcp
devsupport-etcd     Up (healthy)
devsupport-minio    Up (healthy)
```

然后一条 `make setup` 把建表、灌种子、知识库入库一次跑完，预期看到各步的打印：

```Bash
$ make setup

[init_db] MySQL 表就绪（17）：['agent_trace', 'api_call_log', 'api_key', ...]
[init_db] Milvus collection 'knowledge_chunk' 就绪。
[seed] 套餐 4、租户 ...、用户 8、...
[seed] 完成。统一密码: password123
[ingest] 知识库切片入库完成 ...
```

最后启动后端、做健康检查：

```Bash
$ make run        # 另开一个终端
$ make health     # curl http://localhost:8000/api/health

{"status": "ok", "env": "dev", "version": "0.1.0"}
```

`make health` 返回 `{"status": "ok"}`，说明配置、数据库连接、FastAPI 入口这条链路全打通了；库里也有了种子数据，可以用 dev_acme / password123 登录。如果报 `DASHSCOPE_API_KEY 未配置` 或连库失败，回去检查 `.env` 和 `make infra-status` 里容器状态。

## 10. 小结

回顾这一篇的七步：第一步用 docker-compose.yml 一键起 MySQL/Redis/Milvus（端口错开避免冲突）；第二步用 config.py 把连接地址、模型档、阈值收进一个 Settings；第三步用 db.py 接数据库（异步跑应用、同步跑脚本，共享一套 ORM）；第四步用 main.py 搭 FastAPI 入口（CORS、健康检查、注册八路由）；第五步用 init_db.py 建表加 collection；第六步用 seed_data.py 灌可复现的种子数据；第七步用 Makefile 把这些操作收成 `make infra-up`、`make setup`、`make run` 几条命令。

搭脚手架看着是体力活，但每一步背后都有它的讲究——端口错开是为了不跟本机冲突，配置集中是为了调优不改代码，双引擎是因为运行时和脚本需求本就不同，那行"没用"的 import 其实是 ORM 建表的命门，固定随机种子是为了让演示永远可复现，Makefile 则是把一长串命令收成谁都记得住的几个词。一个好的脚手架，标志不是用了多少技术，而是别人能不能照着几条命令把它跑起来。地基这样打牢了，上面盖再多的 Agent 和工具，都站得稳。