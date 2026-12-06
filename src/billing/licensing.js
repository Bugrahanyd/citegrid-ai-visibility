import crypto from 'node:crypto';

/**
 * Password hashing, HMAC-SHA256 stateless session cookies, license keys, and API keys.
 */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function signSessionToken(payloadObj, secret) {
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token, secret) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function generateLicenseKey(plan = 'pro', secret = 'citegrid') {
  const prefixMap = {
    fix_pack: 'CG-FIX',
    pro: 'CG-PRO',
    agency: 'CG-AGY',
    scale: 'CG-SCL',
  };
  const prefix = prefixMap[plan] || 'CG-PRO';
  const body = crypto.randomBytes(6).toString('hex').toUpperCase();
  const check = crypto
    .createHmac('sha256', secret)
    .update(`${prefix}-${body}`)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
  return `${prefix}-${body}-${check}`;
}

export function generateApiKey() {
  const raw = `cg_live_${crypto.randomBytes(18).toString('hex')}`;
  const keyPrefix = raw.slice(0, 14);
  const keyHash = hashApiKey(raw);
  return { raw, keyPrefix, keyHash };
}

export function hashApiKey(rawKey) {
  return crypto.createHash('sha256').update(String(rawKey || '')).digest('hex');
}

export function parseCookies(cookieHeader = '') {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}
