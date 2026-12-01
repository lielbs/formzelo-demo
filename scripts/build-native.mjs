#!/usr/bin/env node
/**
 * Build the production app for the iOS shell (docs/IOS_APP_STORE_PLAN_2026-12.he.md).
 *
 * The same app the web serves at /live/, with three differences:
 *   - built at the root (VITE_BASE=/): inside the app the page is capacitor://localhost/;
 *   - VITE_NATIVE=1, so code can tell the shell from a browser (src/lib/native.ts);
 *   - VITE_PUBLIC_APP_URL: the address every shared link is built from. Inside the app the page's own
 *     origin is capacitor://localhost, which no guest's phone can open.
 * The Supabase values are the same public ones as scripts/build-cloudflare.mjs (a test keeps the two
 * in step): the publishable key is public by design, and the runtime refuses any other project.
 */
import { execSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const OUT_DIR = 'dist-native';
export const SITE = 'https://formangle.rockstackds.com';
export const PUBLIC_APP_URL = `${SITE}/live`;

export const NATIVE_ENV = {
  VITE_BASE: '/',
  VITE_SITE_URL: SITE,
  VITE_NATIVE: '1',
  VITE_PUBLIC_APP_URL: PUBLIC_APP_URL,
  VITE_FORMANGLE_MODE: 'production',
  VITE_SUPABASE_PROJECT_REF: 'ppgdbqhwbzlgzwsjmkor',
  VITE_SUPABASE_URL: 'https://ppgdbqhwbzlgzwsjmkor.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_f4SQeCD1MuE78Fgf-ZVr7Q_bxJhowCy',
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const run = (cmd, env = {}) => execSync(cmd, { stdio: 'inherit', env: { ...process.env, ...env } });
  run('npx tsc --noEmit');
  run(`npx vite build --outDir ${OUT_DIR} --emptyOutDir`, NATIVE_ENV);
}
