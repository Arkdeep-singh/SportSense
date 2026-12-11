# Data sources

All analytics in SportSense CAP come from the public source below. Nothing is synthesised: missing
values are stored as `null`, never filled in. The machine-readable version of this record (per-request
parameters, row counts, UTC timestamps) is `data/raw/pull_log.json`, summarised into Firestore
`meta/dataset` on every pipeline run.

## Primary source: NBA Stats via `nba_api`

- **Client:** [`nba_api`](https://github.com/swar/nba_api) 1.12.0 (MIT-licensed Python client for stats.nba.com)
- **Data owner:** NBA.com / NBA Media Ventures. Publicly accessible statistics, used here for
  non-commercial educational analytics.
- **Seasons:** 2022-23, 2023-24, 2024-25. **Season type:** Regular Season.
- **Collected:** 2026-12-10 20:00:56 → 20:06:30 UTC. 121 requests, 0 failures, 0 retries.

| Dataset | Endpoint | Key params | 2022-23 | 2023-24 | 2024-25 |
|---|---|---|---:|---:|---:|
| Player game logs | `LeagueGameLog` | `player_or_team=P` | 25,894 | 26,401 | 26,306 |
| Team game logs | `LeagueGameLog` | `player_or_team=T` | 2,460 | 2,460 | 2,460 |
| Player season totals | `LeagueDashPlayerStats` | Base / Totals | 539 | 572 | 569 |
| Player per-game | `LeagueDashPlayerStats` | Base / PerGame | 539 | 572 | 569 |
| Player advanced | `LeagueDashPlayerStats` | Advanced / PerGame | 539 | 572 | 569 |
| Team per-game | `LeagueDashTeamStats` | Base / PerGame | 30 | 30 | 30 |
| Team advanced | `LeagueDashTeamStats` | Advanced | 30 | 30 | 30 |
| Team four factors | `LeagueDashTeamStats` | Four Factors | 30 | 30 | 30 |
| Standings | `LeagueStandingsV3` | | 30 | 30 | 30 |
| Shot events | `ShotChartDetail` | per team, `context_measure=FGA` (30 calls/season) | 217,220 | 218,700 | 219,527 |
| League shot-zone averages | `ShotChartDetail` (2nd result set) | | 20 | 20 | 20 |
| Player biographical index | `PlayerIndex` | `historical=1`, season 2024-25 | 5,202 (all-time; filtered to the 771 players appearing in these seasons) | | |

Team identities (ID, name, city, founding year) come from `nba_api`'s bundled static team list.

## Validation performed before upload

- 82 games per team, 1,230 games per season, total wins = 1,230 per season.
- Every game has exactly two team rows with one winner, and player points sum to the team score.
- Shot events equal the NBA's official league FGA **exactly** in all three seasons, and every
  player's shot count equals their season FGA.
- Player sets agree between the dashboards and the game logs. No duplicate (player, game) or shot keys.
- Per-quarter field-goal shooting (from shot events) is reconciled against every game's box score.
- Every document is under Firestore's 1 MiB limit. The largest data document is 27 KB, and the largest
  index document is 575 KB.

Full results: `data/processed/validation_report.json` (75 checks).

## Read indexes (`indexes` collection)

There are 13 pre-aggregated documents: `players_{season}`, `teams_{season}`, `games_{season}`,
`periods_{season}` and `players_directory`. Each one is a projection of documents that have already
been validated, stored as one JSON string field, so the API can load a season's listings with a single
Firestore read. These indexes add no new data source.

## Known limitations and source quirks

- **Regular season only.** Playoffs, play-in games and the NBA Cup final (which isn't a regular-season game) are excluded.
- **Neutral-site games** (2024-25: Mexico City MIA–WAS, Paris SAS–IND ×2, NBA Cup semifinals in Las Vegas)
  list both teams as "@" in the source, so there's no home team to read. These games are flagged
  `neutral_site: true` and the teams fill the home/away slots alphabetically. Player game-log entries
  have `home: null`.
- **Stat-correction drift:** 2 player-seasons (2022-23: Brandon Clarke and Tyus Jones) differ by 1 point
  between the season dashboard and the sum of game logs. Each source is internally consistent, and both
  values are stored exactly as published.
- **Percentage scales follow NBA Stats.** `advanced.tov_pct` (`TM_TOV_PCT`) uses a 0–100 scale. All
  other percentages, including `four_factors.tov_pct`, use 0–1. Percentages with zero attempts are `null`.
- **Biographical fields** (position, height, weight, team) come from the 2024-25 PlayerIndex snapshot,
  not from each historical season.
- **Game logs list only games a player appeared in.** DNP and inactive games are absent, not zero-filled.
- **Raw shot events are not stored in Firestore.** They're aggregated into zones, 2 ft distance bins and
  a 2×2 ft location grid. Heaves beyond about 42 ft are excluded from the grid but kept in totals and zones.
- **Quarter-level data covers field goals only.** It comes from shot-event periods. The source has no
  per-quarter free throws, rebounds or points. In 3 of 7,380 team-games (2022-23: 1, 2023-24: 2), the
  shot feed differs from the box score by one attempt. Those games carry `matches_box_score: false`.
- `standings.LeagueRank` is not populated by the source and is stored as `null`.
- stats.nba.com is an undocumented public API, and the NBA may revise values after collection.

## Fallback (not used)

The connectivity test succeeded, so no fallback dataset was needed. If the API becomes unavailable,
the planned shot-data fallback is [`DomSamangy/NBA_Shots_04_24`](https://github.com/DomSamangy/NBA_Shots_04_24).
