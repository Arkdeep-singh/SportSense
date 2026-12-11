from typing import Any

from fastapi import APIRouter, Depends

from ..schemas.analytics import CacheStats, SeasonsResponse
from ..core.security import require_signed_in
from ..schemas.common import ERROR_RESPONSES, SIGNED_IN_RESPONSES
from ..services.common import available_seasons, dataset_meta, default_season
from .deps import Repo

router = APIRouter(tags=["meta"], responses=ERROR_RESPONSES)


@router.get("/seasons", response_model=SeasonsResponse, summary="Seasons available (season selector). Public.")
def seasons(repo: Repo) -> dict:
    meta = dataset_meta(repo)
    return {"seasons": available_seasons(repo), "default_season": default_season(repo),
            "season_type": meta["season_type"]}


@router.get("/meta/dataset", summary="Dataset provenance, sources, validation summary and limitations",
            dependencies=[Depends(require_signed_in)], responses=SIGNED_IN_RESPONSES)
def dataset(repo: Repo) -> dict[str, Any]:
    return dataset_meta(repo)


@router.get("/system/cache", response_model=CacheStats, summary="Firestore read counter and cache statistics",
            dependencies=[Depends(require_signed_in)], responses=SIGNED_IN_RESPONSES)
def cache_stats(repo: Repo) -> dict:
    return repo.stats()
