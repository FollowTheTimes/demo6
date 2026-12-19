"""Director: the model can call a small vocabulary of stage actions, never execute code."""

import re
from typing import Literal
from pydantic import BaseModel, Field

from .base import app, ask, ModelError, mount

PARTS = ("Shell", "MicOuter", "Board", "DSP", "Battery", "Driver", "MicInner", "Tip")
FINISH = ("silver", "gold", "blue")
SIDES = ("L", "R", "both")
OPS = {
    "finish",
    "open",
    "close",
    "present",
    "explode",
    "assemble",
    "focus",
    "explain",
    "anc",
    "show",
    "pause",
    "resume",
    "stop",
    "reset",
    "orbit",
}
ALIASES = {
    "改色": "finish",
    "换色": "finish",
    "开盖": "open",
    "开盒": "open",
    "关盒": "close",
    "升起": "present",
    "拆解": "explode",
    "组装": "assemble",
    "聚焦": "focus",
    "讲解": "explain",
    "降噪原理": "anc",
    "发布会": "show",
    "环绕": "orbit",
    "暂停": "pause",
    "继续": "resume",
    "停止": "stop",
    "重置": "reset",
}
PART_NAMES = dict(
    zip(("外壳", "外麦", "主板", "处理芯片", "电池", "发声单元", "内麦", "耳塞"), PARTS)
)


class Context(BaseModel):
    side: Literal["L", "R"] = "L"
    part: str = Field(default="", max_length=20)
    finish: Literal["silver", "gold", "blue"] = "silver"
    exploded: list[Literal["L", "R"]] = Field(default_factory=list, max_length=2)
    opened: bool = False
    playing: bool = False


class Direction(BaseModel):
    text: str = Field(min_length=1, max_length=450)
    requestId: str = Field(max_length=80)
    sceneVersion: int = Field(ge=0)
    scene: Context


SYSTEM = """你是弦光 ONE 无线降噪耳机发布会的中文导演。解析当前指令和场景，返回 JSON 对象 {"actions":[{"op":"...","side":"L","part":"...","finish":"...","theme":"..."}]}。
只写需要的参数。指令以最后一条明确要求为准。不要添加用户未要求的动作。
动作：改色 finish（finish=silver月白银/gold黑金/blue深海蓝）；开盒 open；关盒 close；升起 present；
拆解 explode；组装 assemble；聚焦 focus；讲解指定零件 explain；降噪原理 anc；30秒发布会 show（theme=anc或design外观）；环绕 orbit；暂停 pause、继续 resume、停止 stop、重置 reset。
side仅允许L左、R右、both双耳。保持另一只不动时绝不操作另一侧。改色默认为both表示整套。追问“它”指向scene的选中零件；未指定耳时优先使用scene.side。
零件 part 仅允许 Shell外壳、MicOuter外麦、Board主板、DSP处理芯片、Battery电池、Driver发声单元、MicInner内麦、Tip耳塞。
直接聚焦部件、讲解或拆解时只发目标动作，前端自动补齐开盖等步骤。演出只需show，保留已有配色，除非用户明确要求新颜色。
若意图无法确定，返回 {"actions":[],"clarify":"简短澄清问题"}。不得伪造价格或性能数据。
所有动作名和参数只写英文代码。示例：{"actions":[{"op":"finish","side":"both","finish":"blue"},{"op":"explode","side":"R"},{"op":"focus","side":"R","part":"DSP"}]}。
展示降噪的30秒示例：{"actions":[{"op":"show","side":"L","theme":"anc"}]}。"""


def local_actions(text, scene):
    ops = []
    side = (
        "L"
        if "左" in text
        else "R"
        if "右" in text
        else "both"
        if re.search("两|双|都|全部", text)
        else scene.side
    )
    color = next(
        (
            v
            for k, v in [
                ("黑|金", "gold"),
                ("海蓝|蓝色|蓝", "blue"),
                ("白|银", "silver"),
            ]
            if re.search(k, text)
        ),
        None,
    )
    part = next(
        (
            p
            for pattern, p in [
                (r"内.{0,4}麦|里面那颗", "MicInner"),
                (r"外.{0,4}麦", "MicOuter"),
                ("电池", "Battery"),
                ("单元|扬声器", "Driver"),
                ("芯片|DSP", "DSP"),
                ("主板|电路板", "Board"),
                ("耳塞|耳帽", "Tip"),
                ("外壳", "Shell"),
            ]
            if re.search(pattern, text, re.I)
        ),
        None,
    )
    if color:
        ops.append(
            {
                "op": "finish",
                "side": side if "左" in text or "右" in text else "both",
                "finish": color,
            }
        )
    if re.search("发布会|发布秀|演出|30\\s*秒|三十秒", text):
        return ops + [
            {
                "op": "show",
                "side": side,
                "theme": "design" if re.search("外观|造型|材质", text) else "anc",
            }
        ]
    if re.search("复位|重置|恢复初始", text):
        return [{"op": "reset"}]
    if re.search("关盒|合上|关上", text):
        return ops + [{"op": "close"}]
    if re.search("打开|开盖|开盒", text):
        ops.append({"op": "open"})
    if re.search("升起|拿出|悬浮|飞起", text):
        ops.append(
            {"op": "present", "side": side if re.search("左|右", text) else "both"}
        )
    if re.search("组装|装回|合起来", text):
        ops.append({"op": "assemble", "side": side})
    elif "拆" in text:
        ops.append({"op": "explode", "side": side})
    if re.search("降噪|消噪", text):
        ops.append({"op": "anc", "side": side})
    elif part or re.search("用处|作用|做什么|干什么|讲解|介绍", text) and scene.part:
        ops.append(
            {
                "op": "explain"
                if re.search("干什么|用处|作用|讲解|介绍|什么用", text)
                else "focus",
                "side": side,
                "part": part or scene.part,
            }
        )
    if re.search("环绕|转一圈", text):
        ops.append({"op": "orbit"})
    return ops


def validate(actions, scene):
    if not isinstance(actions, list) or len(actions) > 8:
        return []
    safe = []
    for a in actions:
        if not isinstance(a, dict) or not isinstance(a.get("op"), str):
            return []
        op = ALIASES.get(a["op"], a["op"])
        if op not in OPS:
            return []
        side = a.get("side") or ("both" if op in ("finish", "present") else scene.side)
        if side not in SIDES:
            return []
        if op in ("focus", "explain", "anc", "show") and side == "both":
            side = scene.side
        clean = {"op": op, "side": side}
        if op == "finish":
            if a.get("finish") not in FINISH:
                return []
            clean["finish"] = a["finish"]
        if op in ("focus", "explain"):
            part = a.get("part") or scene.part
            if isinstance(part, str):
                part = next(
                    (
                        code
                        for label, code in PART_NAMES.items()
                        if part in (label, code + label)
                    ),
                    part,
                )
            if part not in PARTS:
                return []
            clean["part"] = part
        if op == "show":
            clean["theme"] = "design" if a.get("theme") == "design" else "anc"
        safe.append(clean)
    return safe


def reconcile(actions, text, scene):
    """Restore explicit constraints omitted from a compound instruction."""
    clauses = re.split(r"[，,。；;]", text)
    for clause in clauses:
        if re.search("不要|别换|不改|保持|不变", clause):
            continue
        match = re.search("黑金|曜石黑|深海蓝|蓝色|月白银|银白|银色", clause)
        if not match:
            continue
        color = "gold" if "黑" in match[0] else "blue" if "蓝" in match[0] else "silver"
        scope = re.search("左|右", clause[: match.start()])
        side = ("L" if scope[0] == "左" else "R") if scope else "both"
        actions = [{"op": "finish", "side": side, "finish": color}] + [
            a for a in actions if a["op"] != "finish"
        ]
        break
    split = re.search(r"(?:拆开?|拆解)(?:一下|一下子)?(?:那只)?([左右])耳", text)
    if split and not re.search(r"(?:别|不要|不)拆", text):
        side = "L" if split[1] == "左" else "R"
        if not any(a["op"] == "explode" for a in actions):
            actions.append({"op": "explode", "side": side})
        for a in actions:
            if a["op"] in ("explode", "present", "focus", "explain"):
                a["side"] = side
    if re.search(r"发布会|发布秀|30\s*秒|三十秒", text) and not re.search(
        "不要|停止|取消|不播", text
    ):
        theme = "design" if re.search("外观|造型|材质", text) else "anc"
        side = "L" if "左" in text else "R" if "右" in text else scene.side
        actions = [a for a in actions if a["op"] == "finish"] + [
            {"op": "show", "side": side, "theme": theme}
        ]
    if len(actions) > 1:
        actions = [
            a
            for i, a in enumerate(actions)
            if not (
                a["op"] == "focus"
                and any(
                    b["op"] == "explain" and b.get("part") == a.get("part")
                    for b in actions[i + 1 :]
                )
            )
        ]
    return actions


@app.post("/api/direct")
async def direct(request: Direction):
    text = request.text.strip()
    scene = request.scene
    mode = "model"
    answer = []
    question = ""
    if re.search(r"多少钱|价格|定价|分贝|续航|上市|多少小时|多少\s*d[bB]", text):
        question = "这台概念样机尚未提供这项参数。你可以查看结构或降噪原理。"
        mode = "knowledge"
    elif (
        re.search("麦克风|话筒", text)
        and not re.search("内|外|里|降噪", text)
        and scene.part not in ("MicInner", "MicOuter")
    ):
        question = "你指外侧拾音麦克风，还是耳内反馈麦克风？"
        mode = "knowledge"
    else:
        try:
            out = await ask(
                SYSTEM,
                {"scene": scene.model_dump(), "指令": text},
                limit=400,
                timeout=16,
            )
            answer = validate(out.get("actions"), scene)
        except ModelError:
            pass
        if not answer:
            answer = validate(local_actions(text, scene), scene)
            mode = "rules"
        answer = reconcile(answer, text, scene)
        if not answer:
            question = (
                "我可以切换配色、拆解左右耳、查看部件或编排发布秀。你想先看什么？"
            )
    return {
        "requestId": request.requestId,
        "sceneVersion": request.sceneVersion,
        "actions": answer,
        "clarify": question,
        "mode": mode,
    }


mount()
