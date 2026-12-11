import { FirebaseError } from 'firebase/app'
import { ApiError } from '../api/client'

/** Human-readable messages for Firebase Auth and API errors. Never reveals whether an email exists. */
const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'Incorrect email or password.',
  'auth/invalid-login-credentials': 'Incorrect email or password.',
  'auth/wrong-password': 'Incorrect email or password.',
  'auth/user-not-found': 'Incorrect email or password.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/missing-password': 'Enter your password.',
  'auth/email-already-in-use': 'An account with this email already exists. Try signing in or resetting your password.',
  'auth/weak-password': 'Choose a stronger password (at least 8 characters with letters and numbers).',
  'auth/password-does-not-meet-requirements': 'The password does not meet the project password policy.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/operation-not-allowed': 'Email/password sign-in is not enabled for this Firebase project.',
  'auth/requires-recent-login': 'For security, confirm your password and try again.',
  'auth/expired-action-code': 'This link has expired. Request a new one.',
  'auth/invalid-action-code': 'This link is invalid or has already been used.',
  'auth/user-token-expired': 'Your session has ended. Please sign in again.',
  'auth/unauthorized-continue-uri': 'This site is not an authorized domain in Firebase Authentication settings.',
  'auth/invalid-api-key': 'The Firebase API key in frontend/.env is invalid.',
}

export function authMessage(e: unknown): string {
  if (e instanceof FirebaseError) return MESSAGES[e.code] ?? `Authentication error (${e.code}).`
  if (e instanceof ApiError) return e.message
  return 'Something went wrong. Please try again.'
}

export function passwordProblems(pw: string): string[] {
  const p: string[] = []
  if (pw.length < 8) p.push('At least 8 characters')
  if (!/[A-Za-z]/.test(pw)) p.push('At least one letter')
  if (!/\d/.test(pw)) p.push('At least one number')
  return p
}
