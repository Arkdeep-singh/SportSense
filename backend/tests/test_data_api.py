"""Integration tests: read seeded Firestore data through the API (needs backend/.env credentials)."""

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app

pytestmark = pytest.mark.skipif(
    not get_settings().google_application_credentials, reason="Firestore credentials not configured"
)
client = TestClient(app)
CURRY, GSW = 201939, 1610612744


def test_dataset_meta_has_sources_and_counts():
    body = client.get("/api/v1/meta/dataset").json()
    assert body["seasons"] == ["2022-23", "2023-24", "2024-25"]
    assert body["sources"][0]["endpoints"]
    assert body["collection_counts"]["teams"] == 30
    assert body["validation"]["ok"] is True


def test_teams_list_and_detail():
    teams = client.get("/api/v1/teams").json()
    assert len(teams) == 30 and all(t["conference"] in ("East", "West") for t in teams)
    detail = client.get(f"/api/v1/teams/{GSW}", params={"season": "2024-25"}).json()
    assert detail["team"]["abbreviation"] == "GSW"
    rec = detail["season"]["record"]
    assert rec["wins"] + rec["losses"] == 82


def test_player_profile_season_and_gamelog():
    player = client.get(f"/api/v1/players/{CURRY}").json()
    assert player["name"] == "Stephen Curry" and "2024-25" in player["seasons"]
    season = client.get(f"/api/v1/players/{CURRY}/season", params={"season": "2024-25"}).json()
    log = client.get(f"/api/v1/players/{CURRY}/gamelog", params={"season": "2024-25"}).json()
    assert season["gp"] == log["gp"] == len(log["games"])
    assert sum(g["pts"] for g in log["games"]) == season["totals"]["pts"]


def test_game_detail_is_consistent():
    game = client.get("/api/v1/games/0022400001").json()
    assert {game["home"]["wl"], game["away"]["wl"]} == {"W", "L"}
    for side in ("home", "away"):
        team_id = game[side]["team_id"]
        assert sum(p["pts"] for p in game["players"] if p["team_id"] == team_id) == game[side]["pts"]


def test_shot_data_matches_season_fga():
    shots = client.get(f"/api/v1/shots/players/{CURRY}", params={"season": "2024-25"}).json()
    season = client.get(f"/api/v1/players/{CURRY}/season", params={"season": "2024-25"}).json()
    assert shots["totals"]["fga"] == season["totals"]["fga"]
    assert sum(z["fga"] for z in shots["zones_basic"]) == shots["totals"]["fga"]
    league = client.get("/api/v1/shots/league", params={"season": "2024-25"}).json()
    assert league["entity_type"] == "league" and league["grid"]


def test_missing_and_invalid_requests():
    assert client.get("/api/v1/players/1").status_code == 404
    assert client.get(f"/api/v1/players/{CURRY}/season", params={"season": "2019"}).status_code == 422
