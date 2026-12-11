import logging

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from .core.config import get_settings
from .core.errors import register_error_handlers
from .core.security import require_signed_in
from .routers import compare, dashboard, games, health, insights, me, meta, ml, players, public, shots, teams
from .schemas.common import SIGNED_IN_RESPONSES

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

settings = get_settings()

TAGS = [
    {"name": "dashboard", "description": "League summary, leaders, averages and standings."},
    {"name": "players", "description": "Player listing, search, profiles, season stats, game logs, trends."},
    {"name": "teams", "description": "Teams, standings, offensive/defensive ranks, game history."},
    {"name": "matches", "description": "Match listing and detail (box scores, four factors, quarter shooting)."},
    {"name": "comparison", "description": "Side-by-side player comparison with league percentiles."},
    {"name": "shots", "description": "Shot charts, zones and distance profiles for players, teams and league."},
    {"name": "insights", "description": "Rule-based statistical insights; every insight includes its evidence."},
    {"name": "machine learning", "description": "Model metadata and predictions (populated by the ML pipeline)."},
    {"name": "meta", "description": "Seasons (public), dataset provenance and cache statistics (sign-in required)."},
    {"name": "public", "description": "The only analytics available without signing in: the landing-page summary."},
    {"name": "account", "description": "Firebase-authenticated endpoints (Bearer ID token). The user is always the token holder; responses are never cached."},
    {"name": "system", "description": "Health check."},
]

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Basketball analytics API over NBA regular-season data (2022-23 to 2024-25) stored in "
                "Firebase Firestore. Data source: NBA Stats via nba_api; see GET /api/v1/meta/dataset.\n\n"
                "**Authentication:** every analytics endpoint requires a signed-in SportSense account: send the "
                "Firebase ID token as `Authorization: Bearer <token>`. Public without sign-in: /health, /seasons "
                "and /public/overview.",
    openapi_tags=TAGS,
)

register_error_handlers(app)

app.add_middleware(GZipMiddleware, minimum_size=1024)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,  # auth uses Bearer ID tokens, not cookies
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
    max_age=600,
)

API_PREFIX = "/api/v1"
NO_HTTP_CACHE = (f"{API_PREFIX}/health", f"{API_PREFIX}/system/")
PRIVATE_PREFIXES = (f"{API_PREFIX}/me/", f"{API_PREFIX}/auth/")
PUBLIC_PATHS = (f"{API_PREFIX}/seasons", f"{API_PREFIX}/public/")


@app.middleware("http")
async def http_cache_headers(request: Request, call_next):
    """Cache policy by audience.

    - Personal data (/me, /auth): never stored anywhere.
    - Public endpoints (/seasons, /public/*): shared caches may store them.
    - Analytics (sign-in required): the browser may reuse a response briefly, but shared caches
      (CDNs, proxies) must not, so a cached copy is never served to someone who is not signed in.
    """
    response = await call_next(request)
    path = request.url.path
    if path == f"{API_PREFIX}/me" or path.startswith(PRIVATE_PREFIXES):
        # Personal data: never stored by browsers, proxies or CDNs.
        response.headers["Cache-Control"] = "private, no-store"
        response.headers["Vary"] = "Authorization"
        return response
    if (request.method == "GET" and response.status_code == 200 and path.startswith(API_PREFIX)
            and not path.startswith(NO_HTTP_CACHE) and "cache-control" not in response.headers):
        if path.startswith(PUBLIC_PATHS):
            response.headers["Cache-Control"] = f"public, max-age={settings.http_cache_max_age}"
        else:
            response.headers["Cache-Control"] = f"private, max-age={settings.http_cache_max_age}"
            response.headers["Vary"] = "Authorization"
    return response


# Public: health, seasons (meta gates its other routes itself), the landing summary, and the account
# router (which enforces its own, stricter token checks).
for r in (health, meta, public, me):
    app.include_router(r.router, prefix=API_PREFIX)

# Analytics: every route requires a signed-in account.
for r in (dashboard, players, teams, games, compare, shots, insights, ml):
    app.include_router(r.router, prefix=API_PREFIX, dependencies=[Depends(require_signed_in)],
                       responses=SIGNED_IN_RESPONSES)
