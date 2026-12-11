"""Integration: teams, standings, matches, dashboard."""

from tests.conftest import BOS, GSW, MIA, OKC, requires_firestore

pytestmark = requires_firestore


def test_standings(get):
    _, st = get("/teams/standings", season="2023-24")
    assert len(st["east"]) == len(st["west"]) == 15
    assert st["east"][0]["abbreviation"] == "BOS" and (st["east"][0]["wins"], st["east"][0]["losses"]) == (64, 18)
    assert [r["conference_rank"] for r in st["west"]] == list(range(1, 16))
    _, st25 = get("/teams/standings", season="2024-25")
    assert (st25["west"][0]["abbreviation"], st25["west"][0]["wins"]) == ("OKC", 68)


def test_team_profile_and_roster(get):
    s, t = get(f"/teams/{BOS}")
    assert s == 200 and t["team"]["abbreviation"] == "BOS" and t["season"]["season"] == "2024-25"
    assert t["roster"] and all(p["team_id"] == BOS for p in t["roster"])
    assert get("/teams/123")[1]["error"]["code"] == "team_not_found"


def test_offense_defense_ranks_are_correct(get, repo):
    teams = repo.get_index("teams_2024-25")
    _, off = get(f"/teams/{BOS}/offense")
    my = next(t for t in teams if t["team_id"] == BOS)["advanced"]["off_rating"]
    assert off["metrics"]["off_rating"]["rank"] == 1 + sum(t["advanced"]["off_rating"] > my for t in teams)
    _, de = get(f"/teams/{OKC}/defense")
    assert de["metrics"]["def_rating"]["rank"] == 1          # OKC: best defensive rating 2024-25
    for m in list(off["metrics"].values()) + list(de["metrics"].values()):
        assert 1 <= m["rank"] <= 30


def test_team_game_history(get):
    _, page = get(f"/teams/{GSW}/games", page_size=100)
    _, t = get(f"/teams/{GSW}")
    assert page["total"] == 82
    wins = sum(g["wl"] == "W" for g in page["items"])
    assert wins == t["season"]["record"]["wins"]
    _, w = get(f"/teams/{GSW}/games", result="W", page_size=100)
    assert w["total"] == wins and all(g["margin"] > 0 for g in w["items"])
    _, neutral = get(f"/teams/{MIA}/games", venue="neutral")
    assert neutral["total"] == 1 and neutral["items"][0]["home"] is None


def test_games_list_filters(get):
    _, g = get("/games", team="GSW", date_from="2025-01-01", date_to="2025-01-31", order="asc", page_size=50)
    assert g["items"] and all("2025-01-01" <= x["date"] <= "2025-01-31" for x in g["items"])
    assert all(GSW in (x["home"]["team_id"], x["away"]["team_id"]) for x in g["items"])
    assert [x["date"] for x in g["items"]] == sorted(x["date"] for x in g["items"])
    _, all_games = get("/games", page_size=1)
    assert all_games["total"] == 1230
    s, b = get("/games", date_from="2025-02-01", date_to="2025-01-01")
    assert s == 400 and b["error"]["code"] == "invalid_date_range"


def test_game_detail(get):
    s, g = get("/games/0022401229")                       # NBA Cup semifinal, Las Vegas
    assert s == 200 and g["neutral_site"] is True
    for side in ("home", "away"):
        tid = g[side]["team_id"]
        assert sum(p["pts"] for p in g["players"] if p["team_id"] == tid) == g[side]["pts"]
        box = g[side]["box"]
        assert g["four_factors"][side]["efg_pct"] == round((box["fgm"] + 0.5 * box["fg3m"]) / box["fga"], 4)
        if g["periods"]["matches_box_score"]:
            assert sum(p["fga"] for p in g["periods"][side]) == box["fga"]
            assert sum(p["fg_points"] for p in g["periods"][side]) == 2 * box["fgm"] + box["fg3m"]
    scores = [p["game_score"] for p in g["top_performers"]]
    assert scores == sorted(scores, reverse=True)
    assert {c["stat"] for c in g["comparison"]} >= {"pts", "reb", "ast", "fg_pct"}


def test_game_detail_errors(get):
    assert get("/games/abc")[0] == 422
    s, b = get("/games/0022499999")
    assert s == 404 and b["error"]["code"] == "game_not_found"


def test_game_with_shot_feed_discrepancy_is_flagged(get):
    _, g = get("/games/0022200271")
    assert g["periods"]["available"] is True and g["periods"]["matches_box_score"] is False


def test_dashboard_summary_and_leaders(get):
    s, d = get("/dashboard/summary", season="2024-25", limit=5)
    assert s == 200 and d["summary"]["games"] == 1230 and d["summary"]["teams"] == 30
    assert d["summary"]["best_record"]["abbreviation"] == "OKC"
    for stat, board in d["leaders"].items():
        vals = [x["value"] for x in board["leaders"]]
        assert vals == sorted(vals, reverse=True) and len(vals) == 5
        assert all(x["gp"] >= 58 for x in board["leaders"])
    assert d["leaders"]["pts"]["leaders"][0]["name"] == "Shai Gilgeous-Alexander"   # 2024-25 scoring title
    _, avg = get("/dashboard/league-averages", season="2024-25")
    assert avg["teams"] == 30 and avg["games"] == 1230 and 0.4 < avg["home_win_pct"] < 0.7
    assert get("/dashboard/leaders", stat="height")[0] == 422
