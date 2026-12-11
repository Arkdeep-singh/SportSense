import {
  createUserWithEmailAndPassword, EmailAuthProvider, onAuthStateChanged, reauthenticateWithCredential,
  sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updateProfile, type User,
} from 'firebase/auth'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { account, type UserProfile } from '../api/account'
import { clearApiCache } from '../api/client'
import { useSeason } from '../context/SeasonContext'
import { firebaseConfigured, getFirebaseAuth } from '../lib/firebase'

export type AuthStatus = 'disabled' | 'loading' | 'signedOut' | 'signedIn'
/** One-time message shown on the next auth screen (kept in memory only). */
export type AuthNotice = 'account_deleted' | 'signed_out_everywhere' | null

interface AuthCtx {
  /** Increments when Firebase mutates the current User in place (e.g. emailVerified after reload). */
  revision: number
  status: AuthStatus
  user: User | null
  profile: UserProfile | null
  profileError: string | null
  notice: AuthNotice
  clearNotice: () => void
  register: (name: string, email: string, password: string) => Promise<void>
  login: (email: string, password: string) => Promise<User>
  logout: () => Promise<void>
  resendVerification: () => Promise<void>
  checkVerification: () => Promise<boolean>
  resetPassword: (email: string) => Promise<void>
  signOutEverywhere: () => Promise<void>
  deleteAccount: (password: string) => Promise<void>
  updateAccount: (patch: { display_name?: string; default_season?: string }) => Promise<UserProfile>
  setFavoriteIds: (teamIds: number[], playerIds: number[]) => void
}

const Ctx = createContext<AuthCtx | null>(null)

const continueUrl = (path: string) => `${window.location.origin}${path}`

export function AuthProvider({ children }: { children: ReactNode }) {
  const auth = getFirebaseAuth()
  const [status, setStatus] = useState<AuthStatus>(firebaseConfigured ? 'loading' : 'disabled')
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  // Firebase mutates the User object in place (e.g. emailVerified after reload); bump to re-render.
  const [version, setVersion] = useState(0)
  const [notice, setNotice] = useState<AuthNotice>(null)
  const pendingName = useRef<string | undefined>(undefined)
  const appliedSeasonFor = useRef<string | null>(null)
  const lastUid = useRef<string | null>(null)
  const { setSeason, seasons } = useSeason()

  /** Mirror the signed-in user into users/{uid} through the backend and load the profile. */
  const syncSession = useCallback(async () => {
    try {
      const p = await account.session(pendingName.current)
      pendingName.current = undefined
      setProfile(p)
      setProfileError(null)
      return p
    } catch (e) {
      setProfileError(e instanceof Error ? e.message : 'Could not load your profile.')
      return null
    }
  }, [])

  useEffect(() => {
    if (!auth) return
    return onAuthStateChanged(auth, (u) => {
      // Analytics responses were fetched with the previous account's token: never reuse them.
      if ((u?.uid ?? null) !== lastUid.current) clearApiCache()
      lastUid.current = u?.uid ?? null
      setUser(u)
      if (!u) {
        setProfile(null)
        setProfileError(null)
        appliedSeasonFor.current = null
        setStatus('signedOut')
        return
      }
      setStatus('signedIn')
      void syncSession()
    })
  }, [auth, syncSession])

  // Apply the account's default season once per sign-in (the selector stays freely changeable).
  useEffect(() => {
    if (profile?.default_season && appliedSeasonFor.current !== profile.uid && seasons.includes(profile.default_season)) {
      appliedSeasonFor.current = profile.uid
      setSeason(profile.default_season)
    }
  }, [profile, seasons, setSeason])

  const need = useCallback(() => {
    if (!auth) throw new Error('Authentication is not configured.')
    return auth
  }, [auth])

  const value = useMemo<AuthCtx>(() => ({
    revision: version, status, user, profile, profileError, notice,
    clearNotice: () => setNotice(null),

    register: async (name, email, password) => {
      const a = need()
      pendingName.current = name
      const cred = await createUserWithEmailAndPassword(a, email, password)
      await updateProfile(cred.user, { displayName: name })
      await sendEmailVerification(cred.user, { url: continueUrl('/verify-email') })
    },

    login: async (email, password) => (await signInWithEmailAndPassword(need(), email, password)).user,

    logout: async () => { if (auth) await signOut(auth) },

    resendVerification: async () => {
      const u = need().currentUser
      if (u) await sendEmailVerification(u, { url: continueUrl('/verify-email') })
    },

    checkVerification: async () => {
      const u = need().currentUser
      if (!u) return false
      await u.reload()
      if (!u.emailVerified) return false
      await u.getIdToken(true) // new token carries email_verified=true for the backend
      setVersion((v) => v + 1)
      await syncSession()
      return true
    },

    resetPassword: async (email) => {
      await sendPasswordResetEmail(need(), email, { url: continueUrl('/login') })
    },

    signOutEverywhere: async () => {
      await account.revokeSessions()
      setNotice('signed_out_everywhere')
      if (auth) await signOut(auth)
    },

    deleteAccount: async (password) => {
      const a = need()
      const u = a.currentUser
      if (!u?.email) throw new Error('Not signed in.')
      await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, password))
      await u.getIdToken(true) // fresh auth_time for the backend's recent-login check
      await account.remove()
      setNotice('account_deleted')
      await signOut(a)
    },

    updateAccount: async (patch) => {
      const p = await account.update(patch)
      setProfile(p)
      return p
    },

    setFavoriteIds: (teamIds, playerIds) =>
      setProfile((p) => (p ? { ...p, favorite_team_ids: teamIds, favorite_player_ids: playerIds } : p)),
  }), [status, user, profile, profileError, notice, need, auth, syncSession, version])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthCtx {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
