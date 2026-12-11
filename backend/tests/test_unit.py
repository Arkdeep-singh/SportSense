"""Pure logic and failure-handling tests. No Firestore access."""

import pytest
from fastapi.testclient import TestClient
from google.api_core import exceptions as gexc

from app.main import app
from app.repositories import firestore_repo
from app.repositories.firestore_repo import FirestoreRepo, get_repo
from app.services import common, games, insights, metrics


# ----------------------------------------------------------------- formulas & helpers
def test_percentile_mid_rank_and_direction():
    vals = [1.0, 2.0, 3.0, 4.0]
    assert metrics.percentile(4.0, vals, True) == 87.5          # 3 below + half of 1 tie
    assert metrics.percentile(1.0, vals, False) == 87.5         # lower is better
    assert metrics.percentile(None, vals, True) is None


def test_rank_competition_ties():
    assert metrics.rank(10, [10, 12, 10, 8], True) == 2
    assert metrics.rank(8, [10, 12, 10, 8], False) == 1
    assert metrics.rank(None, [1, 2], True) is None


def test_game_score_hollinger():
    line = {"pts": 30, "fgm": 11, "fga": 20, "fta": 8, "ftm": 6, "oreb": 2, "dreb": 8,
            "stl": 2, "ast": 7, "blk": 1, "pf": 3, "tov": 4}
    expected = 30 + 4.4 - 14 - 0.8 + 1.4 + 2.4 + 2 + 4.9 + 0.7 - 1.2 - 4
    assert games.game_score(line) == round(expected, 1)


def test_welch_z():
    w = insights._welch([10, 12, 14, 16], [4, 6, 8, 10])
    assert w["mean_a"] == 13 and w["mean_b"] == 7 and w["z"] > 2
    assert insights._welch([1], [2, 3]) is None


def test_paginate_and_fold():
    p = common.paginate(list(range(51)), page=3, page_size=25)
    assert p["items"] == [50] and p["total"] == 51 and p["total_pages"] == 3
    assert common.paginate([], 1, 25)["total_pages"] == 1
    assert common.fold("Nikola Jokić") == "nikola jokic"


def test_percentile_display_capped():
    assert insights._ordinal(99.9, percentile=True) == "99th"
    assert insights._ordinal(0.2, percentile=True) == "1st"
    assert insights._ordinal(22) == "22nd"


# ----------------------------------------------------------------- Firestore failure handling
class _Raising:
    def __init__(self, exc):
        self.exc = exc

    def collection(self, *_):
        return self

    def document(self, *_):
        return self

    def get(self, *_, **__):
        raise self.exc


@pytest.mark.parametrize("exc, code", [
    (gexc.ServiceUnavailable("down"), "database_unavailable"),
    (gexc.ResourceExhausted("quota"), "database_quota_exceeded"),
    (gexc.PermissionDenied("nope"), "database_auth_error"),
    (gexc.DeadlineExceeded("slow"), "database_timeout"),
])
def test_firestore_failures_return_503(monkeypatch, exc, code):
    monkeypatch.setattr(firestore_repo, "get_db", lambda: _Raising(exc))
    app.dependency_overrides[get_repo] = lambda: FirestoreRepo()  # fresh, empty cache
    try:
        r = TestClient(app).get("/api/v1/players/201939")
    finally:
        app.dependency_overrides.clear()
    assert r.status_code == 503
    assert r.headers.get("retry-after") == "60"
    assert r.json()["error"]["code"] == code
    assert "Traceback" not in r.text


def test_missing_credentials_return_503(monkeypatch):
    from app.core.firebase import FirebaseNotConfigured

    def boom():
        raise FirebaseNotConfigured("no creds")
    monkeypatch.setattr(firestore_repo, "get_db", boom)
    app.dependency_overrides[get_repo] = lambda: FirestoreRepo()
    try:
        r = TestClient(app).get("/api/v1/seasons")
    finally:
        app.dependency_overrides.clear()
    assert r.status_code == 503 and r.json()["error"]["code"] == "database_not_configured"


def test_validation_errors_use_envelope():
    r = TestClient(app).get("/api/v1/players", params={"page_size": 500})
    body = r.json()
    assert r.status_code == 422 and body["error"]["code"] == "validation_error"
    assert body["error"]["details"][0]["location"] == ["query", "page_size"]


def test_unknown_route_uses_envelope():
    r = TestClient(app).get("/api/v1/does-not-exist")
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"


def test_openapi_documents_all_routes():
    paths = TestClient(app).get("/openapi.json").json()["paths"]
    assert len(paths) >= 35
    assert "503" in paths["/api/v1/players/{player_id}"]["get"]["responses"]
