from server.main import validate, Context, local_actions
from fastapi.testclient import TestClient
from server.main import app
import pytest


@pytest.mark.parametrize("op", ["exec", "javascript:alert(1)", None, ["open"]])
def test_invalid_actions(op):
    assert not validate([{"op": op}], Context())


def test_no_new_material_or_part():
    assert not validate([{"op": "finish", "finish": "unlisted"}], Context())
    assert not validate([{"op": "focus", "part": "Ghost"}], Context())


def test_follow_up():
    ctx = Context(side="R", part="MicInner")
    assert validate([{"op": "explain"}], ctx) == [
        {"op": "explain", "side": "R", "part": "MicInner"}
    ]


def test_offline_rule():
    assert validate(local_actions("只拆左耳", Context()), Context()) == [
        {"op": "explode", "side": "L"}
    ]


def test_no_unmeasured_metrics():
    with TestClient(app) as client:
        data = client.post(
            "/api/direct",
            json={
                "requestId": "1",
                "sceneVersion": 3,
                "text": "续航多少小时",
                "scene": {},
            },
        ).json()
        assert "尚未" in data["clarify"] and not data["actions"]
