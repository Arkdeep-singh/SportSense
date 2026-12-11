"""The only analytics data available without signing in: the landing page's live teaser.

Everything here is a small, fixed summary (dataset size, the top five scorers of the latest season and
the models' headline test error). All detailed analytics require a signed-in account.
"""

from fastapi import APIRouter

from ..schemas.analytics import PublicOverview
from ..schemas.common import ERROR_RESPONSES
from ..services import dashboard, ml
from ..services.common import available_seasons, dataset_meta, default_season
from .deps import Repo

router = APIRouter(prefix="/public", tags=["public"], responses=ERROR_RESPONSES)

TEASER_LEADERS = 5


@router.get("/overview", response_model=PublicOverview, summary="Landing-page summary (public, no sign-in)")
def overview(repo: Repo) -> dict:
    meta = dataset_meta(repo)
    season = default_season(repo)
    counts = meta.get("collection_counts", {})
    shots = next((e["rows"] for s in meta.get("sources", []) for e in s.get("endpoints", [])
                  if e.get("endpoint") == "ShotChartDetail"), None)
    status = ml.status(repo)
    models = [{
        "target": m["target"], "target_label": m["target_label"], "mae": m["metrics"]["mae"],
        "mae_improvement_vs_best_baseline_pct": m["mae_improvement_vs_best_baseline_pct"],
    } for m in status["models"]]
    first = status["models"][0] if status["models"] else None
    return {
        "dataset": {
            "league": meta["league"], "season_type": meta["season_type"], "seasons": available_seasons(repo),
            "games": counts.get("games"), "players": counts.get("players"), "teams": counts.get("teams"),
            "shots_charted": shots,
        },
        "scoring_leaders": dashboard.leaders(repo, season, "pts", TEASER_LEADERS),
        "models": {
            "status": status["status"], "message": status["message"], "models": models,
            "train_seasons": first["train_seasons"] if first else [],
            "test_season": first["test_season"] if first else None,
        },
    }
