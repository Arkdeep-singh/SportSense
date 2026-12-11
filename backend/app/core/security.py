"""Firebase ID-token authentication for FastAPI.

The user identity (uid) comes ONLY from a verified Firebase ID token sent as
`Authorization: Bearer <token>`. No endpoint accepts a user id from the client.

Verification (Firebase Admin SDK `auth.verify_id_token`) checks the RS256 signature against Google's
public keys, issuer/audience for this project, expiry, and, with check_revoked=True, whether the
user's refresh tokens were revoked ("sign out of all devices") or the account was disabled.
"""

import hashlib
import logging
import threading
import time
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from firebase_admin import auth

from .errors import DataUnavailableError, ForbiddenError, UnauthorizedError
from .firebase import FirebaseNotConfigured, get_app

log = logging.getLogger(__name__)

_bearer = HTTPBearer(auto_error=False, description="Firebase ID token")

# A sensitive action (account deletion) needs a sign-in within this window.
RECENT_LOGIN_SECONDS = 5 * 60


@dataclass(frozen=True)
class AuthUser:
    uid: str
    email: str | None
    email_verified: bool
    name: str | None
    auth_time: int
    issued_at: int
    expires_at: int = 0


def verify_token(token: str) -> AuthUser:
    try:
        claims = auth.verify_id_token(token, app=get_app(), check_revoked=True, clock_skew_seconds=5)
    except auth.ExpiredIdTokenError as exc:
        raise UnauthorizedError("Your session has expired. Please sign in again.", code="token_expired") from exc
    except auth.RevokedIdTokenError as exc:
        raise UnauthorizedError("This session was signed out. Please sign in again.", code="token_revoked") from exc
    except auth.UserDisabledError as exc:
        raise ForbiddenError("This account has been disabled.", code="user_disabled") from exc
    except auth.CertificateFetchError as exc:
        raise DataUnavailableError("Could not verify credentials right now.", code="auth_unavailable") from exc
    except FirebaseNotConfigured as exc:
        raise DataUnavailableError("Authentication is not configured on the server.", code="auth_not_configured") from exc
    except (auth.InvalidIdTokenError, ValueError) as exc:
        raise UnauthorizedError("Invalid authentication token.", code="invalid_token") from exc
    except Exception as exc:  # noqa: BLE001: e.g. network error while checking revocation
        log.warning("Token verification failed unexpectedly: %s", type(exc).__name__)
        raise DataUnavailableError("Could not verify credentials right now.", code="auth_unavailable") from exc

    return AuthUser(
        uid=claims["uid"],
        email=claims.get("email"),
        email_verified=bool(claims.get("email_verified", False)),
        name=claims.get("name"),
        auth_time=int(claims.get("auth_time", 0)),
        issued_at=int(claims.get("iat", 0)),
        expires_at=int(claims.get("exp", 0)),
    )


# Analytics endpoints are hit several times per page view. A verified token is remembered for at most
# SESSION_CACHE_SECONDS (never past its own expiry) so each page does not repeat the revocation lookup
# against Firebase. Revoking sessions or disabling an account therefore takes effect for analytics
# within this window; account endpoints (/me, /auth) always verify fully.
SESSION_CACHE_SECONDS = 60
_SESSION_CACHE_MAX = 4096
_session_cache: dict[str, tuple[float, AuthUser]] = {}
_session_lock = threading.Lock()


def verify_token_cached(token: str) -> AuthUser:
    key = hashlib.sha256(token.encode("utf-8")).hexdigest()
    now = time.time()
    with _session_lock:
        hit = _session_cache.get(key)
    if hit and hit[0] > now:
        return hit[1]
    user = verify_token(token)  # raises on invalid / expired / revoked tokens (never cached)
    until = min(now + SESSION_CACHE_SECONDS, user.expires_at or now + SESSION_CACHE_SECONDS)
    with _session_lock:
        if len(_session_cache) >= _SESSION_CACHE_MAX:
            for k in [k for k, (exp, _) in _session_cache.items() if exp <= now]:
                del _session_cache[k]
            if len(_session_cache) >= _SESSION_CACHE_MAX:
                _session_cache.clear()
        _session_cache[key] = (until, user)
    return user


def clear_session_cache() -> None:
    with _session_lock:
        _session_cache.clear()


def get_current_user(
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> AuthUser:
    if creds is None or creds.scheme.lower() != "bearer" or not creds.credentials:
        raise UnauthorizedError("Sign in to use this feature.", code="auth_required")
    return verify_token(creds.credentials)


def require_signed_in(
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> AuthUser:
    """Gate for the analytics API: any signed-in SportSense account (valid Firebase ID token)."""
    if creds is None or creds.scheme.lower() != "bearer" or not creds.credentials:
        raise UnauthorizedError("Please sign in to access SportSense.", code="auth_required")
    return verify_token_cached(creds.credentials)


def require_verified_user(user: Annotated[AuthUser, Depends(get_current_user)]) -> AuthUser:
    if not user.email_verified:
        raise ForbiddenError("Verify your email address to use personalised features.", code="email_not_verified")
    return user


def require_recent_login(user: Annotated[AuthUser, Depends(get_current_user)]) -> AuthUser:
    if time.time() - user.auth_time > RECENT_LOGIN_SECONDS:
        raise ForbiddenError("Please confirm your password to continue.", code="recent_login_required")
    return user


CurrentUser = Annotated[AuthUser, Depends(get_current_user)]
SignedInUser = Annotated[AuthUser, Depends(require_signed_in)]
VerifiedUser = Annotated[AuthUser, Depends(require_verified_user)]
RecentUser = Annotated[AuthUser, Depends(require_recent_login)]
