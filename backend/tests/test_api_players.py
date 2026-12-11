"""Integration: players, season filtering, comparison (live Firestore data)."""

import math

from tests.conftest import BOS, CURRY, JOKIC, SGA, requires_firestore

pytestmark = requires_firestore


def test_seasons(get):
    s, b = get("/seasons")
    assert s == 200 and b["seasons"] == ["2022-23", "2023-24", "2024-25"] and b["default_season"] == "2024-25"


def test_season_filtering(get):
    _, s24 = get(f"/players/{CURRY}/season", season="2024-25")
    _, s23 = get(f"/players/{CURRY}/season", season="2023-24")
    _, default = get(f"/players/{CURRY}/season")
    assert (s24["season"], s23["season"]) == ("2024-25", "2023-24")
    assert default == s24
    assert s24["per_game"]["pts"] == 24.5 and s24["gp"] == 70          # published 2024-25 line
    assert s23["per_game"]["pts"] != s24["per_game"]["pts"]


def test_season_errors(get):
    s, b = get(f"/players/{CURRY}/season", season="2019-20")
    assert s == 404 and b["error"]["code"] == "season_not_found"
    assert b["error"]["details"]["available_seasons"]
    s, b = get(f"/players/{CURRY}/season", season="2024")
    assert s == 422 and b["error"]["code"] == "validation_error"


def test_player_season_matches_firestore_document(get, repo):
    """The index-backed endpoint must equal the canonical player_seasons document."""
    _, api = get(f"/players/{JOKIC}/season", season="2023-24")
    doc = repo.get("player_seasons", f"{JOKIC}_2023-24")
    for key in ("gp", "w", "l", "team_abbreviation", "totals", "per_game", "advanced"):
        assert api[key] == doc[key], key


def test_player_list_filters_sort_and_pagination(get):
    s, p1 = get("/players", team="bos", sort="pts", order="desc", page_size=5)
    assert s == 200 and all(i["team"] == "BOS" for i in p1["items"])
    pts = [i["pts"] for i in p1["items"]]
    assert pts == sorted(pts, reverse=True)
    _, p2 = get("/players", team="BOS", sort="pts", order="desc", page_size=5, page=2)
    assert p2["total"] == p1["total"] and p2["total_pages"] == math.ceil(p1["total"] / 5)
    assert not {i["player_id"] for i in p1["items"]} & {i["player_id"] for i in p2["items"]}
    assert p2["items"][0]["pts"] <= p1["items"][-1]["pts"]

    _, centers = get("/players", position="C", min_gp=60, page_size=100)
    assert centers["items"] and all("C" in i["position"].split("-") and i["gp"] >= 60 for i in centers["items"])

    _, by_id = get("/players", team=str(BOS), page_size=100)
    _, by_abbr = get("/players", team="BOS", page_size=100)
    assert by_id["total"] == by_abbr["total"]


def test_player_list_errors(get):
    assert get("/players", team="XYZ")[1]["error"]["code"] == "team_not_found"
    assert get("/players", sort="height")[0] == 422
    assert get("/players", position="X")[0] == 422
    assert get("/players", page=0)[0] == 422


def test_search_accent_insensitive(get):
    s, res = get("/players/search", q="jokic")
    assert s == 200 and res[0]["player_id"] == JOKIC
    assert get("/players/search", q="j")[0] == 422


def test_profile_and_404s(get):
    s, p = get(f"/players/{SGA}")
    assert s == 200 and p["name"] == "Shai Gilgeous-Alexander" and p["seasons"] == ["2022-23", "2023-24", "2024-25"]
    s, b = get("/players/1")
    assert s == 404 and b["error"]["code"] == "player_not_found"


def test_player_without_games_in_season(get, repo):
    rookie = next(p for p in repo.get_index("players_directory") if p["seasons"] == ["2024-25"])
    s, b = get(f"/players/{rookie['player_id']}/season", season="2022-23")
    assert s == 404 and b["error"]["code"] == "player_season_not_found"


def test_gamelog_totals_reconcile(get):
    _, log = get(f"/players/{CURRY}/gamelog", season="2024-25")
    _, season = get(f"/players/{CURRY}/season", season="2024-25")
    assert log["gp"] == len(log["games"]) == season["gp"]
    for stat in ("pts", "reb", "ast", "fgm", "fga", "fg3m"):
        assert sum(g[stat] for g in log["games"]) == season["totals"][stat], stat
    dates = [g["date"] for g in log["games"]]
    assert dates == sorted(dates)


def test_trend_rolling_average(get):
    _, log = get(f"/players/{JOKIC}/gamelog")
    _, t = get(f"/players/{JOKIC}/trends", stat="pts", window=5)
    last5 = [g["pts"] for g in log["games"][-5:]]
    assert t["last_window_avg"] == round(sum(last5) / 5, 2)
    assert len(t["points"]) == log["gp"]
    _, f = get(f"/players/{JOKIC}/trends", stat="fg_pct", window=10)
    last10 = log["games"][-10:]
    assert f["last_window_avg"] == round(sum(g["fgm"] for g in last10) / sum(g["fga"] for g in last10), 4)
    assert get(f"/players/{JOKIC}/trends", stat="height")[0] == 422
    assert get(f"/players/{JOKIC}/trends", window=0)[0] == 422


def test_advanced_percentiles(get):
    _, a = get(f"/players/{JOKIC}/advanced")
    assert a["qualified"] is True and a["pool"]["size"] > 200
    for name, p in a["percentiles"].items():
        assert p["percentile"] is None or 0 <= p["percentile"] <= 100, name
    assert a["percentiles"]["pts"]["percentile"] > 95


def test_compare_players(get):
    s, c = get("/compare/players", ids=f"{JOKIC},{SGA},{CURRY}")
    assert s == 200 and [p["player_id"] for p in c["players"]] == [JOKIC, SGA, CURRY]
    pts = {p["player_id"]: p["per_game"]["pts"] for p in c["players"]}
    assert c["leaders"]["pts"] == [max(pts, key=pts.get)]
    tov = {p["player_id"]: p["per_game"]["tov"] for p in c["players"]}
    assert set(c["leaders"]["tov"]) == {k for k, v in tov.items() if v == min(tov.values())}
    _, adv = get(f"/players/{JOKIC}/advanced")
    assert c["players"][0]["percentiles"]["ts_pct"] == adv["percentiles"]["ts_pct"]


def test_compare_errors(get):
    assert get("/compare/players", ids=f"{JOKIC}")[0] == 422
    assert get("/compare/players", ids=f"{JOKIC},{JOKIC}")[0] == 422
    assert get("/compare/players", ids="1,2,3,4,5,6")[0] == 422
    s, b = get("/compare/players", ids=f"{JOKIC},1")
    assert s == 404 and b["error"]["details"]["missing_player_ids"] == [1]
