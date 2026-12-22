---
title: "12. 安全脱敏实现"
description: "技术支持的回答里很容易夹带 API Key、手机号、签名串这些敏感信息，任何一处泄漏都可能酿成事故。这一篇动手实现脱敏：写一个识别加掩码的脱敏引擎，再写安全审查 Agent，最后把脱敏挂到数据流的三个位置——用户输入、工具日志、最终输出…"
pubDate: 2026-12-22
category: "AI 应用开发"
tags: [Agent]
draft: true
---
# 12. 安全脱敏实现

技术支持的回答里很容易夹带 API Key、手机号、签名串这些敏感信息，任何一处泄漏都可能酿成事故。这一篇动手实现脱敏：写一个识别加掩码的脱敏引擎，再写安全审查 Agent，最后把脱敏挂到数据流的三个位置——用户输入、工具日志、最终输出。

跟着这一篇做完，你会得到一套脱敏能力：能识别八类敏感信息并替换成带掩码的安全形式，且通过图的结构保证任何输出都先过安全审查。

## 1. 流程梳理

脱敏要解决两件事。一是识别加替换：用正则识别 API Key、Secret、Token、手机号、邮箱、身份证、银行卡、签名八类敏感信息，再替换成保留头尾、隐藏中间的掩码形式。二是设防位置：不能只在最后回复前脱一次，因为用户输入会被写进记忆和数据库、工具结果会进日志，所以输入、工具日志、输出三处都要设防。

![图片展示了三层脱敏的拦截位置，分为输入脱敏、工具调用日志脱敏、最终输出脱敏三个环节。输入环节中，用户请求（含敏感信息）经`conversations/workbench`入口拦截，先脱敏再落地/后续处理。工具调用日志脱敏环节，工具返回的原始日志（敏感）写入存储前拦截，脱敏后再落库。最终输出脱敏环节，输出最终脱敏数据，确保用户安全。该图与文档中三层脱敏接入的内容相关，直观呈现了各环节的拦截位置及流程。](https://cdn.example.com/blog/OuNPbwipboTtdixJQkqcNT0jn8c.png)

代码主要在 `desensitize.py`（脱敏引擎）和 `security.py`（安全审查 Agent），接入点散在几个文件。按"先写引擎识别、再写掩码替换、然后写审查 Agent、最后三层接入"的顺序，这一篇分四步：

| 步骤 | 创建/编辑的文件 | 做什么 |
|-|-|-|
| 第一步 | `backend/app/guardrail/desensitize.py` | 八类敏感信息正则识别 \_PATTERNS |
| 第二步 | （续 `desensitize.py`） | 掩码替换 + detect/desensitize_text/desensitize_obj |
| 第三步 | `backend/app/agents/security.py` | 安全审查 Agent review_output |
| 第四步 | conversations / registry / supervisor | 三层脱敏接入（输入 / 工具日志 / 输出） |

## 2. 第一步：敏感信息识别

创建 `backend/app/guardrail/desensitize.py`，先定义识别规则。八类敏感信息，每类一条正则，集中放在一个列表里：

```Python
# (类型, 正则)。顺序敏感：先长串/特定格式，避免被短模式截断。
# 数字类用 (?<!\d)/(?!\d) 断言替代 \b，避免紧邻中文时词边界失效。
_PATTERNS: list[tuple[str, re.Pattern]] = [
    ("api_key", re.compile(r"(?<![A-Za-z0-9])((?:ak|sk)[-_][A-Za-z0-9_\-]{6,})")),
    ("secret", re.compile(r"(?i)(secret[_-]?key\s*[=:]\s*)([A-Za-z0-9]{6,})")),
    ("token", re.compile(r"(?i)(bearer\s+)([A-Za-z0-9._\-]{8,})")),
    ("idcard", re.compile(r"(?<!\d)(\d{6})(\d{8})(\d{3}[\dXx])(?!\d)")),
    ("bankcard", re.compile(r"(?<!\d)(\d{4})(\d{8,11})(\d{4})(?!\d)")),
    ("phone", re.compile(r"(?<!\d)(1[3-9]\d)(\d{4})(\d{4})(?!\d)")),
    ("email", re.compile(r"(?<![A-Za-z0-9._%+\-])([A-Za-z0-9._%+\-]{1,2})([A-Za-z0-9._%+\-]*)(@[A-Za-z0-9.\-]+\.[A-Za-z]{2,})")),
    ("signature", re.compile(r"(?<![a-fA-F0-9])([a-fA-F0-9]{8})([a-fA-F0-9]{24,})(?![a-fA-F0-9])")),
]
```

两个实现细节决定了正则正不正确。一是**顺序**：列表顺序是刻意的——先匹配长串和特定格式的，再匹配短模式的。比如一段 32 位十六进制签名，如果先跑银行卡或手机号正则，可能把其中一段数字误当卡号截走，所以 signature 放最后，前面更具体的格式先消化掉。二是**词边界**：中文场景里敏感信息常紧挨汉字（如"我的手机号 13800001111 麻烦看下"），常用的 `\b` 在中英文数字混排时会失效，所以数字类（idcard/bankcard/phone）统一用 `(?<!\d)` 和 `(?!\d)` 这对前后向断言替代——意思是"前一字符不是数字、后一字符也不是数字"，既精确卡住数字串边界，又不依赖空格标点。

识别规则有了，下一步写掩码和入口函数。

## 3. 第二步：掩码替换与三个入口

继续 `desensitize.py`，每类配一个掩码函数。掩码的原则是保留头尾、隐藏中间——既让别人看不出完整值，又让客服能对上是哪一条：

```Python
def _mask_api_key(m: re.Match) -> str:
    token = m.group(1)
    return f"{token[:7]}****{token[-4:]}"

def _mask_phone(m: re.Match) -> str:
    return f"{m.group(1)}****{m.group(3)}"

def _mask_idcard(m: re.Match) -> str:
    return f"{m.group(1)}********{m.group(3)[-1]}"

_MASKERS = {
    "api_key": _mask_api_key, "phone": _mask_phone, "idcard": _mask_idcard,
    # ... secret / token / bankcard / email / signature
}
```

API Key 保留前 7 位（带上 ak-/sk- 前缀和一小段标识）和后 4 位，中间四星，脱成 `ak_live_****8a2f`。手机号"保留前三后四"，正则三个捕获组分别是 `1[3-9]\d`、中间四位、后四位，掩码丢中间，输出 `138****1111`。身份证只留地区码前缀和最后一位校验位，中间一律星号。每类对应一个掩码函数，集中在 `_MASKERS` 字典。

对外暴露三个函数，各司其职：

```Python
def detect(text: str) -> list[str]:
    """返回文本中检测到的敏感信息类型列表。"""
    found = []
    for kind, pat in _PATTERNS:
        if pat.search(text):
            found.append(kind)
    return found

def desensitize_text(text: str) -> str:
    """对文本做脱敏替换。"""
    if not text:
        return text
    for kind, pat in _PATTERNS:
        text = pat.sub(_MASKERS[kind], text)
    return text

def desensitize_obj(obj):
    """递归脱敏 dict/list/str。"""
    if isinstance(obj, str):
        return desensitize_text(obj)
    if isinstance(obj, dict):
        return {k: desensitize_obj(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [desensitize_obj(v) for v in obj]
    return obj
```

`detect` 只检测不替换、返回命中的类型列表（用于需要标注但不一定改文本的场景）；`desensitize_text` 按 `_PATTERNS` 顺序依次 `sub` 替换；`desensitize_obj` 是为结构化数据准备的——诊断卡片是个嵌套 dict（结论、证据列表、步骤列表），不能当整段字符串处理，所以递归下钻，遇 str 调 desensitize_text、遇 dict/list 逐项递归。

![图片展示了脱敏引擎的识别（八类）+ 掩码（对应策略）流程。输入为含敏感信息的文本/日志，输出为脱敏后的文本。识别引擎按_PATTERNS顺序匹配，先匹配数字字符，再匹配中文字符。掩码引擎按_MASKERS对应策略，如API Key用mask_api_key等。流程分为三步：1. detect只检测不替换，返回命中类型列表；2. desensitize_text文本替换（最常用），识别并替换敏感信息；3. desensitize_obj递归下钻结构化数据，支持dict/list/str深度遍历，原样替换，值做敏感处理。](https://cdn.example.com/blog/B9L8b9UZSoD2pTxZs6dcNqNlnid.png)

引擎有了，下一步用它写安全审查 Agent。

## 4. 第三步：安全审查 Agent

创建 `backend/app/agents/security.py`。它是脱敏的最后一道关，代码很短，对外就一个 `review_output`：

```Python
@dataclass
class SecurityResult:
    clean_text: str
    sensitive_found: list[str] = field(default_factory=list)

def review_output(text: str) -> SecurityResult:
    found = desensitize.detect(text)
    clean = desensitize.desensitize_text(text)
    return SecurityResult(clean_text=clean, sensitive_found=found)
```

它做两件事：先用 `detect` 把命中的敏感类型记下来（这份记录会写进链路追踪，方便事后审计"这次回复出现过什么类型的敏感信息"），再用 `desensitize_text` 产出脱敏文本。检测和脱敏分开做，是为了既有可观测性又有实际防护——`sensitive_found` 给观测、`clean_text` 给输出。

审查 Agent 有了，下一步把脱敏挂到数据流三处。

## 5. 第四步：三层脱敏接入

脱敏引擎要挂在三个位置。第一层是用户输入：在 `conversations.py`、`workbench.py` 写消息进库前调 `desensitize_text`：

```Python
# conversations.py 写 Message 前：
msg = Message(..., content=desensitize.desensitize_text(content))
```

凡是要持久化的用户侧文本，进库前一定脱过敏，源头就不留明文。

第二层是工具结果与日志：在 `registry.py` 落 tool_call_log 时，对参数和返回都脱敏（工具调用篇已实现）：

```Python
# registry._log_call 里：
args_summary=desensitize.desensitize_text(json.dumps(args, ensure_ascii=False))[:1000],
result_summary=desensitize.desensitize_text(json.dumps(result, ...))[:1500],
```

注意脱敏的是写进日志的摘要，工具真实返回给 Agent 推理的数据不受影响——AI 拿完整数据诊断，落日志的是脱敏版。

第三层是最终输出，也是最重要的一层，由编排末端的 security_node 执行。它对草稿文本和诊断卡片同时脱敏：

```Python
# supervisor.py 的 security_node：
async def security_node(state: AgentState) -> dict:
    from app.guardrail import desensitize
    with timer() as t:
        res = security.review_output(state.get("draft_answer", ""))
        card = state.get("card")
        clean_card = desensitize.desensitize_obj(card) if card else None
    trace.step("security", output_summary=f"脱敏类型={res.sensitive_found}", ...)
    return {"final_answer": res.clean_text, "card": clean_card}

# 连边：summarize → security → END
g.add_edge("summarize", "security")
g.add_edge("security", END)
```

文本走 `review_output`、卡片走 `desensitize_obj` 递归脱敏。关键在连边——`security` 紧邻 END，summarize 之后只有它一条出路。这用图的拓扑结构硬性保证了"任何输出都要先过安全审查"，不管前面哪个 Agent 生成了什么，都绕不过这道闸。配合 draft_answer/final_answer 字段分离（脱敏后才写 final），谁拿到 final_answer 一定是脱敏过的。

![图片展示了脱敏前后对比，标题为“脱敏前后对比，保留头尾，隐藏中间，一眼看懂敏感信息如何脱敏”。左侧红色区域为脱敏前，显示API Key、手机号、身份证、邮箱、银行卡、签名、请求ID、Token等信息；右侧绿色区域为脱敏后，部分信息被掩码处理。中间有盾牌图案，箭头指向右侧。底部有“核心原则：保留头尾，隐藏中间；既能排查问题，也不泄露敏感信息”的说明。此图与上下文介绍三层脱敏接入及运行验证的内容相关，直观呈现脱敏效果。](https://cdn.example.com/blog/XGtdbF5OJo3ViaxWigUclDJdnhg.png)

至此三层脱敏就齐了。

## 6. 运行验证

直接调脱敏引擎跑一段含敏感信息的文本，验证识别和掩码：

```Python
from app.guardrail import desensitize

text = "你的 Key 是 ak_live_1a2b3c4d5e6f8a2f，手机号 13800001111，签名 a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6"
print("detect:", desensitize.detect(text))
print("clean :", desensitize.desensitize_text(text))

# 嵌套结构脱敏
card = {"conclusion": "Key ak_live_1a2b3c4d5e6f8a2f 已过期", "evidence": ["手机 13800001111"]}
print("card  :", desensitize.desensitize_obj(card))
```

预期输出——三类敏感信息被识别并掩码，嵌套卡片也递归脱敏：

```Plain Text
detect: ['api_key', 'phone', 'signature']
clean : 你的 Key 是 ak_live****8a2f，手机号 138****1111，签名 a1b2c3d4…(已脱敏)
card  : {'conclusion': 'Key ak_live****8a2f 已过期', 'evidence': ['手机 138****1111']}
```

API Key、手机号、签名都被识别和掩码，嵌套卡片的 conclusion 和 evidence 列表里的敏感信息也被递归处理，说明引擎和递归脱敏都正常。

## 7. 小结

脱敏引擎的实现里，两个正则细节决定了它对不对。一是 `_PATTERNS` 的顺序必须"先长后短"，否则长的敏感串会被短模式提前截断；二是数字类用 `(?<!\d)`/`(?!\d)` 断言替代 `\b`，否则中文紧邻数字时词边界会失效。这类细节单看琐碎，但脱敏漏一个就是泄露，正则的边界处理比识别多少类更需要仔细。

三层接入的设计里，最关键的是输出层用图的拓扑结构来保证安全——security 节点紧邻 END、是唯一出口，所有输出都绕不过它。这比"让每个 Agent 自己记得脱敏"可靠得多：靠自觉的话，新增一个 Agent 忘了挂脱敏，它的输出就泄露了；收口到管线末端的单一节点，从结构上就堵死了这个口子。安全约束能用结构保证的，就不要依赖开发者的纪律。