import { admin } from './admin'

/** Deletes the shared test account created in global-setup. */
export default async function globalTeardown() {
  if (process.env.E2E_EMAIL) admin('delete', process.env.E2E_EMAIL)
}
