"""Integration: shots, insights, ML foundation, HTTP behaviour."""

import pytest

from tests.conftest import API, CURRY, GSW, JOKIC, OKC, requires_firestore

pytestmark = requires_firestore


def test_player_shot_chart_matches_season_fga(get):
    _, shots = get(f"/shots/players/{CURRY}", season="2023-24")
    _, season = get(f"/players/{CURRY}/season", season="2023-24")
    assert shots["season"] == "2023-24"
    assert shots["totals"]["fga"] == season["totals"]["fga"]
    assert shots["totals"]["fg3a"] == season["totals"]["fg3a"]
    assert sum(z["fga"] for z in shots["zones_basic"]) == shots["totals"]["fga"]
    assert sum(c["a"] for c in shots["grid"]) == shots["totals"]["fga"] - shots["totals"]["grid_excluded_fga"]


def test_zones_and_distance(get):
    _, z = get(f"/shots/players/{CURRY}/zones")
    for zone in z["zones"]:
        if zone["fg_pct"] is not None and zone["league_fg_pct"] is not None:
            assert zone["fg_pct_diff"] == round(zone["fg_pct"] - zone["league_fg_pct"], 4)
    _, d = get(f"/shots/teams/{GSW}/distance")
    assert abs(sum(b["freq"] for b in d["bins"]) - 1) < 0.01
    assert all(b["fgm"] <= b["fga"] for b in d["bins"])


def test_league_shots_total_equals_all_teams(get):
    _, league = get("/shots/league", season="2024-25")
    assert league["entity_type"] == "league" and league["totals"]["fga"] == 219527   # official NBA FGA
    _, lz = get("/shots/league/zones")
    assert all(z["fg_pct_diff"] == 0 for z in lz["zones"] if z["fg_pct"] is not None)


def test_shot_errors(get):
    assert get("/shots/players/1")[1]["error"]["code"] == "player_not_found"
    assert get("/shots/teams/1")[1]["error"]["code"] == "team_not_found"
    assert get("/shots/league", season="1999-00")[0] == 404


@pytest.mark.parametrize("path", [f"/insights/players/{JOKIC}", f"/insights/teams/{OKC}", "/insights/league"])
def test_insights_have_evidence(get, path):
    s, b = get(path)
    assert s == 200 and b["method"] and b["insights"]
    for i in b["insights"]:
        assert i["evidence"], i["id"]
        assert i["statement"] and i["direction"] in ("positive", "negative", "neutral")


def test_player_insight_values_match_source(get):
    _, ins = get(f"/insights/players/{JOKIC}")
    _, adv = get(f"/players/{JOKIC}/advanced")
    for i in ins["insights"]:
        if i["category"] == "percentile":
            p = adv["percentiles"][i["metric"]]
            assert i["value"] == p["value"] and i["evidence"]["percentile"] == p["percentile"]


def test_ml_foundation_never_fabricates(get):
    s, m = get("/ml/models")
    assert s == 200
    if m["models_available"] == 0:
        assert m["status"] == "not_trained" and m["models"] == []
        s, b = get(f"/ml/predictions/{CURRY}")
        assert s == 404 and b["error"]["code"] == "prediction_not_available"
    assert get("/ml/predictions/1")[1]["error"]["code"] == "player_not_found"
    assert get("/ml/models/unknown-model")[1]["error"]["code"] == "model_not_found"


def test_http_cache_headers(client):
    # Signed-in analytics: browser-cacheable only, never by shared caches.
    teams = client.get(f"{API}/teams").headers
    assert teams["cache-control"].startswith("private, max-age=") and teams["vary"] == "Authorization"
    assert client.get(f"{API}/seasons").headers["cache-control"].startswith("public, max-age=")
    assert "cache-control" not in client.get(f"{API}/health").headers
    assert "cache-control" not in client.get(f"{API}/players/1").headers   # errors are not cached


def test_cors(client):
    ok = client.options(f"{API}/teams", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    bad = client.get(f"{API}/teams", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in bad.headers


def test_cache_limits_firestore_reads(client, repo):
    client.get(f"{API}/dashboard/summary")
    before = repo.firestore_reads
    for _ in range(5):
        client.get(f"{API}/dashboard/summary")
        client.get(f"{API}/players", params={"page": 2})
        client.get(f"{API}/compare/players", params={"ids": f"{JOKIC},{CURRY}"})
    assert repo.firestore_reads == before
