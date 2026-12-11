import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

/** Bridge to backend/tests/e2e_admin.py (Firebase Admin SDK). Only sportsense-e2e+… test addresses are accepted there. */
const ROOT = path.resolve(process.cwd(), '..')
const PY = path.join(ROOT, 'backend', '.venv', 'Scripts', 'python.exe')
const ENV_FILE = path.join(process.cwd(), '.env')

export function admin(cmd: string, email: string, env: Record<string, string> = {}): string {
  return execFileSync(PY, ['-m', 'tests.e2e_admin', cmd, email], {
    cwd: path.join(ROOT, 'backend'), encoding: 'utf8', env: { ...process.env, ...env },
  }).trim().split('\n').pop()!.trim()
}

/** The Firebase web API key from frontend/.env (never logged). */
export function firebaseApiKey(): string | null {
  if (!existsSync(ENV_FILE)) return null
  const m = /^VITE_FIREBASE_API_KEY=(\S+)\s*$/m.exec(readFileSync(ENV_FILE, 'utf8'))
  return m ? m[1].replace(/^["']|["']$/g, '') : null
}

export const firebaseConfigured = firebaseApiKey() !== null
