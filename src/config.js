import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * Parses a .env file into process.env without overriding already-set variables.
 */
export function loadEnvFile(envPath = path.join(ROOT_DIR, '.env')) {
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile();

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));

const fallbackSessionSecret = crypto.randomBytes(32).toString('hex');
const fallbackWebhookSecret = crypto.randomBytes(32).toString('hex');

export function getConfig() {
  const port = Number(process.env.PORT || 3847);
  const host = process.env.HOST || '127.0.0.1';
  const appUrl = (process.env.APP_URL || `http://${host}:${port}`).replace(/\/+$/, '');
  const checkoutUrls = {
    fix_pack: (process.env.CHECKOUT_URL_FIX_PACK || '').trim(),
    pro: (process.env.CHECKOUT_URL_PRO || '').trim(),
    pro_yearly: (process.env.CHECKOUT_URL_PRO_YEARLY || '').trim(),
    agency: (process.env.CHECKOUT_URL_AGENCY || '').trim(),
    agency_yearly: (process.env.CHECKOUT_URL_AGENCY_YEARLY || '').trim(),
    scale: (process.env.CHECKOUT_URL_SCALE || '').trim(),
  };
  const hasAnyLiveCheckout = Object.values(checkoutUrls).some(Boolean);
  const sandboxEnv = (process.env.SANDBOX_MODE ?? 'true').toLowerCase();
  const sandboxMode = !hasAnyLiveCheckout && sandboxEnv !== 'false';

  return {
    version: pkg.version,
    rootDir: ROOT_DIR,
    port,
    host,
    appUrl,
    dbPath: process.env.DB_PATH || path.join(ROOT_DIR, 'data', 'citegrid.db'),
    sessionSecret: process.env.SESSION_SECRET || fallbackSessionSecret,
    webhookSecret: process.env.WEBHOOK_SECRET || fallbackWebhookSecret,
    paymentProvider: (process.env.PAYMENT_PROVIDER || 'lemonsqueezy').toLowerCase(),
    checkoutUrls,
    hasAnyLiveCheckout,
    sandboxMode,
    monitorIntervalMs: Number(process.env.MONITOR_INTERVAL_MS || 300000),
    allowLocalTestTargets: process.env.ALLOW_LOCAL_TEST_TARGETS === '1',
  };
}
