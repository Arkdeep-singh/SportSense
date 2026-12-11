from ..core.errors import NotFoundError
from ..repositories.firestore_repo import FirestoreRepo
from .common import player_row, safe_div, team_row

THREE_POINT_ZONES = {"Above the Break 3", "Left Corner 3", "Right Corner 3", "Backcourt"}


def _doc_id(entity: str, entity_id: int | None, season: str) -> str:
    return f"league_{season}" if entity == "league" else f"{entity}_{entity_id}_{season}"


def profile(repo: FirestoreRepo, entity: str, entity_id: int | None, season: str) -> dict:
    if entity == "player":
        player_row(repo, season, entity_id)
    elif entity == "team":
        team_row(repo, season, entity_id)
    doc = repo.get("shot_zones", _doc_id(entity, entity_id, season))
    if doc is None:
        raise NotFoundError(f"No shot data for {entity} {entity_id or ''} in {season}".replace("  ", " "),
                            code="shot_data_not_found")
    return doc


def zones(repo: FirestoreRepo, entity: str, entity_id: int | None, season: str) -> dict:
    doc = profile(repo, entity, entity_id, season)
    out = []
    for z in doc["zones_basic"]:
        value = 3 if z["zone"] in THREE_POINT_ZONES else 2
        out.append({
            **z,
            "fg_pct_diff": round(z["fg_pct"] - z["league_fg_pct"], 4)
            if z["fg_pct"] is not None and z["league_fg_pct"] is not None else None,
            "freq_diff": round(z["freq"] - z["league_freq"], 4) if z["league_freq"] is not None else None,
            "points_per_shot": round(value * z["fg_pct"], 3) if z["fg_pct"] is not None else None,
            "league_points_per_shot": round(value * z["league_fg_pct"], 3) if z["league_fg_pct"] is not None else None,
        })
    out.sort(key=lambda z: -z["fga"])
    return {"entity_type": doc["entity_type"], "entity_id": doc["entity_id"], "name": doc["name"],
            "season": season, "total_fga": doc["totals"]["fga"], "zones": out}


def distance(repo: FirestoreRepo, entity: str, entity_id: int | None, season: str) -> dict:
    doc = profile(repo, entity, entity_id, season)
    league = doc if entity == "league" else profile(repo, "league", None, season)
    lg = {b["ft"]: b for b in league["distance"]}
    lg_total = league["totals"]["fga"]
    total = doc["totals"]["fga"]
    bins = []
    for b in doc["distance"]:
        l = lg.get(b["ft"])
        bins.append({
            "ft": b["ft"], "label": "40+ ft" if b["ft"] >= 40 else f"{b['ft']}-{b['ft'] + 1} ft",
            "fga": b["fga"], "fgm": b["fgm"], "fg_pct": safe_div(b["fgm"], b["fga"]),
            "freq": round(b["fga"] / total, 4),
            "league_fg_pct": safe_div(l["fgm"], l["fga"]) if l else None,
            "league_freq": round(l["fga"] / lg_total, 4) if l else None,
        })
    return {"entity_type": doc["entity_type"], "entity_id": doc["entity_id"], "name": doc["name"],
            "season": season, "avg_distance_ft": doc["totals"]["avg_distance_ft"], "bins": bins}
