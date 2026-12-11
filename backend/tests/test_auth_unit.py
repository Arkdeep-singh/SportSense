"""Auth behaviour that needs no Firebase user: header handling, real rejection of forged tokens,
mapping of each Firebase verification error to 401/403, request-body hardening and cache headers."""

import base64
import json
import time

import pytest
from fastapi.testclient import TestClient
from firebase_admin import auth

from app.core import security
from app.main import app
from tests.conftest import requires_firestore

client = TestClient(app)
ME = "/api/v1/me"


def test_missing_token_is_401_with_challenge():
    r = client.get(ME)
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "auth_required"
    assert r.headers["www-authenticate"].startswith("Bearer")
    assert r.headers["cache-control"] == "private, no-store"


def test_non_bearer_scheme_is_401():
    r = client.get(ME, headers={"Authorization": "Basic dXNlcjpwYXNz"})
    assert r.status_code == 401


@requires_firestore
@pytest.mark.parametrize("token", [
    "not-a-jwt",
    # structurally valid JWT for this project but with a forged signature
    ".".join([
        base64.urlsafe_b64encode(json.dumps({"alg": "RS256", "kid": "forged", "typ": "JWT"}).encode()).decode().rstrip("="),
        base64.urlsafe_b64encode(json.dumps({
            "iss": "https://securetoken.google.com/sportsense-c7a54", "aud": "sportsense-c7a54",
            "sub": "attacker", "uid": "attacker", "iat": int(time.time()), "exp": int(time.time()) + 3600,
            "auth_time": int(time.time()), "email_verified": True}).encode()).decode().rstrip("="),
        "c2lnbmF0dXJl",
    ]),
])
def test_forged_or_malformed_tokens_are_rejected_by_admin_sdk(token):
    """No mocking: the real Firebase Admin SDK must reject these."""
    r = client.get(ME, headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 401 and r.json()["error"]["code"] == "invalid_token"


@pytest.mark.parametrize("exc, status, code", [
    (auth.ExpiredIdTokenError("expired", None), 401, "token_expired"),
    (auth.RevokedIdTokenError("revoked"), 401, "token_revoked"),
    (auth.InvalidIdTokenError("bad"), 401, "invalid_token"),
    (auth.UserDisabledError("disabled"), 403, "user_disabled"),
    (auth.CertificateFetchError("no certs", None), 503, "auth_unavailable"),
])
def test_verification_errors_map_to_status(monkeypatch, exc, status, code):
    def raise_(*_a, **_k):
        raise exc
    monkeypatch.setattr(security.auth, "verify_id_token", raise_)
    r = client.get(ME, headers={"Authorization": "Bearer x.y.z"})
    assert r.status_code == status and r.json()["error"]["code"] == code


def test_unverified_and_stale_logins_are_403(monkeypatch):
    now = int(time.time())
    claims = {"uid": "u1", "email": "a@b.c", "email_verified": False, "auth_time": now - 3600, "iat": now}
    monkeypatch.setattr(security.auth, "verify_id_token", lambda *a, **k: claims)
    h = {"Authorization": "Bearer x.y.z"}
    r = client.get(f"{ME}/favorites", headers=h)
    assert r.status_code == 403 and r.json()["error"]["code"] == "email_not_verified"
    r = client.delete(ME, headers=h)
    assert r.status_code == 403 and r.json()["error"]["code"] == "recent_login_required"


def test_bodies_reject_client_supplied_identity(monkeypatch):
    now = int(time.time())
    monkeypatch.setattr(security.auth, "verify_id_token",
                        lambda *a, **k: {"uid": "u1", "email_verified": True, "auth_time": now, "iat": now})
    h = {"Authorization": "Bearer x.y.z"}
    r = client.patch(ME, json={"uid": "someone-else"}, headers=h)
    assert r.status_code == 422
    r = client.patch(ME, json={"email_verified": True}, headers=h)
    assert r.status_code == 422
    r = client.post(f"{ME}/comparisons", json={"name": "x", "season": "2024-25", "player_ids": [1], "uid": "other"}, headers=h)
    assert r.status_code == 422


def test_public_routes_unaffected_by_private_cache_rule():
    # /meta must not be treated as /me
    r = client.get("/api/v1/does-not-exist-meta")
    assert r.headers.get("cache-control") != "private, no-store"
