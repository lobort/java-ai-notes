---
title: "15. 对外 API 与认证实现"
description: "前面把 Agent、RAG、编排都写出来了，但它们还在后端内部，前端连不上。这一篇动手把对外的 HTTP 层补齐：写 JWT 认证（登录签发、请求校验）、写依赖注入把鉴权和租户隔离收口、写 SSE 流式对话接口让前端拿到打字机效果。 跟…"
pubDate: 2026-12-22
category: "AI 应用开发"
tags: [网络, Agent]
draft: true
---
# 15. 对外 API 与认证实现

前面把 Agent、RAG、编排都写出来了，但它们还在后端内部，前端连不上。这一篇动手把对外的 HTTP 层补齐：写 JWT 认证（登录签发、请求校验）、写依赖注入把鉴权和租户隔离收口、写 SSE 流式对话接口让前端拿到打字机效果。

跟着这一篇做完，你会得到一套对外接口：用户能登录拿 token，带 token 调对话接口，回答以 SSE 流式推回前端。

## 1. 流程梳理

对外 API 层要解决两件事。一是认证与鉴权：用户登录后拿一个 JWT，后续每个请求带着它，服务端校验并据此做租户隔离和角色权限。二是对话流式：对话接口跑完多 Agent 编排后，把回答用 SSE 一段段推给前端，做打字机效果。

登录到鉴权全链路示意图：

![这张图片是登录到鉴权全链路示意图，清晰展示了对外API认证与权限校验的完整流程，依次分为三个核心环节。第一个环节为登录（获取JWT），用户提交用户名和密码后，经auth.login校验密码，通过create_access_token生成JWT Payload（内附用户id、角色、租户信息等），最终返回token给前端。第二个环节是后续请求（携带JWT），前端请求需携带token，经decode校验并获取用户信息后，调用get_current_user接口，关联用户表与角色表数据，构造成包含用户ID、角色等信息的CurrentUser。第三个环节是权限校验（基于CurrentUser），通过require_internal和assert_tenant_access两个校验逻辑，前者控制内部角色权限，后者校验租户数据归属，校验通过或失败将对应不同的请求处理结果。](https://cdn.example.com/blog/OPAsbWy2BodiYlx69GLcjEPwnce.png)

代码涉及几块：`security.py`（JWT/密码哈希）、`deps.py`（依赖注入）、`api/auth.py`（登录接口）、`api/chat.py`（SSE 对话）。其余接口（会话、工单、工作台、链路、评估）都是类似的 CRUD，挂在各自路由前缀下，本篇以认证和对话为主。按"先写安全工具、再写依赖注入、然后登录、最后对话"的顺序，这一篇分四步：

| 步骤 | 创建/编辑的文件 | 做什么 |
|-|-|-|
| 第一步 | `backend/app/security.py` | 密码哈希 + JWT 签发/校验 |
| 第二步 | `backend/app/deps.py` | 依赖注入：当前用户 / 角色校验 / 租户隔离 |
| 第三步 | `backend/app/api/auth.py` | 登录接口：验密码签 JWT |
| 第四步 | `backend/app/api/chat.py` | SSE 流式对话接口（落库 → 编排 → 打字机） |

## 2. 第一步：JWT 与密码哈希

创建 `backend/app/security.py`，写认证的底层工具。密码用 bcrypt 哈希，绝不存明文：

```Python
import bcrypt

def _to_bytes(password: str) -> bytes:
    # bcrypt 上限 72 字节，超出截断
    return password.encode("utf-8")[:72]

def hash_password(password: str) -> str:
    return bcrypt.hashpw(_to_bytes(password), bcrypt.gensalt()).decode("utf-8")

def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(_to_bytes(plain), hashed.encode("utf-8"))
    except (ValueError, TypeError):
        return False
```

`hash_password` 用 `bcrypt.gensalt()` 加盐哈希、入库存哈希值，`verify_password` 校验。一个易踩的坑：bcrypt 对密码长度有 72 字节上限，超出会报错，所以 `_to_bytes` 先截断到 72 字节。`verify_password` 还 try 住异常，哈希值格式不对时返回 False 而不是抛错。

JWT 用来做无状态鉴权——签发时把用户身份编进 token，后续请求解码就拿到身份，不用每次查 session：

```Python
from jose import JWTError, jwt

def create_access_token(*, user_id: str, tenant_id: str, role: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.jwt_expire_minutes)
    payload = {"sub": user_id, "tenant_id": tenant_id, "role": role, "exp": expire}
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)

def decode_access_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except JWTError:
        return None
```

`create_access_token` 把 user_id（放在标准的 `sub` 字段）、tenant_id、role、过期时间 `exp` 编进 payload，用密钥签名。关键是 tenant_id 和 role 直接进 token——后续请求解码就拿到"谁、哪个租户、什么角色"，租户隔离和角色鉴权都靠它，不用再查库拿这些。`decode_access_token` 解码失败（过期、篡改）返回 None。

安全工具有了，下一步用它写依赖注入。

## 3. 第二步：依赖注入

创建 `backend/app/deps.py`，把"从请求拿到当前用户"这件事写成 FastAPI 依赖，接口只要声明依赖就自动鉴权。先看 `CurrentUser` 和取用户的依赖：

```Python
from fastapi.security import HTTPBearer
bearer = HTTPBearer(auto_error=False)

CUSTOMER_ROLES = {"customer_dev", "customer_admin"}
INTERNAL_ROLES = {"support", "admin"}

@dataclass
class CurrentUser:
    user_id: str
    username: str
    display_name: str
    role: str
    tenant_id: str

    @property
    def is_internal(self) -> bool:
        return self.role in INTERNAL_ROLES

async def get_current_user(
    cred: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: AsyncSession = Depends(get_db),
) -> CurrentUser:
    if cred is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "未提供凭证")
    payload = decode_access_token(cred.credentials)
    if not payload:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "凭证无效或已过期")
    user = (await db.execute(select(User).where(User.id == payload.get("sub")))).scalar_one_or_none()
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "用户不存在")
    return CurrentUser(user_id=user.id, username=user.username, display_name=user.display_name,
                       role=user.role, tenant_id=user.tenant_id)
```

`get_current_user` 从 Authorization 头取 Bearer token，解码拿到 payload，再查库确认用户存在，构造 `CurrentUser`。任何接口只要参数里写 `user: CurrentUser = Depends(get_current_user)`，FastAPI 就自动跑这套鉴权，没 token 或 token 无效直接 401。`is_internal` 用角色判断是不是内部人员。

在它之上还有两个更细的权限依赖：

```Python
def require_internal(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    """要求内部角色（工作台等）。"""
    if not user.is_internal:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "需要技术支持或管理员权限")
    return user

def assert_tenant_access(user: CurrentUser, target_tenant_id: str) -> None:
    """租户隔离：客户侧角色只能访问本租户数据；内部角色可跨租户。"""
    if user.is_internal:
        return
    if user.tenant_id != target_tenant_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "无权访问其它租户数据")
```

`require_internal` 是工作台、链路查询这类内部接口用的依赖——非内部角色直接 403。`assert_tenant_access` 做租户隔离：客户侧只能访问自己租户的数据，内部角色可跨租户。鉴权逻辑收口在 deps 里，各接口只声明用哪个依赖，不用重复写鉴权代码。

依赖注入的三档权限示意图：

![这张图展示了依赖注入的三档由宽到严的权限示意图，分别对应L1、L2、L三级权限。其中L1为最宽松的权限，通过get_current_user依赖实现，是基础鉴权；L2为更严格的权限，对应require_internal依赖，仅内部角色可访问，非内部角色访问会返回403错误；L3为最严格的权限，对应assert_tenant_access依赖，用于租户访问控制，租户外用户访问会返回403错误。图中还配套了对应接口使用示例，说明了不同权限所需依赖及访问结果，清晰呈现了三档权限的差异与应用场景。](https://cdn.example.com/blog/KeiFb7B5Fohagbx0bPhcy58znN6.png)

依赖有了，下一步写登录接口。

## 4. 第三步：登录接口

创建 `backend/app/api/auth.py`，写登录。验密码、签 token、返回用户信息：

```Python
router = APIRouter(prefix="/api/auth", tags=["auth"])

@router.post("/login", response_model=TokenResponse)
async def login(body: LoginRequest, db: AsyncSession = Depends(get_db)) -> TokenResponse:
    user = (await db.execute(select(User).where(User.username == body.username))).scalar_one_or_none()
    # 用户不存在与密码错误统一返回同一提示，避免泄露账号是否存在
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "用户名或密码错误")

    tenant = (await db.execute(select(Tenant).where(Tenant.id == user.tenant_id))).scalar_one_or_none()
    # JWT 内嵌 tenant_id/role，后续请求据此做租户隔离与鉴权
    token = create_access_token(user_id=user.id, tenant_id=user.tenant_id, role=user.role)
    return TokenResponse(access_token=token, user=UserInfo(
        user_id=user.id, username=user.username, display_name=user.display_name,
        role=user.role, tenant_id=user.tenant_id, tenant_name=tenant.name if tenant else None))
```

按用户名查用户，`verify_password` 校验密码。有个安全细节：用户不存在和密码错误返回的是同一句"用户名或密码错误"——避免通过不同提示泄露"这个账号是否存在"（账号枚举攻击）。校验过了就 `create_access_token` 签 JWT 返回。请求体 `LoginRequest`、响应 `TokenResponse` 都是 Pydantic schema，FastAPI 自动校验和序列化。同文件还有个 `/me` 接口（用 get_current_user 依赖返回当前用户信息），不展开。

登录有了，下一步写最核心的对话接口。

## 5. 第四步：SSE 流式对话

创建 `backend/app/api/chat.py`，写对话接口。它落库消息、跑编排、再用 SSE 把回答流式推回。先看主流程：

```Python
@router.post("/chat")
async def chat(body: ChatRequest, user: CurrentUser = Depends(get_current_user),
               db: AsyncSession = Depends(get_db)):
    conv = await _get_or_create_conversation(db, body.conversation_id, user)
    # ...（人工模式分支略）

    # 落库用户消息
    user_msg = Message(id=_gen("msg"), conversation_id=conv.id, role="user", content=body.message)
    db.add(user_msg)
    await db.commit()

    # 运行编排
    result = await supervisor.run(
        query=body.message, tenant_id=conv.tenant_id, user_id=user.user_id,
        conversation_id=conv.id, is_internal=user.is_internal)

    # 落库助手消息（含诊断元信息）
    assistant_msg = Message(id=_gen("msg"), conversation_id=conv.id, role="assistant",
        content=result["answer"], meta={"intent": result.get("intent"),
            "citations": result.get("citations", []), "card": result.get("card"),
            "trace_id": result.get("trace_id"), "ticket_id": result.get("ticket_id"),
            "need_human": result.get("need_human"), "from_cache": result.get("from_cache", False)})
    db.add(assistant_msg)
    conv.latest_intent = result.get("intent")
    if result.get("need_human"):
        conv.transferred_to_human = True
    await db.commit()
```

流程是：拿到或创建会话（`_get_or_create_conversation` 里复用会话前会校验租户归属，防越权访问他人会话）→ 落库用户消息 → 调 `supervisor.run` 跑编排 → 把回答和诊断元信息落库成助手消息。助手消息的 `meta` 字段（JSON）存了卡片、引用、trace_id 等结构化信息，前端渲染时能展开诊断卡片、跳转链路。如果编排返回 need_human，把会话标记成转人工。

然后用 SSE 流式推送。这里用三类事件分离元信息、流式 token、完整结构化数据：

```Python
    async def event_stream():
        # 先发会话/消息元信息
        yield {"event": "meta", "data": json.dumps(
            {"conversation_id": conv.id, "message_id": assistant_msg.id,
             "intent": result.get("intent"), "trace_id": result.get("trace_id")}, ensure_ascii=False)}
        # 流式发送答案（按字符块模拟打字机）
        answer = result["answer"]
        chunk = 18
        for i in range(0, len(answer), chunk):
            yield {"event": "token", "data": answer[i:i + chunk]}
            await asyncio.sleep(0.02)
        # 末尾发完整结构化信息
        yield {"event": "done", "data": json.dumps(
            {"answer": answer, "card": result.get("card"), "citations": result.get("citations", []),
             "ticket_id": result.get("ticket_id"), "need_human": result.get("need_human", False),
             "trace_id": result.get("trace_id"), ...}, ensure_ascii=False)}

    return EventSourceResponse(event_stream())
```

`event_stream` 是个异步生成器，yield 三类事件：`meta` 先发会话和消息 ID、意图、trace_id（前端建立上下文）；`token` 把答案按 18 字符一块逐段发、每块 sleep 0.02 秒模拟打字机；`done` 末尾发完整的结构化数据（卡片、引用、工单号等，前端用它渲染最终的诊断卡片）。用 `sse_starlette` 的 `EventSourceResponse` 把生成器包成 SSE 响应。

为什么分三类事件而不是一股脑发？因为前端需求不同——meta 要最先到（好建会话上下文），token 要逐段到（打字机），done 要带完整结构化数据（渲染卡片）。三类分开，前端各取所需。至此对外 API 和认证就齐了。



> 【建议配图3 —— SSE 对话的三类事件】
> 
> 图片描述：一张时间轴从左到右的 SSE 推送图，白底。左侧后端 chat 接口（先画一个落库+supervisor.run 的小流程），向右沿时间轴推出三类事件给前端（手机/浏览器图标）：① event:meta（最先，蓝色，标"conversation_id/message_id/intent/trace_id → 前端建会话上下文"）；② 一连串 event:token（中间，绿色，每个 18 字符块，标"逐段推 · sleep 0.02s 打字机效果"），前端气泡里文字逐字浮现；③ event:done（最后，紫色，标"完整结构化：card/citations/ticket_id → 渲染诊断卡片"）。底部小字"三类事件按前端消费时机切分"。颜色语义：蓝=元信息、绿=流式 token、紫=完整结构化。图片右下角放置引流信息：公众号：IT杨秀才 ｜ https://golangstar.cn（小字、浅灰、不抢主体）。
> 
> 整体目的：让读者看懂 SSE 为什么拆成 meta/token/done 三类事件、各在什么时机推给前端。



## 6. 运行验证

起后端后，用 curl 走一遍登录到对话。先登录拿 token：

```Bash
$ curl -s -X POST http://localhost:8000/api/auth/login \
    -H "Content-Type: application/json" \
    -d '{"username":"dev_acme","password":"password123"}'
{"access_token":"eyJhbG...","user":{"username":"dev_acme","role":"customer_dev","tenant_id":"t_acme",...}}

# 带 token 调对话接口（SSE 流式）
$ curl -N -X POST http://localhost:8000/api/chat \
    -H "Authorization: Bearer eyJhbG..." -H "Content-Type: application/json" \
    -d '{"message":"签名算法怎么生成"}'
event: meta
data: {"conversation_id":"conv_xxx","intent":"doc_qa","trace_id":"trace_xxx"}
event: token
data: 结论：签名算法基于
event: token
data:  HMAC-SHA256 ...
event: done
data: {"answer":"...","card":{...},"citations":[...]}
```

登录返回了带 access_token 的响应，对话接口用 `-N`（不缓冲）能看到 SSE 三类事件依次到达——meta、多个 token、最后 done。说明 JWT 签发、鉴权、SSE 流式都通了。不带 token 调对话接口会返回 401。

## 7. 小结

认证这块的设计核心是 JWT 内嵌 tenant_id 和 role。把这两个身份信息编进 token，后续请求解码即可拿到，租户隔离和角色鉴权不用每次查库——这是无状态鉴权的关键。配合依赖注入把鉴权收口到 deps（get_current_user 取身份、require_internal 限内部、assert_tenant_access 限租户三档），各接口只声明用哪档依赖，不重复写鉴权。一个安全细节是登录时"用户不存在"和"密码错误"返回同一提示，堵住账号枚举。

SSE 对话接口的实现里，三类事件（meta/token/done）的拆分是按前端的消费时机设计的——元信息要最先到、token 要逐段到做打字机、完整结构化数据要最后到渲染卡片。流式接口的关键不在"流"本身，而在想清楚前端在不同阶段需要什么、什么时候需要，再把数据按这个时序切成事件推过去。