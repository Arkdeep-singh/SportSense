import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './components/layout/AppLayout'
import { ErrorState, Spinner } from './components/ui/primitives'
import { AuthProvider } from './auth/AuthContext'
import { RequireAuth } from './auth/RequireAuth'
import { SeasonProvider, useSeason } from './context/SeasonContext'

const Landing = lazy(() => import('./pages/Landing'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Players = lazy(() => import('./pages/Players'))
const PlayerDetail = lazy(() => import('./pages/PlayerDetail'))
const Teams = lazy(() => import('./pages/Teams'))
const TeamDetail = lazy(() => import('./pages/TeamDetail'))
const Matches = lazy(() => import('./pages/Matches'))
const MatchDetail = lazy(() => import('./pages/MatchDetail'))
const Compare = lazy(() => import('./pages/Compare'))
const Shots = lazy(() => import('./pages/Shots'))
const Insights = lazy(() => import('./pages/Insights'))
const Predictions = lazy(() => import('./pages/Predictions'))
const DataSources = lazy(() => import('./pages/DataSources'))
const NotFound = lazy(() => import('./pages/NotFound'))
const Login = lazy(() => import('./pages/auth/Login'))
const Register = lazy(() => import('./pages/auth/Register'))
const ForgotPassword = lazy(() => import('./pages/auth/ForgotPassword'))
const VerifyEmail = lazy(() => import('./pages/auth/VerifyEmail'))
const AuthAction = lazy(() => import('./pages/auth/AuthAction'))
const Account = lazy(() => import('./pages/account/Account'))
const SavedComparisons = lazy(() => import('./pages/account/SavedComparisons'))
const ForYou = lazy(() => import('./pages/account/ForYou'))

/** Pages need a resolved season; show one loading/error state for the whole app until /seasons answers. */
function SeasonGate({ children }: { children: ReactNode }) {
  const { season, loading, error, reload } = useSeason()
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (loading || !season) return <Spinner label="Loading seasons" />
  return <Suspense fallback={<Spinner />}>{children}</Suspense>
}

export default function App() {
  return (
    <BrowserRouter>
      <SeasonProvider>
        <AuthProvider>
        <Routes>
          {/* Public landing page (full-page, outside the analytics shell) */}
          <Route index element={<Suspense fallback={<Spinner />}><Landing /></Suspense>} />
          {/* Auth screens (full-page, outside the analytics shell) */}
          <Route path="login" element={<Suspense fallback={<Spinner />}><Login /></Suspense>} />
          <Route path="register" element={<Suspense fallback={<Spinner />}><Register /></Suspense>} />
          <Route path="forgot-password" element={<Suspense fallback={<Spinner />}><ForgotPassword /></Suspense>} />
          <Route path="verify-email" element={<Suspense fallback={<Spinner />}><VerifyEmail /></Suspense>} />
          <Route path="auth/action" element={<Suspense fallback={<Spinner />}><AuthAction /></Suspense>} />
          {/* The platform: every page (and the shell itself) requires a signed-in account */}
          <Route element={<RequireAuth fullScreen><AppLayout /></RequireAuth>}>
            <Route path="dashboard" element={<SeasonGate><Dashboard /></SeasonGate>} />
            <Route path="players" element={<SeasonGate><Players /></SeasonGate>} />
            <Route path="players/:playerId" element={<SeasonGate><PlayerDetail /></SeasonGate>} />
            <Route path="teams" element={<SeasonGate><Teams /></SeasonGate>} />
            <Route path="teams/:teamId" element={<SeasonGate><TeamDetail /></SeasonGate>} />
            <Route path="matches" element={<SeasonGate><Matches /></SeasonGate>} />
            <Route path="matches/:gameId" element={<SeasonGate><MatchDetail /></SeasonGate>} />
            <Route path="compare" element={<SeasonGate><Compare /></SeasonGate>} />
            <Route path="shots" element={<SeasonGate><Shots /></SeasonGate>} />
            <Route path="shot-analysis" element={<Navigate to="/shots" replace />} />
            <Route path="insights" element={<SeasonGate><Insights /></SeasonGate>} />
            <Route path="predictions" element={<SeasonGate><Predictions /></SeasonGate>} />
            <Route path="data" element={<SeasonGate><DataSources /></SeasonGate>} />
            {/* Personal features additionally need a verified email where marked */}
            <Route path="account" element={<RequireAuth><SeasonGate><Account /></SeasonGate></RequireAuth>} />
            <Route path="account/comparisons" element={<RequireAuth verified><SeasonGate><SavedComparisons /></SeasonGate></RequireAuth>} />
            <Route path="for-you" element={<RequireAuth verified><SeasonGate><ForYou /></SeasonGate></RequireAuth>} />
            <Route path="*" element={<Suspense fallback={<Spinner />}><NotFound /></Suspense>} />
          </Route>
        </Routes>
        </AuthProvider>
      </SeasonProvider>
    </BrowserRouter>
  )
}
