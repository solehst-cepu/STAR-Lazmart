import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck, User, AlertCircle } from 'lucide-react';
import { StarLogo } from '../components/StarLogo';
import { apiFetch } from '../lib/api';
import { AuthStatusResponse } from '../types';

interface LoginPageProps {
  authStatus: AuthStatusResponse;
  onSuccess: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: { client_id: string; callback: (res: { credential: string }) => void }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

const SANDBOX_ROLES = [
  { userId: 'USR-GA-001', label: 'Admin General Affairs', desc: 'Operasional harian & master data' },
  { userId: 'USR-DRV-001', label: 'Pengemudi (Armada L1)', desc: 'Tampilan mobile khusus pengemudi' },
  { userId: 'USR-AST-001', label: 'Petugas Pendamping', desc: 'Tampilan mobile pendampingan & STAR Care' },
  { userId: 'USR-FIN-001', label: 'Finance', desc: 'Tarif, tagihan, fee Lazuardi & pembayaran' },
  { userId: 'USR-MGT-001', label: 'Manajemen Sekolah', desc: 'Akses baca & Executive Dashboard' },
];

export const LoginPage: React.FC<LoginPageProps> = ({ authStatus, onSuccess }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('Administrator STAR Lazuardi');
  const [email, setEmail] = useState('');
  const [bootstrapSecret, setBootstrapSecret] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authStatus.googleSsoEnabled || !authStatus.googleClientId || authStatus.needsBootstrap) return;

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      const container = document.getElementById('google-sso-btn');
      if (window.google && container) {
        window.google.accounts.id.initialize({
          client_id: authStatus.googleClientId,
          callback: async (response) => {
            setError(null);
            setLoading(true);
            try {
              await apiFetch('/api/auth/google', {
                method: 'POST',
                body: JSON.stringify({ idToken: response.credential }),
              });
              onSuccess();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Login Google gagal.');
            } finally {
              setLoading(false);
            }
          },
        });
        window.google.accounts.id.renderButton(container, {
          theme: 'outline',
          size: 'large',
          width: 340,
          text: 'signin_with',
        });
      }
    };
    document.body.appendChild(script);
    return () => {
      document.body.removeChild(script);
    };
  }, [authStatus.googleSsoEnabled, authStatus.googleClientId, authStatus.needsBootstrap, onSuccess]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiFetch('/api/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, username, password, bootstrapSecret }),
      });
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengaktifkan Super Admin.');
    } finally {
      setLoading(false);
    }
  };

  const handleInternalLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login gagal.');
    } finally {
      setLoading(false);
    }
  };

  const handleSandboxSwitch = async (userId: string) => {
    setError(null);
    setLoading(true);
    try {
      await apiFetch('/api/auth/sandbox-switch', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk sebagai akun pratinjau.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] flex flex-col justify-center py-8 px-4">
      <div className="max-w-4xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        {/* Left Brand Panel */}
        <div className="lg:col-span-5 bg-[#142B4A] text-white p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3">
              <StarLogo customLogoUrl={authStatus.settings?.app_logo_url} size={42} />
              <div>
                <h1 className="font-display text-xl font-bold tracking-tight">STAR</h1>
                <p className="text-xs text-[#E7BE55] font-medium">Lazuardi General Affairs</p>
              </div>
            </div>
            <h2 className="font-display text-2xl font-bold mt-8 leading-snug text-balance">
              Student Transportation &amp; Assisted Rides
            </h2>
            <p className="text-sm text-slate-300 mt-3 leading-relaxed">
              Sistem informasi terpadu pengelolaan layanan antar jemput, pendampingan,
              keselamatan siswa TK, SD, dan SMP, serta administrasi keuangan berbasis Google Sheets.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-white/10 space-y-2 text-xs text-slate-300">
            <p className="font-semibold text-[#E7BE55]">Safe Rides, Brighter Futures.</p>
            <p>
              Akses dibatasi sesuai peran pengguna. Pegawai internal menggunakan akun Google{' '}
              <span className="font-mono text-white">@{authStatus.allowedDomain}</span> yang terdaftar.
            </p>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center">
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#DC2626] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {authStatus.needsBootstrap ? (
            <div>
              <div className="flex items-center gap-2 text-[#1755CE] mb-2">
                <ShieldCheck className="w-5 h-5" />
                <span className="text-xs font-semibold uppercase tracking-wide">
                  Aktivasi Awal Sistem
                </span>
              </div>
              <h3 className="font-display text-lg font-bold text-[#142B4A]">
                Buat Akun Super Admin Pertama
              </h3>
              <p className="text-xs text-slate-500 mt-1 mb-5">
                Belum ada akun Super Admin aktif. Formulir ini otomatis terkunci permanen setelah akun pertama diaktifkan.
              </p>

              <form onSubmit={handleBootstrap} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nama Lengkap</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1755CE]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Username</label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="superadmin"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1755CE]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Email @{authStatus.allowedDomain} (Opsional)
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={`admin@${authStatus.allowedDomain}`}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1755CE]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Password (min. 8 karakter)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Buat password yang kuat"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1755CE]"
                  />
                </div>
                {authStatus.hasBootstrapSecret && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Kode Aktivasi Bootstrap
                    </label>
                    <input
                      type="password"
                      required
                      value={bootstrapSecret}
                      onChange={(e) => setBootstrapSecret(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1755CE]"
                    />
                  </div>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-[#1755CE] hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
                >
                  {loading ? 'Mengaktifkan...' : 'Aktifkan Super Admin & Masuk'}
                </button>
              </form>
            </div>
          ) : (
            <div>
              <h3 className="font-display text-lg font-bold text-[#142B4A]">Masuk ke Portal STAR</h3>
              <p className="text-xs text-slate-500 mt-1 mb-5">
                Gunakan akun Google sekolah atau akun internal yang dibuat oleh administrator.
              </p>

              {/* Google SSO */}
              <div className="mb-5">
                {authStatus.googleSsoEnabled ? (
                  <div id="google-sso-btn" className="min-h-[40px]" />
                ) : (
                  <div className="p-3 rounded-lg bg-[#F5F7FA] border border-slate-200 text-xs text-slate-600">
                    <span className="font-semibold text-[#142B4A]">Google Single Sign-On (@{authStatus.allowedDomain}):</span>{' '}
                    Atur <span className="font-mono">GOOGLE_CLIENT_ID</span> &amp;{' '}
                    <span className="font-mono">VITE_GOOGLE_CLIENT_ID</span> pada environment untuk mengaktifkan tombol Login Google.
                  </div>
                )}
              </div>

              <div className="relative flex py-2 items-center mb-4">
                <div className="flex-grow border-t border-slate-200" />
                <span className="flex-shrink mx-3 text-[11px] font-medium text-slate-400">
                  Atau Login Akun Internal
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <form onSubmit={handleInternalLogin} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Username atau Email
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Masukkan username internal"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1755CE]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan password"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1755CE]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-[#1755CE] hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
                >
                  {loading ? 'Memverifikasi...' : 'Masuk'}
                </button>
              </form>
            </div>
          )}

          {/* Sandbox Role Preview (only when Google Sheets env vars are unconfigured & non-production) */}
          {authStatus.mode === 'sandbox' && (
            <div className="mt-6 pt-5 border-t border-slate-200">
              <p className="text-[11px] font-semibold text-[#D97706] mb-2">
                Mode Sandbox Pratinjau — Uji Peran (Data Fiktif)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {SANDBOX_ROLES.map((sr) => (
                  <button
                    key={sr.userId}
                    type="button"
                    disabled={loading}
                    onClick={() => handleSandboxSwitch(sr.userId)}
                    className="text-left px-3 py-2 rounded-lg border border-slate-200 hover:border-[#1755CE] hover:bg-blue-50/40 transition-colors"
                  >
                    <p className="text-xs font-semibold text-[#142B4A]">{sr.label}</p>
                    <p className="text-[11px] text-slate-500 truncate">{sr.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
