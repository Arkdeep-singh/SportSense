"""End-to-end auth against the real Firebase project.

Disposable test users are created with the Admin SDK, signed in through the real Identity Toolkit
REST API (same as the web SDK) to obtain genuine ID tokens, and deleted afterwards together with
their Firestore data. Requires the Firebase web API key (frontend/.env VITE_FIREBASE_API_KEY or env
FIREBASE_WEB_API_KEY); skipped otherwise.
"""

import os
import secrets
import time
import uuid
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from firebase_admin import auth

from app.core.firebase import get_app, get_db
from app.core.security import clear_session_cache
from app.main import app
from tests.conftest import HAS_FIRESTORE


def _web_api_key() -> str | None:
    if os.environ.get("FIREBASE_WEB_API_KEY"):
        return os.environ["FIREBASE_WEB_API_KEY"]
    env = Path(__file__).resolve().parents[2] / "frontend" / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            if line.startswith("VITE_FIREBASE_API_KEY="):
                return line.split("=", 1)[1].strip() or None
    return None


API_KEY = _web_api_key()
pytestmark = [pytest.mark.skipif(not (HAS_FIRESTORE and API_KEY), reason="Firebase web API key not configured"),
              pytest.mark.real_auth]
client = TestClient(app)
API = "/api/v1"
JOKIC, CURRY, BOS = 203999, 201939, 1610612738


class FirebaseTestUser:
    def __init__(self, verified: bool):
        self.email = f"sportsense-test+{uuid.uuid4().hex[:10]}@example.com"
        self.password = secrets.token_urlsafe(16) + "A1"
        self.record = auth.create_user(email=self.email, password=self.password, email_verified=verified, app=get_app())
        self.uid = self.record.uid
        self.token = self.sign_in()

    def sign_in(self) -> str:
        r = httpx.post(f"https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key={API_KEY}",
                       json={"email": self.email, "password": self.password, "returnSecureToken": True}, timeout=20)
        r.raise_for_status()
        return r.json()["idToken"]

    @property
    def h(self) -> dict:
        return {"Authorization": f"Bearer {self.token}"}

    def cleanup(self) -> None:
        refs = get_db().collection("users").document(self.uid).collection("saved_comparisons").stream()
        for d in refs:
            d.reference.delete()
        get_db().collection("users").document(self.uid).delete()
        try:
            auth.delete_user(self.uid, app=get_app())
        except auth.UserNotFoundError:
            pass


@pytest.fixture
def verified_user():
    u = FirebaseTestUser(verified=True)
    yield u
    u.cleanup()


@pytest.fixture
def other_user():
    u = FirebaseTestUser(verified=True)
    yield u
    u.cleanup()


@pytest.fixture
def unverified_user():
    u = FirebaseTestUser(verified=False)
    yield u
    u.cleanup()


def test_wrong_password_is_rejected_by_firebase(verified_user):
    r = httpx.post(f"https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key={API_KEY}",
                   json={"email": verified_user.email, "password": "wrong-password-123", "returnSecureToken": True}, timeout=20)
    assert r.status_code == 400 and r.json()["error"]["message"] in ("INVALID_LOGIN_CREDENTIALS", "INVALID_PASSWORD")


def test_session_creates_profile_without_password(verified_user):
    r = client.post(f"{API}/auth/session", json={"display_name": "Test Fan"}, headers=verified_user.h)
    assert r.status_code == 200
    p = r.json()
    assert p["uid"] == verified_user.uid and p["email"] == verified_user.email and p["email_verified"] is True
    assert p["display_name"] == "Test Fan" and p["default_season"] == "2024-25"
    stored = get_db().collection("users").document(verified_user.uid).get().to_dict()
    assert not any("pass" in k.lower() for k in stored), "passwords must never be stored"
    # second sign-in keeps the original name
    again = client.post(f"{API}/auth/session", json={"display_name": "Other"}, headers=verified_user.h).json()
    assert again["display_name"] == "Test Fan"


def test_profile_update_and_validation(verified_user):
    client.post(f"{API}/auth/session", headers=verified_user.h)
    r = client.patch(f"{API}/me", json={"display_name": "  Hoops  ", "default_season": "2023-24"}, headers=verified_user.h)
    assert r.status_code == 200 and r.json()["display_name"] == "Hoops" and r.json()["default_season"] == "2023-24"
    assert client.patch(f"{API}/me", json={"default_season": "2019-20"}, headers=verified_user.h).status_code == 404
    assert client.patch(f"{API}/me", json={"display_name": "<script>"}, headers=verified_user.h).status_code == 422


def test_unverified_user_blocked_from_personal_features(unverified_user):
    client.post(f"{API}/auth/session", headers=unverified_user.h)
    assert client.get(f"{API}/me", headers=unverified_user.h).status_code == 200
    r = client.put(f"{API}/me/favorites/players/{JOKIC}", headers=unverified_user.h)
    assert r.status_code == 403 and r.json()["error"]["code"] == "email_not_verified"
    # verify the email with the Admin SDK, refresh the token, and access is granted
    auth.update_user(unverified_user.uid, email_verified=True, app=get_app())
    unverified_user.token = unverified_user.sign_in()
    assert client.post(f"{API}/auth/session", headers=unverified_user.h).json()["email_verified"] is True
    assert client.put(f"{API}/me/favorites/players/{JOKIC}", headers=unverified_user.h).status_code == 200


def test_favorites_and_personal_insights(verified_user):
    client.post(f"{API}/auth/session", headers=verified_user.h)
    assert client.put(f"{API}/me/favorites/teams/{BOS}", headers=verified_user.h).status_code == 200
    r = client.put(f"{API}/me/favorites/players/{CURRY}", headers=verified_user.h)
    assert r.json()["player_ids"] == [CURRY] and r.json()["players"][0]["name"] == "Stephen Curry"
    # idempotent add
    assert client.put(f"{API}/me/favorites/players/{CURRY}", headers=verified_user.h).json()["player_ids"] == [CURRY]
    assert client.put(f"{API}/me/favorites/players/1", headers=verified_user.h).status_code == 404
    feed = client.get(f"{API}/me/insights", params={"season": "2024-25"}, headers=verified_user.h).json()
    assert {(g["entity_type"], g["entity_id"]) for g in feed["groups"]} == {("team", BOS), ("player", CURRY)}
    for g in feed["groups"]:
        for i in g["insights"]:
            assert i["evidence"]
    r = client.delete(f"{API}/me/favorites/teams/{BOS}", headers=verified_user.h)
    assert r.json()["team_ids"] == []


def test_saved_comparisons_are_isolated_between_users(verified_user, other_user):
    for u in (verified_user, other_user):
        client.post(f"{API}/auth/session", headers=u.h)
    r = client.post(f"{API}/me/comparisons", json={"name": "MVP race", "season": "2024-25", "player_ids": [JOKIC, CURRY]},
                    headers=verified_user.h)
    assert r.status_code == 201
    cid = r.json()["id"]
    assert [p["name"] for p in r.json()["players"]] == ["Nikola Jokić", "Stephen Curry"]

    # owner can read it; the other user cannot see, read or delete it
    assert client.get(f"{API}/me/comparisons/{cid}", headers=verified_user.h).status_code == 200
    assert client.get(f"{API}/me/comparisons", headers=other_user.h).json()["items"] == []
    r = client.get(f"{API}/me/comparisons/{cid}", headers=other_user.h)
    assert r.status_code == 404 and r.json()["error"]["code"] == "comparison_not_found"
    assert client.delete(f"{API}/me/comparisons/{cid}", headers=other_user.h).status_code == 404
    assert client.get(f"{API}/me/comparisons/{cid}", headers=verified_user.h).status_code == 200

    # invalid comparisons
    assert client.post(f"{API}/me/comparisons", json={"name": "x", "season": "2024-25", "player_ids": [JOKIC, 1]},
                       headers=verified_user.h).status_code == 404
    assert client.post(f"{API}/me/comparisons", json={"name": "x", "season": "2024-25", "player_ids": [JOKIC, JOKIC]},
                       headers=verified_user.h).status_code == 422

    assert client.delete(f"{API}/me/comparisons/{cid}", headers=verified_user.h).status_code == 204
    assert client.get(f"{API}/me/comparisons", headers=verified_user.h).json()["total"] == 0


def test_sign_out_everywhere_revokes_existing_tokens(verified_user):
    client.post(f"{API}/auth/session", headers=verified_user.h)
    old = verified_user.h
    time.sleep(1.1)  # Firebase revocation has 1-second granularity
    assert client.post(f"{API}/me/revoke-sessions", headers=old).status_code == 200
    r = client.get(f"{API}/me", headers=old)
    assert r.status_code == 401 and r.json()["error"]["code"] == "token_revoked"
    time.sleep(1.1)
    verified_user.token = verified_user.sign_in()  # a fresh sign-in works again
    assert client.get(f"{API}/me", headers=verified_user.h).status_code == 200


def test_account_deletion_removes_auth_user_and_data(verified_user):
    client.post(f"{API}/auth/session", headers=verified_user.h)
    client.post(f"{API}/me/comparisons", json={"name": "x", "season": "2024-25", "player_ids": [JOKIC, CURRY]},
                headers=verified_user.h)
    r = client.delete(f"{API}/me", headers=verified_user.h)  # just signed in -> recent login
    assert r.status_code == 200 and r.json()["documents_deleted"] == 2
    assert not get_db().collection("users").document(verified_user.uid).get().exists
    with pytest.raises(auth.UserNotFoundError):
        auth.get_user(verified_user.uid, app=get_app())


def test_analytics_api_requires_a_real_signed_in_account(verified_user, unverified_user):
    assert client.get(f"{API}/players").status_code == 401
    r = client.get(f"{API}/players", headers=verified_user.h)
    assert r.status_code == 200 and r.json()["total"] > 0
    assert r.headers["cache-control"].startswith("private") and r.headers["vary"] == "Authorization"
    # Access needs a signed-in account; email verification gates only personal features.
    assert client.get(f"{API}/dashboard/summary", headers=unverified_user.h).status_code == 200


def test_revoked_sessions_lose_analytics_access(verified_user):
    old = verified_user.h
    assert client.get(f"{API}/ml/models", headers=old).status_code == 200
    time.sleep(1.1)
    assert client.post(f"{API}/me/revoke-sessions", headers=old).status_code == 200
    clear_session_cache()  # otherwise takes effect within SESSION_CACHE_SECONDS (60 s)
    r = client.get(f"{API}/ml/models", headers=old)
    assert r.status_code == 401 and r.json()["error"]["code"] == "token_revoked"
