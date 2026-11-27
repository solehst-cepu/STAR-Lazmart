import React, { useCallback, useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { DriverMobileApp } from './components/DriverMobileApp';
import { Layout, MENU_GROUPS } from './components/Layout';
import { StarLogo } from './components/StarLogo';
import { ToastProvider, useToast } from './components/ui/Toast';
import { apiFetch } from './lib/api';
import { initGoogleWorkspaceAuth } from './lib/googleWorkspace';
import { AdminPages } from './pages/AdminPages';
import { DashboardPage } from './pages/DashboardPage';
import { ExecutivePage } from './pages/ExecutivePage';
import { FinancePages } from './pages/FinancePages';
import { LoginPage } from './pages/LoginPage';
import { MasterDataPages } from './pages/MasterDataPages';
import { MonitoringPage } from './pages/MonitoringPage';
import { OperationsPages } from './pages/OperationsPages';
import { ReportsPage } from './pages/ReportsPage';
import { StarCarePages } from './pages/StarCarePages';
import { AuthStatusResponse, BootstrapResponse } from './types';

function readHashPath(): string {
  const raw = window.location.hash.replace(/^#/, '');
  return raw && raw.startsWith('/') ? raw : '/dashboard';
}

const AppContent: React.FC = () => {
  const { showToast } = useToast();
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [currentPath, setCurrentPath] = useState<string>(readHashPath);

  useEffect(() => {
    const onHashChange = () => setCurrentPath(readHashPath());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((path: string) => {
    const target = path.startsWith('/') ? path : `/${path}`;
    window.location.hash = target;
    setCurrentPath(target);
  }, []);

  const loadSessionAndBootstrap = useCallback(async () => {
    setLoadingAuth(true);
    setAuthError(null);
    try {
      const status = await apiFetch<AuthStatusResponse>('/api/auth/status');
      setAuthStatus(status);
      if (status.user) {
        const boot = await apiFetch<BootstrapResponse>('/api/bootstrap');
        setBootstrap(boot);
      } else {
        setBootstrap(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memeriksa sesi aplikasi.';
      setAuthError(msg);
      showToast(msg, 'error');
    } finally {
      setLoadingAuth(false);
    }
  }, [showToast]);

  useEffect(() => {
    const unsub = initGoogleWorkspaceAuth(
      () => {
        // Refresh status if token becomes available in memory
        loadSessionAndBootstrap();
      },
      () => {
        // Token cleared on sign-out
      }
    );
    return () => unsub();
  }, [loadSessionAndBootstrap]);

  useEffect(() => {
    loadSessionAndBootstrap();
  }, [loadSessionAndBootstrap]);

  const refreshBootstrap = useCallback(async () => {
    try {
      const [status, boot] = await Promise.all([
        apiFetch<AuthStatusResponse>('/api/auth/status'),
        apiFetch<BootstrapResponse>('/api/bootstrap'),
      ]);
      setAuthStatus(status);
      setBootstrap(boot);
    } catch {
      // ignore background refresh error
    }
  }, []);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setBootstrap(null);
    await loadSessionAndBootstrap();
  };

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-[#142B4A] text-white flex flex-col items-center justify-center p-6">
        <StarLogo size={52} />
        <p className="mt-4 font-display font-semibold text-base tracking-tight">
          STAR — Student Transportation &amp; Assisted Rides
        </p>
        <p className="mt-1 text-xs text-slate-300">Memuat workspace operasional Lazuardi...</p>
      </div>
    );
  }

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-[#142B4A] text-white flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-md bg-white text-slate-800 rounded-2xl p-6 shadow-xl border border-slate-200 text-center">
          <div className="flex justify-center">
            <StarLogo size={48} />
          </div>
          <h1 className="mt-3 font-display font-bold text-base text-[#142B4A]">
            Koneksi ke Layanan STAR Terkendala
          </h1>
          <p className="mt-2 text-xs text-slate-600 leading-relaxed">
            {authError || 'Layanan API belum merespons. Pastikan deploy backend dan konfigurasi server sudah aktif.'}
          </p>
          <button
            type="button"
            onClick={() => loadSessionAndBootstrap()}
            className="mt-5 px-4 py-2 text-xs font-semibold bg-[#1755CE] text-white rounded-lg hover:bg-blue-700"
          >
            Muat Ulang
          </button>
        </div>
      </div>
    );
  }

  if (!authStatus.user || !bootstrap) {
    return <LoginPage authStatus={authStatus} onSuccess={loadSessionAndBootstrap} />;
  }

  const user = authStatus.user;

  // Dedicated mobile-first interface for Pengemudi & Petugas Pendamping (§44)
  if (user.role === 'pengemudi' || user.role === 'pendamping') {
    return (
      <DriverMobileApp
        user={user}
        bootstrap={bootstrap}
        onLogout={handleLogout}
      />
    );
  }

  const permissions = bootstrap.permissions || authStatus.permissions || {};

  // Determine required module for current route
  const matchedNavItem = MENU_GROUPS.flatMap((g) => g.items).find(
    (item) => currentPath === item.path || currentPath.startsWith(`${item.path}/`)
  );
  const canAccessRoute =
    user.role === 'super_admin' ||
    !matchedNavItem ||
    Boolean(permissions[matchedNavItem.module]?.read);

  const renderPage = () => {
    if (!canAccessRoute) {
      return (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-lg mx-auto mt-8">
          <ShieldAlert className="w-10 h-10 text-[#DC2626] mx-auto" />
          <h2 className="mt-3 text-base font-bold text-[#142B4A]">
            Akses Modul Dibatasi
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Role Anda saat ini tidak memiliki izin untuk membuka halaman ini.
          </p>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="mt-4 px-4 py-2 text-xs font-semibold bg-[#1755CE] text-white rounded-lg hover:bg-blue-700"
          >
            Kembali ke Dashboard
          </button>
        </div>
      );
    }

    if (currentPath === '/monitoring') return <MonitoringPage />;
    if (currentPath === '/executive') return <ExecutivePage user={user} />;
    if (currentPath === '/reports') {
      return <ReportsPage user={user} permissions={permissions} bootstrap={bootstrap} />;
    }

    if (currentPath.startsWith('/master/')) {
      const subRoute = currentPath.replace('/master/', '');
      return (
        <MasterDataPages
          subRoute={subRoute}
          user={user}
          permissions={permissions}
          bootstrap={bootstrap}
          onRefreshBootstrap={refreshBootstrap}
        />
      );
    }

    if (currentPath.startsWith('/ops/')) {
      const subRoute = currentPath.replace('/ops/', '');
      return (
        <OperationsPages
          subRoute={subRoute}
          user={user}
          permissions={permissions}
          bootstrap={bootstrap}
        />
      );
    }

    if (currentPath.startsWith('/care/')) {
      const subRoute = currentPath.replace('/care/', '');
      return <StarCarePages subRoute={subRoute} user={user} bootstrap={bootstrap} />;
    }

    if (currentPath.startsWith('/finance/')) {
      const subRoute = currentPath.replace('/finance/', '');
      return <FinancePages subRoute={subRoute} user={user} />;
    }

    if (currentPath.startsWith('/admin/')) {
      const subRoute = currentPath.replace('/admin/', '');
      return (
        <AdminPages
          subRoute={subRoute}
          user={user}
          bootstrap={bootstrap}
          onRefreshBootstrap={refreshBootstrap}
        />
      );
    }

    return <DashboardPage bootstrap={bootstrap} />;
  };

  return (
    <Layout
      user={user}
      permissions={permissions}
      bootstrap={bootstrap}
      needsSheetsReconnect={Boolean(authStatus.needsSheetsReconnect)}
      oauthSpreadsheetTitle={authStatus.oauthSpreadsheet?.title}
      currentPath={currentPath}
      onNavigate={navigate}
      onLogout={handleLogout}
      onRefreshBootstrap={refreshBootstrap}
    >
      {renderPage()}
    </Layout>
  );
};

export function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  );
}

export default App;
