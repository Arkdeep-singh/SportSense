"""The analytics API requires a signed-in account; only /health, /seasons and /public/overview are open."""

import re

import pytest
from fastapi.testclient import TestClient

from app.main import app
from tests.conftest import requires_firestore

pytestmark = pytest.mark.real_auth
client = TestClient(app)
API = "/api/v1"
PUBLIC = {f"{API}/health", f"{API}/seasons", f"{API}/public/overview"}
ACCOUNT = re.compile(rf"^{API}/(me|auth)(/|$)")
SAMPLE = {"player_id": "203999", "team_id": "1610612738", "game_id": "0022401229", "model_id": "x", "target": "pts",
          "comparison_id": "abc"}


def _analytics_get_paths() -> list[str]:
    """Every documented GET route except the public and account ones (account routes have their own tests)."""
    out = []
    for path, ops in app.openapi()["paths"].items():
        if "get" in ops and path.startswith(API) and path not in PUBLIC and not ACCOUNT.match(path):
            out.append(re.sub(r"\{(\w+)\}", lambda m: SAMPLE[m.group(1)], path))
    return out


def test_every_analytics_route_is_covered():
    paths = _analytics_get_paths()
    assert len(paths) >= 30
    for expected in ("/dashboard/summary", "/players", "/teams", "/games", "/compare/players", "/shots/league",
                     "/insights/league", "/ml/models", "/meta/dataset"):
        assert f"{API}{expected}" in paths


@pytest.mark.parametrize("path", _analytics_get_paths())
def test_analytics_rejects_anonymous_requests(path):
    r = client.get(path)
    assert r.status_code == 401, path
    assert r.json()["error"]["code"] == "auth_required"
    assert r.json()["error"]["message"] == "Please sign in to access SportSense."
    assert "public" not in (r.headers.get("cache-control") or "")


@pytest.mark.parametrize("path", [f"{API}/players", f"{API}/dashboard/summary", f"{API}/ml/models"])
@pytest.mark.parametrize("header", ["Bearer not-a-real-token", "Basic dXNlcjpwYXNz", "Bearer "])
def test_analytics_rejects_bad_credentials(path, header):
    r = client.get(path, headers={"Authorization": header})
    assert r.status_code == 401
    assert r.json()["error"]["code"] in ("invalid_token", "auth_required")


@requires_firestore
@pytest.mark.parametrize("path", sorted(PUBLIC))
def test_public_endpoints_stay_open(path):
    r = client.get(path)
    assert r.status_code == 200
    if path != f"{API}/health":
        assert r.headers["cache-control"].startswith("public")


@requires_firestore
def test_public_overview_is_a_small_teaser():
    d = client.get(f"{API}/public/overview").json()
    assert set(d) == {"dataset", "scoring_leaders", "models"}
    assert len(d["scoring_leaders"]["leaders"]) == 5
    assert d["dataset"]["games"] > 0 and d["dataset"]["teams"] == 30
    for m in d["models"]["models"]:
        assert set(m) == {"target", "target_label", "mae", "mae_improvement_vs_best_baseline_pct"}
