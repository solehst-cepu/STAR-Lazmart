import { NextFunction, Request, Response } from 'express';
import { verifySessionToken } from '../auth/crypto';
import { db } from '../sheets/store';
import { ModuleName, PublicUser, UserRecord, UserRole } from '../types';

export interface AuthenticatedRequest extends Request {
  user?: PublicUser;
}

export function stripUserSecrets(u: Record<string, string>): PublicUser {
  return {
    user_id: u.user_id,
    full_name: u.full_name,
    email: u.email,
    username: u.username,
    role: u.role as UserRole,
    driver_id: u.driver_id || '',
    assistant_id: u.assistant_id || '',
    school_unit: u.school_unit || 'Semua',
    status: (u.status as 'Aktif' | 'Nonaktif') || 'Aktif',
    must_change_password: u.must_change_password || 'false',
    last_login_at: u.last_login_at || '',
    created_at: u.created_at || '',
    updated_at: u.updated_at || '',
  };
}

export const COOKIE_NAME = 'star_session';

export function buildCookieOptions(req: Request, maxAgeMs: number) {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    (process.env.APP_URL || '').startsWith('https://');
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    partitioned: isHttps,
    path: '/',
    maxAge: maxAgeMs,
  };
}

/**
 * CSRF defense for cookie-authenticated mutations:
 * Requires matching Origin/Host OR custom X-Requested-With header.
 */
export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }
  const hasCustomHeader = req.headers['x-requested-with'] === 'STAR-Client';
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;

  if (hasCustomHeader) return next();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return next();
    } catch {
      // fall through
    }
  }
  return res.status(403).json({
    error: 'Permintaan ditolak oleh kebijakan keamanan CSRF.',
  });
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    const payload = verifySessionToken(token);
    if (!payload) {
      return res.status(401).json({ error: 'Sesi telah berakhir. Silakan login kembali.' });
    }

    const users = await db.readTable('USERS');
    const found = users.find((u) => u.user_id === payload.uid);
    if (!found || found.status !== 'Aktif') {
      return res.status(401).json({ error: 'Akun tidak ditemukan atau sedang nonaktif.' });
    }

    req.user = stripUserSecrets(found);
    return next();
  } catch (err) {
    return res.status(500).json({
      error: 'Gagal memverifikasi sesi pengguna.',
    });
  }
}

export type PermissionAction = 'can_read' | 'can_create' | 'can_update' | 'can_delete' | 'can_export';

export function requirePermission(module: ModuleName, action: PermissionAction) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ error: 'Autentikasi diperlukan.' });
    }
    if (user.role === 'super_admin') {
      return next();
    }
    if (user.role === 'manajemen' && action !== 'can_read' && action !== 'can_export') {
      return res.status(403).json({ error: 'Role Manajemen Sekolah hanya memiliki akses baca (read-only).' });
    }

    try {
      const perms = await db.readTable('ROLE_PERMISSIONS');
      const rule = perms.find(
        (p) => p.role === user.role && p.module === module && p.status === 'Aktif'
      );
      if (!rule || rule[action] !== 'true') {
        return res.status(403).json({
          error: `Anda tidak memiliki izin (${action}) pada modul ${module}.`,
        });
      }
      return next();
    } catch {
      return res.status(500).json({ error: 'Gagal memeriksa hak akses modul.' });
    }
  };
}

/**
 * Simple sliding-window login rate limiter per IP + username.
 */
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= 8) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordFailedLogin(key: string) {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

export function clearFailedLogin(key: string) {
  loginAttempts.delete(key);
}

/**
 * Resolves the active driver_id / vehicle_ids assigned to a driver or assistant user
 * so we strictly enforce record-level authorization on students, trips, and guardians.
 */
export async function getUserScope(user: PublicUser) {
  if (user.role !== 'pengemudi' && user.role !== 'pendamping') {
    return { restricted: false as const, studentIds: new Set<string>(), vehicleIds: new Set<string>(), driverIds: new Set<string>() };
  }

  const tables = await db.readTables(['ASSIGNMENTS', 'ROUTES', 'VEHICLE_REPLACEMENTS']);
  const studentIds = new Set<string>();
  const vehicleIds = new Set<string>();
  const driverIds = new Set<string>();

  if (user.driver_id) driverIds.add(user.driver_id);

  // Also include replacement driver assignments active today
  const activeReplacements = (tables.VEHICLE_REPLACEMENTS || []).filter((r) => r.status === 'Aktif');
  for (const rep of activeReplacements) {
    if (user.driver_id && rep.replacement_driver_id === user.driver_id) {
      vehicleIds.add(rep.replacement_vehicle_id);
      vehicleIds.add(rep.original_vehicle_id);
      if (rep.original_driver_id) driverIds.add(rep.original_driver_id);
    }
  }

  for (const r of tables.ROUTES || []) {
    if (r.status !== 'Aktif') continue;
    if ((user.driver_id && r.driver_id === user.driver_id) || (user.assistant_id && r.assistant_id === user.assistant_id)) {
      if (r.vehicle_id) vehicleIds.add(r.vehicle_id);
    }
  }

  for (const a of tables.ASSIGNMENTS || []) {
    if (a.status === 'Nonaktif') continue;
    const matchDriver = user.driver_id && (a.driver_id === user.driver_id || driverIds.has(a.driver_id));
    const matchAssistant = user.assistant_id && a.assistant_id === user.assistant_id;
    const matchVehicle = a.vehicle_id && vehicleIds.has(a.vehicle_id);
    if (matchDriver || matchAssistant || matchVehicle) {
      studentIds.add(a.student_id);
      if (a.vehicle_id) vehicleIds.add(a.vehicle_id);
    }
  }

  return { restricted: true as const, studentIds, vehicleIds, driverIds };
}
