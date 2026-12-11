"""Business logic for authenticated users. Every function receives the verified AuthUser; the uid is
never taken from request input. Referenced players/teams/seasons are validated against the dataset."""

import logging

from firebase_admin import auth

from ..core.errors import AppError, ConflictError, DataUnavailableError, NotFoundError
from ..core.firebase import get_app
from ..core.security import AuthUser
from ..repositories.firestore_repo import FirestoreRepo
from ..repositories.users_repo import UsersRepo
from . import insights as insights_svc
from .common import available_seasons, default_season, players_directory, players_index

log = logging.getLogger(__name__)

MAX_FAVORITE_TEAMS = 30
MAX_FAVORITE_PLAYERS = 50
MAX_SAVED_COMPARISONS = 50
FEED_MAX_TEAMS = 5
FEED_MAX_PLAYERS = 10
FEED_PER_ENTITY = 3


def _public(doc: dict) -> dict:
    return {
        "uid": doc["uid"], "email": doc.get("email"), "display_name": doc.get("display_name"),
        "email_verified": bool(doc.get("email_verified")),
        "favorite_team_ids": list(doc.get("favorite_team_ids") or []),
        "favorite_player_ids": list(doc.get("favorite_player_ids") or []),
        "default_season": doc.get("default_season"),
        "created_at": doc.get("created_at"), "updated_at": doc.get("updated_at"),
        "last_login_at": doc.get("last_login_at"),
    }


def _require_profile(users: UsersRepo, uid: str) -> dict:
    doc = users.get(uid)
    if doc is None:
        raise NotFoundError("Profile not found. Sign in again to create it.", code="profile_not_found")
    return doc


# ------------------------------------------------------------------ session & profile
def start_session(users: UsersRepo, data: FirestoreRepo, user: AuthUser, display_name: str | None) -> dict:
    """Create the profile on first sign-in; afterwards mirror email/verification from the token."""
    fallback = (user.email or "").split("@")[0][:50] or "Player"
    doc = users.create_or_touch(
        user.uid,
        on_create={
            "uid": user.uid, "email": user.email, "email_verified": user.email_verified,
            "display_name": display_name or user.name or fallback,
            "favorite_team_ids": [], "favorite_player_ids": [], "default_season": default_season(data),
        },
        on_existing={"email": user.email, "email_verified": user.email_verified},
    )
    return _public(doc)


def get_profile(users: UsersRepo, user: AuthUser) -> dict:
    return _public(_require_profile(users, user.uid))


def update_profile(users: UsersRepo, data: FirestoreRepo, user: AuthUser, display_name: str | None,
                   season: str | None) -> dict:
    _require_profile(users, user.uid)
    fields: dict = {}
    if display_name is not None:
        fields["display_name"] = display_name
    if season is not None:
        if season not in available_seasons(data):
            raise NotFoundError(f"Season {season} is not in the dataset", code="season_not_found",
                                details={"available_seasons": available_seasons(data)})
        fields["default_season"] = season
    if not fields:
        return _public(_require_profile(users, user.uid))
    return _public(users.update(user.uid, fields))


def revoke_sessions(user: AuthUser) -> dict:
    try:
        auth.revoke_refresh_tokens(user.uid, app=get_app())
    except Exception as exc:  # noqa: BLE001
        raise DataUnavailableError("Could not sign out other sessions right now.", code="auth_unavailable") from exc
    return {"revoked": True, "message": "All sessions, including this one, have been signed out."}


def delete_account(users: UsersRepo, user: AuthUser) -> dict:
    deleted = users.delete_all(user.uid)
    try:
        auth.delete_user(user.uid, app=get_app())
    except auth.UserNotFoundError:
        pass
    except Exception as exc:  # noqa: BLE001
        raise DataUnavailableError("Profile data was deleted but the sign-in account could not be removed. "
                                   "Please try again.", code="auth_unavailable") from exc
    return {"deleted": True, "documents_deleted": deleted}


# ------------------------------------------------------------------ favourites
def _teams_by_id(data: FirestoreRepo) -> dict[int, dict]:
    return {t["team_id"]: t for t in data.list_all("teams")}


def _players_by_id(data: FirestoreRepo) -> dict[int, dict]:
    return data.cache.get_or_compute("dir_by_id", lambda: {p["player_id"]: p for p in players_directory(data)})


def favorites(users: UsersRepo, data: FirestoreRepo, user: AuthUser, doc: dict | None = None) -> dict:
    doc = doc or _require_profile(users, user.uid)
    teams, players = _teams_by_id(data), _players_by_id(data)
    team_ids = [t for t in doc.get("favorite_team_ids") or [] if t in teams]
    player_ids = [p for p in doc.get("favorite_player_ids") or [] if p in players]
    return {
        "team_ids": team_ids, "player_ids": player_ids,
        "teams": [{k: teams[t][k] for k in ("team_id", "abbreviation", "name")} for t in team_ids],
        "players": [{k: players[p].get(k) for k in ("player_id", "name", "position", "last_team")} for p in player_ids],
        "limits": {"teams": MAX_FAVORITE_TEAMS, "players": MAX_FAVORITE_PLAYERS},
    }


def set_favorite(users: UsersRepo, data: FirestoreRepo, user: AuthUser, kind: str, entity_id: int, add: bool) -> dict:
    doc = _require_profile(users, user.uid)
    if kind == "team":
        if entity_id not in _teams_by_id(data):
            raise NotFoundError(f"Team {entity_id} not found", code="team_not_found")
        field, limit = "favorite_team_ids", MAX_FAVORITE_TEAMS
    else:
        if entity_id not in _players_by_id(data):
            raise NotFoundError(f"Player {entity_id} not found", code="player_not_found")
        field, limit = "favorite_player_ids", MAX_FAVORITE_PLAYERS
    current = doc.get(field) or []
    if add and entity_id not in current and len(current) >= limit:
        raise ConflictError(f"You can save up to {limit} favourite {kind}s.", code="favorites_limit")
    doc = users.array_add(user.uid, field, entity_id) if add else users.array_remove(user.uid, field, entity_id)
    return favorites(users, data, user, doc)


# ------------------------------------------------------------------ saved comparisons
def _comparison_out(c: dict, data: FirestoreRepo) -> dict:
    players = _players_by_id(data)
    return {
        "id": c["id"], "name": c["name"], "season": c["season"], "player_ids": c["player_ids"],
        "players": [{"player_id": p, "name": players.get(p, {}).get("name", f"Player {p}")} for p in c["player_ids"]],
        "created_at": c.get("created_at"),
    }


def list_comparisons(users: UsersRepo, data: FirestoreRepo, user: AuthUser) -> dict:
    items = users.list_comparisons(user.uid, MAX_SAVED_COMPARISONS)
    # defence in depth: the path is already scoped to uid; also check the stored owner
    items = [c for c in items if c.get("uid") == user.uid]
    return {"items": [_comparison_out(c, data) for c in items], "total": len(items), "limit": MAX_SAVED_COMPARISONS}


def get_comparison(users: UsersRepo, data: FirestoreRepo, user: AuthUser, comparison_id: str) -> dict:
    c = users.get_comparison(user.uid, comparison_id)
    if c is None or c.get("uid") != user.uid:
        raise NotFoundError("Saved comparison not found", code="comparison_not_found")
    return _comparison_out(c, data)


def create_comparison(users: UsersRepo, data: FirestoreRepo, user: AuthUser, name: str, season: str,
                      player_ids: list[int]) -> dict:
    _require_profile(users, user.uid)
    if len(set(player_ids)) != len(player_ids):
        raise AppError("Player ids must be unique", code="validation_error", status_code=422)
    if season not in available_seasons(data):
        raise NotFoundError(f"Season {season} is not in the dataset", code="season_not_found")
    in_season = {r["player_id"] for r in players_index(data, season)}
    missing = [p for p in player_ids if p not in in_season]
    if missing:
        raise NotFoundError(f"No {season} data for player(s) {missing}", code="player_season_not_found",
                            details={"missing_player_ids": missing})
    if users.count_comparisons(user.uid) >= MAX_SAVED_COMPARISONS:
        raise ConflictError(f"You can save up to {MAX_SAVED_COMPARISONS} comparisons.", code="comparisons_limit")
    c = users.create_comparison(user.uid, {"name": name, "season": season, "player_ids": player_ids})
    return _comparison_out(c, data)


def delete_comparison(users: UsersRepo, user: AuthUser, comparison_id: str) -> None:
    c = users.get_comparison(user.uid, comparison_id)
    if c is None or c.get("uid") != user.uid:
        raise NotFoundError("Saved comparison not found", code="comparison_not_found")
    users.delete_comparison(user.uid, comparison_id)


# ------------------------------------------------------------------ personalised insights
def personal_insights(users: UsersRepo, data: FirestoreRepo, user: AuthUser, season: str) -> dict:
    fav = favorites(users, data, user)
    groups = []
    for t in fav["teams"][:FEED_MAX_TEAMS]:
        r = insights_svc.team_insights(data, t["team_id"], season)
        groups.append({"entity_type": "team", "entity_id": t["team_id"], "name": t["name"],
                       "insights": r["insights"][:FEED_PER_ENTITY]})
    for p in fav["players"][:FEED_MAX_PLAYERS]:
        try:
            r = insights_svc.player_insights(data, p["player_id"], season)
            groups.append({"entity_type": "player", "entity_id": p["player_id"], "name": p["name"],
                           "insights": r["insights"][:FEED_PER_ENTITY]})
        except NotFoundError as exc:  # favourite player did not play this season
            groups.append({"entity_type": "player", "entity_id": p["player_id"], "name": p["name"],
                           "insights": [], "unavailable_reason": exc.message})
    return {
        "season": season, "groups": groups,
        "method": f"Top {FEED_PER_ENTITY} backend insights for up to {FEED_MAX_TEAMS} favourite teams and "
                  f"{FEED_MAX_PLAYERS} favourite players, using the same rules as the public insights pages.",
    }

