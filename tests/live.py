"""Live, billable natural-language director checks. Start run.py first."""

import os
import httpx

tests = [
    ("打开盒子，让两只耳机悬浮起来。", "present", "both", None),
    ("换成黑金配色，只拆左耳，右边别动。", "explode", "L", None),
    ("请聚焦右耳里面的麦克风", "focus", "R", "MicInner"),
    ("它有什么作用？", "explain", "R", "MicInner"),
    ("用深海蓝做一场30秒发布秀，重点展示外观。", "show", None, "design"),
    ("讲一下左耳怎么降噪", "anc", "L", None),
]
count = 0
with httpx.Client(
    base_url=os.getenv("APP_URL", "http://127.0.0.1:8766"), timeout=30, trust_env=False
) as client:
    for i, (text, op, side, key) in enumerate(tests):
        scene = {
            "side": "R" if i == 3 else "L",
            "part": "MicInner" if i == 3 else "",
            "opened": i > 0,
        }
        data = (
            client.post(
                "/api/direct",
                json={
                    "text": text,
                    "scene": scene,
                    "sceneVersion": i,
                    "requestId": str(i),
                },
            )
            .raise_for_status()
            .json()
        )
        print(i, data["mode"], data["actions"])
        assert data["sceneVersion"] == i and data["requestId"] == str(i)
        if data["mode"] == "model":
            count += 1
        assert any(
            (x["op"] == op or (op == "focus" and x["op"] == "explain"))
            and (not side or x["side"] == side)
            and (not key or x.get("part") == key or x.get("theme") == key)
            for x in data["actions"]
        )
        if i == 1:
            assert data["actions"][0].get("finish") == "gold"
        if i == 4:
            assert data["actions"][0].get("finish") == "blue"
    print("Structured model plans:", count, "of", len(tests))
    assert count >= 4, "Too many rule fallbacks, check live service."
