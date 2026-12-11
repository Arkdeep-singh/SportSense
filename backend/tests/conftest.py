import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.security import AuthUser, require_signed_in
from app.main import app
from app.repositories.firestore_repo import get_repo

HAS_FIRESTORE = bool(get_settings().google_application_credentials)
requires_firestore = pytest.mark.skipif(not HAS_FIRESTORE, reason="Firestore credentials not configured")

API = "/api/v1"
CURRY, JOKIC, SGA = 201939, 203999, 1628983
GSW, BOS, OKC, MIA = 1610612744, 1610612738, 1610612760, 1610612748


# Analytics routes require a signed-in account. Data tests run as this stand-in identity; tests marked
# `real_auth` exercise the real gate instead (see test_api_auth_gate.py and test_auth_integration.py).
TEST_USER = AuthUser(uid="pytest-user", email="pytest@example.com", email_verified=True, name="pytest",
                     auth_time=0, issued_at=0)


def pytest_configure(config):
    config.addinivalue_line("markers", "real_auth: run without the signed-in test identity override")


@pytest.fixture(autouse=True)
def signed_in_identity(request):
    if request.node.get_closest_marker("real_auth"):
        app.dependency_overrides.pop(require_signed_in, None)
        yield
        return
    app.dependency_overrides[require_signed_in] = lambda: TEST_USER
    yield
    app.dependency_overrides.pop(require_signed_in, None)


@pytest.fixture(scope="session")
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture(scope="session")
def get(client):
    """GET helper returning (status, json)."""
    def _get(path: str, **params):
        r = client.get(API + path, params=params or None)
        return r.status_code, r.json()
    return _get


@pytest.fixture(scope="session")
def repo():
    return get_repo()
