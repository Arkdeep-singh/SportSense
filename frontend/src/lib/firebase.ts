import { getApps, initializeApp, type FirebaseApp } from 'firebase/app'
import { browserSessionPersistence, initializeAuth, type Auth } from 'firebase/auth'

/**
 * Firebase is only used for Authentication in the browser. All data access goes through the
 * FastAPI backend; Firestore rules deny direct client access.
 *
 * Session persistence: `browserSessionPersistence` keeps the sign-in for this browser tab (survives
 * reloads) and clears it when the tab closes. No auth state is written to localStorage or IndexedDB.
 * Accounts and all personal data live in Firebase/Firestore, so they are the same on every device.
 */
const env = import.meta.env

export const FIREBASE_ENV_KEYS = [
  'VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID',
] as const

export const missingFirebaseEnv: string[] = FIREBASE_ENV_KEYS.filter((k) => !env[k])
export const firebaseConfigured = missingFirebaseEnv.length === 0

let app: FirebaseApp | null = null
let auth: Auth | null = null

export function getFirebaseAuth(): Auth | null {
  if (!firebaseConfigured) return null
  if (!auth) {
    app = getApps()[0] ?? initializeApp({
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      appId: env.VITE_FIREBASE_APP_ID,
    })
    auth = initializeAuth(app, { persistence: browserSessionPersistence })
  }
  return auth
}
