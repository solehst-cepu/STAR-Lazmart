import crypto from 'crypto';

const EPHEMERAL_FALLBACK_SECRET = crypto
  .createHash('sha256')
  .update(
    process.env.VERCEL_PROJECT_ID ||
      process.env.GOOGLE_CLIENT_SECRET ||
      process.env.ADMIN_BOOTSTRAP_SECRET ||
      process.env.VERCEL_URL ||
      crypto.randomBytes(32).toString('hex')
  )
  .digest('hex');

function getSessionSecret(): string {
  const envSecret = process.env.AUTH_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;
  return EPHEMERAL_FALLBACK_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, originalHex] = parts;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(originalHex, 'hex');
  if (derivedBuf.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, originalBuf);
}

export interface SessionPayload {
  uid: string;
  role: string;
  iat: number;
  exp: number;
}

export function signSessionToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Prevents spreadsheet formula injection when writing strings to Google Sheets or CSV/Excel.
 */
export function sanitizeSheetCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.length === 0) return '';
  // Allow purely negative numbers like -50000 when explicitly numeric, otherwise quote formula leads
  if (/^-\d+(\.\d+)?$/.test(str.trim())) return str.trim();
  const firstChar = str[0];
  if (firstChar === '=' || firstChar === '+' || firstChar === '-' || firstChar === '@' || firstChar === '\t' || firstChar === '\r') {
    return `'${str}`;
  }
  return str;
}

export function generateId(): string {
  return crypto.randomUUID();
}

export function generateRequestId(): string {
  return `REQ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export function nowIsoJakarta(): string {
  // Store ISO string in UTC with standard Z suffix; display formatted in Asia/Jakarta on UI
  return new Date().toISOString();
}

export function todayJakartaDate(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '11';
  const d = parts.find((p) => p.type === 'day')?.value ?? '27';
  return `${y}-${m}-${d}`;
}
