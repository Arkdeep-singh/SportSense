# SportSense CAP

Basketball analytics platform (NBA) covering player, team, match and shot analytics, player comparison,
ML next-game predictions and statistical insights, with Firebase Authentication for personalised features.

| Part | Stack | Folder |
|---|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, Recharts, Lucide, Firebase Auth (web) | `frontend/` |
| Backend | Python, FastAPI, Firebase Admin SDK (Firestore + ID-token verification) | `backend/` |
| Data pipeline | `nba_api` → pandas → Firestore seed | `data_pipeline/` |
| ML | pandas, NumPy, scikit-learn | `ml/` |

Data provenance: see [`data_pipeline/SOURCES.md`](data_pipeline/SOURCES.md).

## Setup

### Data pipeline (populates Firestore; run from the repository root)
```bash
pip install -r data_pipeline/requirements.txt          # any venv, e.g. backend/.venv
copy data_pipeline\.env.example data_pipeline\.env     # project ID + key path
python -m data_pipeline.run ingest      # download NBA Stats snapshots to data/raw (reuses existing files)
python -m data_pipeline.run transform   # build + validate documents (aborts on any hard failure)
python -m data_pipeline.run seed --dry-run
python -m data_pipeline.run seed        # idempotent batched upload; unchanged docs are skipped
python -m data_pipeline.run verify      # Firestore counts + sample docs vs local build
```

### Backend
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env            # then set FIREBASE_PROJECT_ID and GOOGLE_APPLICATION_CREDENTIALS
uvicorn app.main:app --reload --port 8000
```
Health check: http://localhost:8000/api/v1/health · API docs: http://localhost:8000/docs

Tests (unit tests always run; integration tests run when Firestore credentials are configured):
```bash
cd backend
.venv\Scripts\python -m pytest -q
```

## Frontend

Pages (all data from the API; season selector in the header applies everywhere):

| Route | Page |
|---|---|
| `/` | Dashboard: league totals, leaders, averages, scoring scatter, net rating, standings |
| `/players`, `/players/:id` | Directory (search, team/position filters, server-side sort and pagination) and player detail (percentiles, rolling trends, game log, insights) |
| `/teams`, `/teams/:id` | Standings, rankings, directory, team detail (offense/defense ranks, margins, roster, match history) |
| `/matches`, `/matches/:gameId` | Match directory (team/date filters) and detail (comparison, four factors, quarter FG scoring, box scores) |
| `/compare` | 2-5 player comparison (radar, shooting, metric table with leaders) |
| `/shots` | Interactive SVG half-court (frequency / FG% vs league), zones, distance profile |
| `/insights`, `/predictions`, `/data` | Backend insights with evidence, ML status (never invented), data provenance |

End-to-end tests run the real stack (production build plus the backend on :8000):
```bash
cd frontend
npm run build
npx playwright install chromium   # first time only
npm run test:e2e                  # desktop + mobile (390px) suites
```

## Accounts (Firebase Authentication)

Analytics pages are public. Signing in adds favourites, saved comparisons and a personalised insights feed.

| Route | Access |
|---|---|
| `/login`, `/register`, `/forgot-password`, `/verify-email`, `/auth/action` | public auth screens |
| `/account` | signed in (profile, favourites, security: password reset, sign out everywhere, delete account) |
| `/account/comparisons`, `/for-you` | signed in **and** email verified |

How it is secured:
- The browser signs in with the Firebase JS SDK and sends `Authorization: Bearer <ID token>` to FastAPI.
- The backend verifies every token with the Firebase Admin SDK, checking signature, project, expiry and
  revocation (`check_revoked=True`). The user id is taken only from the token, never from the request.
- Private data lives in `users/{uid}` and `users/{uid}/saved_comparisons/{id}`. It is reached only through
  FastAPI, and Firestore rules deny all client access. Passwords are handled only by Firebase Auth.
- 401 is returned for a missing, invalid, expired or revoked token. 403 is returned for an unverified email,
  a stale login on account deletion, or a disabled account.
- `/me` and `/auth/*` responses are `Cache-Control: private, no-store`.
- Sessions are kept per browser tab (`browserSessionPersistence`): they survive a reload and end when the tab closes.

Configuration: copy `frontend/.env.example` to `frontend/.env`, fill in the Firebase web-app config, and
enable **Email/Password** under Authentication → Sign-in method. Optionally, set the email templates' action
URL to `<site>/auth/action` to handle verification and reset links inside the app. Firebase's hosted handler
also works.

Auth tests:
- Backend (`pytest`): live tests use disposable `sportsense-test+…@example.com` users and delete them afterwards.
- Browser (`npm run test:e2e`, `e2e/auth.spec.ts`): registers `sportsense-e2e+…@example.com` through the UI and
  gets email-link codes from the Admin SDK via `backend/tests/e2e_admin.py`, which refuses any other address.

## Machine learning (next-game points, rebounds, assists)

The pipeline lives in `ml/`: `data.py` (Firestore read and local snapshot), `features.py` (leakage-safe
features, shared with the API), `models.py`, `train.py` and `publish.py`.

```bash
pip install -r ml/requirements.txt
copy ml\.env.example ml\.env          # project ID + key path
python -m ml.train                    # snapshot from Firestore (first run), train, select, evaluate
python -m ml.publish                  # ml_models/* + predictions/* in Firestore (idempotent)
python -m pytest ml/tests             # feature, leakage, split, metric and persistence tests
```

- **Split:** train on 2022-23 and 2023-24, test on 2024-25. Models are selected on a chronological
  validation window (the last 30% of 2023-24), never on the test season.
- **Rows:** a player's 6th and later games each season. That gives 46,896 training rows
  and 23,532 test rows (534 players).
- **Features:** 86 in total (version 1.0.0). They cover rolling averages
  over 3, 5 and 10 games, the season average before the game, the previous game, minutes trend, shooting,
  a usage proxy, consistency, rest and back-to-backs, home/away, opponent defence and pace before the game,
  and previous-season usage, TS% and averages.
- **Candidates:** Ridge, random forest, HistGradientBoosting, a season-average baseline and a last-10
  baseline.

Test-season results (run `20261210-dad408b1`):

| Target | Selected | MAE | RMSE | R² | Best baseline MAE | Improvement | 80% interval coverage |
|---|---|---|---|---|---|---|---|
| Points | Ridge | 4.598 | 6.025 | 0.532 | 4.710 | 2.4% | 79.6% |
| Rebounds | Ridge | 1.917 | 2.531 | 0.470 | 1.954 | 1.9% | 78.7% |
| Assists | Ridge | 1.352 | 1.828 | 0.521 | 1.363 | 0.8% | 80.2% |

The API (`/ml/predictions/{id}/next`) loads the committed artifacts from `ml/artifacts/models`. It checks
each file's SHA-256 against Firestore and requires scikit-learn 1.10.0. Features are computed with the
same `ml.features` code used in training. Prediction history (`/ml/predictions/{id}?season=2024-25`)
contains only out-of-sample backtest predictions.

## Deploying the API on Render

- Use the repository root as the service root, so `backend/` can import the shared `ml/` package.
- Build command: `pip install -r backend/requirements.txt`.
- Start command: `cd backend && uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
- Add the service-account JSON as a Render *secret file*, point `GOOGLE_APPLICATION_CREDENTIALS` at it,
  and set `FIREBASE_PROJECT_ID` and `CORS_ORIGINS`. `ML_ARTIFACTS_DIR` is optional.
- Never commit `.env` files or keys. Model artifacts are committed (about 6 KB each).

## API overview (`/api/v1`, all GET, documented in Swagger)

| Area | Endpoints |
|---|---|
| Meta | `/health`, `/seasons`, `/meta/dataset`, `/system/cache` |
| Dashboard | `/dashboard/summary`, `/dashboard/leaders`, `/dashboard/league-averages` |
| Players | `/players` (filter, sort, paginate), `/players/search`, `/players/{id}`, `/players/{id}/season`, `/gamelog`, `/trends`, `/advanced` |
| Teams | `/teams`, `/teams/standings`, `/teams/{id}`, `/teams/{id}/offense`, `/defense`, `/games` |
| Matches | `/games` (filter, paginate), `/games/{game_id}` |
| Comparison | `/compare/players?ids=a,b[,c..]` |
| Shots | `/shots/{players/{id} \| teams/{id} \| league}` plus `/zones` and `/distance` |
| Insights | `/insights/players/{id}`, `/insights/teams/{id}`, `/insights/league` |
| ML | `/ml/models`, `/ml/models/{id}`, `/ml/predictions/{player_id}?season=` (out-of-sample history), `/ml/predictions/{player_id}/next[/points\|rebounds\|assists]?opponent=&venue=&rest_days=` |
| Account (Bearer token) | `POST /auth/session`, `GET/PATCH/DELETE /me`, `POST /me/revoke-sessions`, `GET /me/favorites`, `PUT/DELETE /me/favorites/{teams\|players}/{id}`, `GET/POST /me/comparisons`, `GET/DELETE /me/comparisons/{id}`, `GET /me/insights` |

Errors always use `{"error": {"code", "message", "details"}}`: 404 (unknown player, team, game or season),
422 (invalid parameters), 400 (an invalid date range) and 503 (a database outage, quota or credential error, with `Retry-After`).

**Read efficiency:** season listings come from pre-aggregated `indexes/*` documents, so one Firestore read
covers a whole season. All reads are cached in memory for 6 hours, because the data changes only when
the pipeline runs. Public GET responses also send `Cache-Control: public, max-age=300`. `/system/cache` reports the live
Firestore read counter.

### Frontend
```bash
cd frontend
npm install
copy .env.example .env            # fill in Firebase web-app config
npm run dev
```
App: http://localhost:5173

## Security

- The service-account key lives in `backend/.secrets/` (gitignored) and is referenced only by path.
- `.env` files are gitignored; only `.env.example` templates are committed.
- `firestore.rules` denies all direct client access; the browser talks only to the FastAPI backend.
- Passwords are handled exclusively by Firebase Authentication and never stored in Firestore.
#   S p o r t S e n s e  
 