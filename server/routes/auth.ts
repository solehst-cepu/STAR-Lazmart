import { Router, Request, Response } from 'express';
import {
  generateId,
  hashPassword,
  nowIsoJakarta,
  signSessionToken,
  verifyPassword,
} from '../auth/crypto';
import {
  AuthenticatedRequest,
  buildCookieOptions,
  checkLoginRateLimit,
  clearFailedLogin,
  COOKIE_NAME,
  recordFailedLogin,
  requireAuth,
  stripUserSecrets,
} from '../auth/middleware';
import { db } from '../sheets/store';

export const authRouter = Router();

const SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000; // 12 hours

function getAllowedDomain(): string {
  return (process.env.ALLOWED_GOOGLE_DOMAIN || 'lazuardi.sch.id').trim().toLowerCase();
}

authRouter.get('/status', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tables = await db.readTables(['USERS', 'ROLE_PERMISSIONS', 'SETTINGS']);
    const users = tables.USERS || [];
    const hasSuperAdmin = users.some(
      (u) => u.role === 'super_admin' && u.status === 'Aktif' && Boolean(u.password_hash)
    );

    let currentUser = null;
    let permissions: Record<string, Record<string, boolean>> = {};

    const token = req.cookies?.[COOKIE_NAME];
    if (token) {
      const { verifySessionToken } = await import('../auth/crypto');
      const payload = verifySessionToken(token);
      if (payload) {
        const found = users.find((u) => u.user_id === payload.uid && u.status === 'Aktif');
        if (found) {
          currentUser = stripUserSecrets(found);
          const perms = (tables.ROLE_PERMISSIONS || []).filter(
            (p) => p.role === found.role && p.status === 'Aktif'
          );
          for (const p of perms) {
            permissions[p.module] = {
              read: found.role === 'super_admin' || p.can_read === 'true',
              create: found.role === 'super_admin' || p.can_create === 'true',
              update: found.role === 'super_admin' || p.can_update === 'true',
              delete: found.role === 'super_admin' || p.can_delete === 'true',
              export: found.role === 'super_admin' || p.can_export === 'true',
            };
          }
        }
      }
    }

    const settingsMap: Record<string, string> = {};
    for (const s of tables.SETTINGS || []) {
      settingsMap[s.setting_key] = s.setting_value;
    }

    const {
      getActiveOAuthSpreadsheet,
      getOAuthTokenFromContext,
      isServiceAccountConfigured,
    } = await import('../sheets/googleClient');
    const oauthSpreadsheet = getActiveOAuthSpreadsheet();
    const needsSheetsReconnect = Boolean(
      oauthSpreadsheet && !isServiceAccountConfigured() && !getOAuthTokenFromContext()
    );

    return res.json({
      mode: db.getMode(),
      needsBootstrap: !hasSuperAdmin,
      hasBootstrapSecret: Boolean(process.env.ADMIN_BOOTSTRAP_SECRET?.trim()),
      googleSsoEnabled: Boolean((process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID)?.trim()),
      googleClientId: (process.env.VITE_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '').trim(),
      allowedDomain: getAllowedDomain(),
      oauthSpreadsheet,
      needsSheetsReconnect,
      user: currentUser,
      permissions,
      settings: settingsMap,
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    let safeDetail = 'Gagal memeriksa status autentikasi.';
    if (/DECODER|PEM|private key/i.test(rawMsg)) {
      safeDetail = 'Format GOOGLE_PRIVATE_KEY pada server tidak valid. Pastikan baris baru menggunakan \\n.';
    } else if (/PERMISSION_DENIED|403/i.test(rawMsg)) {
      safeDetail = 'Akses Service Account ke Google Spreadsheet ditolak (403). Pastikan file sudah dibagikan sebagai Editor.';
    } else if (/NOT_FOUND|404/i.test(rawMsg)) {
      safeDetail = 'GOOGLE_SPREADSHEET_ID tidak ditemukan (404). Periksa kembali ID spreadsheet.';
    } else if (rawMsg) {
      safeDetail = `Gagal memeriksa status autentikasi: ${rawMsg.slice(0, 140)}`;
    }
    return res.status(500).json({
      error: safeDetail,
    });
  }
});

/**
 * First-run one-time Super Admin activation route.
 * Automatically locks itself once an active Super Admin password hash exists.
 */
authRouter.post('/bootstrap', async (req: Request, res: Response) => {
  try {
    const { fullName, email, username, password, bootstrapSecret } = req.body || {};
    const expectedSecret = process.env.ADMIN_BOOTSTRAP_SECRET?.trim();
    if (expectedSecret && bootstrapSecret !== expectedSecret) {
      return res.status(403).json({ error: 'Kode aktivasi bootstrap tidak valid.' });
    }

    const cleanUsername = String(username || '').trim().toLowerCase();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(fullName || '').trim();
    const cleanPass = String(password || '');

    if (!cleanName || !cleanUsername || cleanPass.length < 8) {
      return res.status(400).json({
        error: 'Nama lengkap, username, dan password minimal 8 karakter wajib diisi.',
      });
    }
    if (cleanEmail && !cleanEmail.endsWith(`@${getAllowedDomain()}`)) {
      return res.status(400).json({
        error: `Email institusi harus menggunakan domain @${getAllowedDomain()}.`,
      });
    }

    const createdUser = await db.withSerializedWrite(
      ['USERS'],
      'BOOTSTRAP_SUPER_ADMIN',
      undefined,
      async (tables) => {
        const users = tables.USERS || [];
        const alreadyExists = users.some(
          (u) => u.role === 'super_admin' && u.status === 'Aktif' && Boolean(u.password_hash)
        );
        if (alreadyExists) {
          throw new Error('BOOTSTRAP_LOCKED');
        }
        if (users.some((u) => u.username.toLowerCase() === cleanUsername)) {
          throw new Error('USERNAME_EXISTS');
        }

        const now = nowIsoJakarta();
        const newAdmin = {
          user_id: `USR-${generateId().slice(0, 8).toUpperCase()}`,
          full_name: cleanName,
          email: cleanEmail,
          username: cleanUsername,
          password_hash: hashPassword(cleanPass),
          role: 'super_admin',
          driver_id: '',
          assistant_id: '',
          school_unit: 'Semua',
          status: 'Aktif',
          must_change_password: 'false',
          last_login_at: now,
          created_at: now,
          updated_at: now,
        };

        return {
          updated: { USERS: [newAdmin, ...users] },
          result: newAdmin,
          recordId: newAdmin.user_id,
        };
      }
    );

    const token = signSessionToken({
      uid: createdUser.user_id,
      role: createdUser.role,
      iat: Date.now(),
      exp: Date.now() + SESSION_MAX_AGE_MS,
    });
    res.cookie(COOKIE_NAME, token, buildCookieOptions(req, SESSION_MAX_AGE_MS));

    await db.appendAudit({
      userId: createdUser.user_id,
      action: 'BOOTSTRAP_ADMIN',
      module: 'users',
      recordId: createdUser.user_id,
      newValue: { username: createdUser.username, role: 'super_admin' },
      reason: 'Aktivasi Super Admin pertama',
    });

    return res.status(201).json({ user: stripUserSecrets(createdUser) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'BOOTSTRAP_LOCKED') {
      return res.status(409).json({ error: 'Akun Super Admin pertama sudah diaktifkan sebelumnya.' });
    }
    if (msg === 'USERNAME_EXISTS') {
      return res.status(409).json({ error: 'Username sudah terdaftar.' });
    }
    return res.status(500).json({ error: 'Gagal mengaktifkan akun Super Admin.' });
  }
});

authRouter.post('/login', async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body || {};
    const cleanUser = String(username || '').trim().toLowerCase();
    const cleanPass = String(password || '');

    if (!cleanUser || !cleanPass) {
      return res.status(400).json({ error: 'Username dan password wajib diisi.' });
    }

    const rateKey = `${req.ip}:${cleanUser}`;
    const limit = checkLoginRateLimit(rateKey);
    if (!limit.allowed) {
      return res.status(429).json({
        error: `Terlalu banyak percobaan login gagal. Coba kembali dalam ${Math.ceil(
          limit.retryAfterSec / 60
        )} menit.`,
      });
    }

    const users = await db.readTable('USERS');
    const found = users.find(
      (u) => u.username.toLowerCase() === cleanUser || (u.email && u.email.toLowerCase() === cleanUser)
    );

    if (!found || found.status !== 'Aktif' || !found.password_hash || !verifyPassword(cleanPass, found.password_hash)) {
      recordFailedLogin(rateKey);
      await db.appendAudit({
        userId: found?.user_id || cleanUser,
        action: 'LOGIN_FAILED',
        module: 'auth',
        recordId: cleanUser,
        reason: found?.status === 'Nonaktif' ? 'Akun nonaktif' : 'Kredensial tidak cocok',
      });
      return res.status(401).json({ error: 'Username atau password salah, atau akun tidak aktif.' });
    }

    clearFailedLogin(rateKey);
    const now = nowIsoJakarta();
    const updatedUsers = users.map((u) =>
      u.user_id === found.user_id ? { ...u, last_login_at: now, updated_at: now } : u
    );
    await db.replaceTable('USERS', updatedUsers);

    const token = signSessionToken({
      uid: found.user_id,
      role: found.role,
      iat: Date.now(),
      exp: Date.now() + SESSION_MAX_AGE_MS,
    });
    res.cookie(COOKIE_NAME, token, buildCookieOptions(req, SESSION_MAX_AGE_MS));

    await db.appendAudit({
      userId: found.user_id,
      action: 'LOGIN_INTERNAL',
      module: 'auth',
      recordId: found.user_id,
      reason: 'Login akun internal berhasil',
    });

    return res.json({ user: stripUserSecrets({ ...found, last_login_at: now }) });
  } catch {
    return res.status(500).json({ error: 'Terjadi gangguan saat memproses login.' });
  }
});

/**
 * Google Sign-On endpoint for @lazuardi.sch.id users.
 * Validates Google ID token server-side AND verifies user exists & is Active in USERS table.
 */
authRouter.post('/google', async (req: Request, res: Response) => {
  try {
    const { idToken } = req.body || {};
    if (!idToken || typeof idToken !== 'string') {
      return res.status(400).json({ error: 'Token Google tidak valid.' });
    }

    const expectedClientId = (process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '').trim();
    if (!expectedClientId) {
      return res.status(400).json({
        error: 'Google OAuth Client ID belum dikonfigurasi pada environment server.',
      });
    }

    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
    );
    if (!verifyRes.ok) {
      return res.status(401).json({ error: 'Verifikasi token Google gagal.' });
    }

    const tokenInfo = (await verifyRes.json()) as {
      aud?: string;
      email?: string;
      email_verified?: string;
      hd?: string;
    };

    if (tokenInfo.aud !== expectedClientId) {
      return res.status(401).json({ error: 'Audience token Google tidak cocok dengan aplikasi STAR.' });
    }
    if (tokenInfo.email_verified !== 'true' || !tokenInfo.email) {
      return res.status(401).json({ error: 'Email Google belum terverifikasi.' });
    }

    const email = tokenInfo.email.toLowerCase();
    const allowedDomain = getAllowedDomain();
    if (!email.endsWith(`@${allowedDomain}`) && tokenInfo.hd?.toLowerCase() !== allowedDomain) {
      await db.appendAudit({
        userId: email,
        action: 'GOOGLE_SSO_DENIED_DOMAIN',
        module: 'auth',
        recordId: email,
        reason: `Domain di luar @${allowedDomain}`,
      });
      return res.status(403).json({
        error: `Akses ditolak. Hanya akun domain @${allowedDomain} yang diizinkan.`,
      });
    }

    const users = await db.readTable('USERS');
    const found = users.find((u) => u.email.toLowerCase() === email);
    if (!found) {
      await db.appendAudit({
        userId: email,
        action: 'GOOGLE_SSO_UNREGISTERED',
        module: 'auth',
        recordId: email,
        reason: 'Email domain sekolah belum terdaftar pada master pengguna',
      });
      return res.status(403).json({
        error: 'Akun Google Anda belum terdaftar pada Master Pengguna STAR. Hubungi Super Admin.',
      });
    }
    if (found.status !== 'Aktif') {
      return res.status(403).json({
        error: 'Akun pengguna Anda berstatus Nonaktif. Hubungi General Affairs / Super Admin.',
      });
    }

    const now = nowIsoJakarta();
    const updatedUsers = users.map((u) =>
      u.user_id === found.user_id ? { ...u, last_login_at: now, updated_at: now } : u
    );
    await db.replaceTable('USERS', updatedUsers);

    const token = signSessionToken({
      uid: found.user_id,
      role: found.role,
      iat: Date.now(),
      exp: Date.now() + SESSION_MAX_AGE_MS,
    });
    res.cookie(COOKIE_NAME, token, buildCookieOptions(req, SESSION_MAX_AGE_MS));

    await db.appendAudit({
      userId: found.user_id,
      action: 'LOGIN_GOOGLE',
      module: 'auth',
      recordId: found.user_id,
      reason: 'Login Google SSO berhasil',
    });

    return res.json({ user: stripUserSecrets({ ...found, last_login_at: now }) });
  } catch {
    return res.status(500).json({ error: 'Gagal memproses login Google SSO.' });
  }
});

/**
 * Sandbox-only role preview login for testing all 6 roles before Google Sheets / production deployment.
 * Strictly disabled whenever Google Sheets is connected or NODE_ENV === 'production'.
 */
authRouter.post('/sandbox-switch', async (req: Request, res: Response) => {
  if (db.getMode() !== 'sandbox' || process.env.NODE_ENV === 'production') {
    return res.status(403).json({ error: 'Fitur pratinjau peran hanya tersedia pada Mode Sandbox.' });
  }
  const { userId } = req.body || {};
  const users = await db.readTable('USERS');
  const found = users.find((u) => u.user_id === userId && u.status === 'Aktif');
  if (!found) {
    return res.status(404).json({ error: 'Akun sandbox tidak ditemukan.' });
  }

  const token = signSessionToken({
    uid: found.user_id,
    role: found.role,
    iat: Date.now(),
    exp: Date.now() + SESSION_MAX_AGE_MS,
  });
  res.cookie(COOKIE_NAME, token, buildCookieOptions(req, SESSION_MAX_AGE_MS));
  return res.json({ user: stripUserSecrets(found) });
});

authRouter.post('/logout', async (req: AuthenticatedRequest, res: Response) => {
  res.clearCookie(COOKIE_NAME, buildCookieOptions(req, 0));
  return res.json({ ok: true });
});

authRouter.post('/change-password', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    const cleanNew = String(newPassword || '');
    if (cleanNew.length < 8) {
      return res.status(400).json({ error: 'Password baru minimal 8 karakter.' });
    }
    const uid = req.user!.user_id;
    const users = await db.readTable('USERS');
    const found = users.find((u) => u.user_id === uid);
    if (!found) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

    if (found.password_hash && !verifyPassword(String(currentPassword || ''), found.password_hash)) {
      return res.status(400).json({ error: 'Password saat ini tidak sesuai.' });
    }

    const now = nowIsoJakarta();
    const updated = users.map((u) =>
      u.user_id === uid
        ? {
            ...u,
            password_hash: hashPassword(cleanNew),
            must_change_password: 'false',
            updated_at: now,
          }
        : u
    );
    await db.replaceTable('USERS', updated);
    await db.appendAudit({
      userId: uid,
      action: 'CHANGE_PASSWORD',
      module: 'auth',
      recordId: uid,
      reason: 'Pengguna memperbarui password akun',
    });

    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Gagal memperbarui password.' });
  }
});
