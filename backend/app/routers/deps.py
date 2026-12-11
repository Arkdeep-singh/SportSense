"""Shared request dependencies: repository, validated season, pagination."""

from typing import Annotated

from fastapi import Depends, Query

from ..repositories.firestore_repo import FirestoreRepo, get_repo
from ..services.common import resolve_season

Repo = Annotated[FirestoreRepo, Depends(get_repo)]


def _season(repo: Repo,
            season: Annotated[str | None, Query(pattern=r"^\d{4}-\d{2}$", examples=["2024-25"],
                                                description="Season, e.g. 2024-25. Defaults to the latest.")] = None
            ) -> str:
    return resolve_season(repo, season)


Season = Annotated[str, Depends(_season)]
PageNo = Annotated[int, Query(ge=1, le=10_000, description="1-based page number")]
PageSize = Annotated[int, Query(ge=1, le=100, description="Items per page (max 100)")]
Order = Annotated[str, Query(pattern="^(asc|desc)$")]
