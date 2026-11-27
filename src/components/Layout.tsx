import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  Bus,
  CalendarDays,
  CarFront,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  DatabaseBackup,
  FileSpreadsheet,
  FileText,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Map,
  MapPin,
  Menu,
  PhoneCall,
  Receipt,
  Route,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
  UploadCloud,
  UserCheck,
  UserCog,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateTimeID } from '../lib/format';
import { GoogleSignInButton, signInGoogleSheets } from '../lib/googleWorkspace';
import { BootstrapResponse, PermissionMap, ROLE_LABELS, UserProfile } from '../types';
import { StarLogo } from './StarLogo';
import { Modal } from './ui/Modal';
import { useToast } from './ui/Toast';

export interface NavItem {
  id: string;
  label: string;
  path: string;
  module: string;
  icon: React.ReactNode;
}

export interface NavGroup {
  group: string;
  items: NavItem[];
}

export const MENU_GROUPS: NavGroup[] = [
  {
    group: 'DASHBOARD',
    items: [
      { id: 'overview', label: 'Overview', path: '/dashboard', module: 'dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
      { id: 'monitoring', label: 'Monitoring Harian', path: '/monitoring', module: 'monitoring', icon: <Activity className="w-4 h-4" /> },
      { id: 'executive', label: 'Executive Dashboard', path: '/executive', module: 'executive', icon: <BarChart3 className="w-4 h-4" /> },
    ],
  },
  {
    group: 'MASTER DATA',
    items: [
      { id: 'students', label: 'Data Siswa', path: '/master/students', module: 'students', icon: <Users className="w-4 h-4" /> },
      { id: 'guardians', label: 'Orang Tua/Wali', path: '/master/guardians', module: 'guardians', icon: <PhoneCall className="w-4 h-4" /> },
      { id: 'drivers', label: 'Data Pengemudi', path: '/master/drivers', module: 'drivers', icon: <UserCheck className="w-4 h-4" /> },
      { id: 'assistants', label: 'Data Pendamping', path: '/master/assistants', module: 'assistants', icon: <UserCog className="w-4 h-4" /> },
      { id: 'vehicles', label: 'Data Kendaraan', path: '/master/vehicles', module: 'vehicles', icon: <Bus className="w-4 h-4" /> },
      { id: 'areas', label: 'Data Wilayah', path: '/master/areas', module: 'areas', icon: <MapPin className="w-4 h-4" /> },
      { id: 'routes', label: 'Data Rute', path: '/master/routes', module: 'routes', icon: <Route className="w-4 h-4" /> },
      { id: 'service-types', label: 'Jenis Layanan', path: '/master/service-types', module: 'service_types', icon: <Tag className="w-4 h-4" /> },
      { id: 'tariffs', label: 'Tarif Layanan', path: '/master/tariffs', module: 'tariffs', icon: <Wallet className="w-4 h-4" /> },
      { id: 'calendar', label: 'Kalender Operasional', path: '/master/calendar', module: 'calendar', icon: <CalendarDays className="w-4 h-4" /> },
    ],
  },
  {
    group: 'OPERASIONAL',
    items: [
      { id: 'assignments', label: 'Penempatan Siswa', path: '/ops/assignments', module: 'assignments', icon: <Map className="w-4 h-4" /> },
      { id: 'trips', label: 'Jadwal & Perjalanan', path: '/ops/trips', module: 'trips', icon: <CarFront className="w-4 h-4" /> },
      { id: 'attendance', label: 'Absensi Harian', path: '/ops/attendance', module: 'attendance', icon: <ClipboardCheck className="w-4 h-4" /> },
      { id: 'monthly-attendance', label: 'Rekap Absensi Bulanan', path: '/ops/monthly-attendance', module: 'monthly_attendance', icon: <FileSpreadsheet className="w-4 h-4" /> },
      { id: 'service-changes', label: 'Perubahan Layanan', path: '/ops/changes', module: 'service_changes', icon: <History className="w-4 h-4" /> },
      { id: 'replacements', label: 'Kendaraan Pengganti', path: '/ops/replacements', module: 'replacements', icon: <Bus className="w-4 h-4" /> },
    ],
  },
  {
    group: 'STAR CARE',
    items: [
      { id: 'checklist', label: 'Checklist & Keselamatan', path: '/care/checklist', module: 'star_care', icon: <ShieldCheck className="w-4 h-4" /> },
      { id: 'handovers', label: 'Naik/Turun & Serah Terima', path: '/care/handovers', module: 'star_care', icon: <Sparkles className="w-4 h-4" /> },
      { id: 'inspections', label: 'Pemeriksaan & Perbaikan', path: '/care/inspections', module: 'inspections', icon: <Wrench className="w-4 h-4" /> },
      { id: 'incidents', label: 'Insiden & Kendala', path: '/care/incidents', module: 'incidents', icon: <ShieldAlert className="w-4 h-4" /> },
      { id: 'emergency', label: 'Kontak Darurat', path: '/care/emergency', module: 'emergency_contacts', icon: <PhoneCall className="w-4 h-4" /> },
    ],
  },
  {
    group: 'BILLING & FINANCE',
    items: [
      { id: 'billing-rules', label: 'Aturan & Simulasi Tarif', path: '/finance/rules', module: 'billing_rules', icon: <Settings className="w-4 h-4" /> },
      { id: 'invoices', label: 'Tagihan Bulanan', path: '/finance/invoices', module: 'invoices', icon: <Receipt className="w-4 h-4" /> },
      { id: 'fees', label: 'Fee Lazuardi', path: '/finance/fees', module: 'fees', icon: <Building2 className="w-4 h-4" /> },
      { id: 'driver-recap', label: 'Rekap Pengemudi/Mitra', path: '/finance/driver-recap', module: 'driver_recap', icon: <Users className="w-4 h-4" /> },
      { id: 'payments', label: 'Pembayaran & Piutang', path: '/finance/payments', module: 'payments', icon: <Wallet className="w-4 h-4" /> },
    ],
  },
  {
    group: 'REPORTS',
    items: [
      { id: 'reports', label: 'Pusat Laporan & Export', path: '/reports', module: 'reports', icon: <FileText className="w-4 h-4" /> },
    ],
  },
  {
    group: 'ADMINISTRATION',
    items: [
      { id: 'users', label: 'Manajemen Pengguna', path: '/admin/users', module: 'users', icon: <Users className="w-4 h-4" /> },
      { id: 'permissions', label: 'Hak Akses Role', path: '/admin/permissions', module: 'permissions', icon: <KeyRound className="w-4 h-4" /> },
      { id: 'import', label: 'Import Data Excel', path: '/admin/import', module: 'import', icon: <UploadCloud className="w-4 h-4" /> },
      { id: 'audit', label: 'Audit Log', path: '/admin/audit', module: 'audit', icon: <History className="w-4 h-4" /> },
      { id: 'backup', label: 'Backup, Restore & Rollover', path: '/admin/backup', module: 'backup', icon: <DatabaseBackup className="w-4 h-4" /> },
      { id: 'settings', label: 'Pengaturan Sistem', path: '/admin/settings', module: 'settings', icon: <Settings className="w-4 h-4" /> },
    ],
  },
];

interface LayoutProps {
  user: UserProfile;
  permissions: PermissionMap;
  bootstrap: BootstrapResponse;
  needsSheetsReconnect?: boolean;
  oauthSpreadsheetTitle?: string;
  currentPath: string;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onRefreshBootstrap: () => void;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  user,
  permissions,
  bootstrap,
  needsSheetsReconnect = false,
  oauthSpreadsheetTitle,
  currentPath,
  onNavigate,
  onLogout,
  onRefreshBootstrap,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(
    user.must_change_password === 'true'
  );
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);
  const { showToast } = useToast();

  const visibleGroups = useMemo(() => {
    const assistantDisabled = bootstrap.settings.assistant_module_enabled === 'false';
    const paymentDisabled = bootstrap.settings.payment_module_enabled === 'false';

    return MENU_GROUPS.map((grp) => ({
      ...grp,
      items: grp.items.filter((item) => {
        if (assistantDisabled && item.id === 'assistants') return false;
        if (paymentDisabled && item.id === 'payments') return false;
        if (user.role === 'super_admin') return true;
        return Boolean(permissions[item.module]?.read);
      }),
    })).filter((grp) => grp.items.length > 0);
  }, [permissions, user.role, bootstrap.settings]);

  const activeBreadcrumb = useMemo(() => {
    for (const grp of MENU_GROUPS) {
      const found = grp.items.find((i) => currentPath === i.path || currentPath.startsWith(`${i.path}/`));
      if (found) return { group: grp.group, label: found.label };
    }
    return { group: 'DASHBOARD', label: 'Overview' };
  }, [currentPath]);

  const unreadNotifs = bootstrap.notifications.filter((n) => n.is_read !== 'true');

  const markAllRead = async () => {
    try {
      await apiFetch('/api/notifications/read', { method: 'POST', body: JSON.stringify({}) });
      onRefreshBootstrap();
    } catch {
      // ignore
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPw(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      showToast('Password berhasil diperbarui.', 'success');
      setPasswordModalOpen(false);
      setCurrentPassword('');
      setNewPassword('');
      onRefreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah password.', 'error');
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-[#F5F7FA] text-[#142B4A]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col bg-[#142B4A] text-white shrink-0 transition-all duration-200 border-r border-[#1E3A63] no-print ${
          collapsed ? 'w-[68px]' : 'w-[244px]'
        }`}
      >
        <div className="h-14 px-3.5 flex items-center justify-between border-b border-white/10">
          <button
            type="button"
            onClick={() => onNavigate('/dashboard')}
            className="flex items-center gap-2.5 min-w-0 text-left"
          >
            <StarLogo customLogoUrl={bootstrap.settings.app_logo_url} size={32} />
            {!collapsed && (
              <div className="min-w-0">
                <p className="font-display font-bold text-sm tracking-tight leading-none text-white">
                  STAR
                </p>
                <p className="text-[10px] text-slate-300 truncate mt-0.5">
                  Lazuardi General Affairs
                </p>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
            aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-4">
          {visibleGroups.map((grp) => (
            <div key={grp.group}>
              {!collapsed && (
                <p className="px-2.5 mb-1.5 text-[10px] font-semibold tracking-wider text-slate-400">
                  {grp.group}
                </p>
              )}
              <div className="space-y-0.5">
                {grp.items.map((item) => {
                  const active = currentPath === item.path;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate(item.path)}
                      title={collapsed ? item.label : undefined}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#1755CE] text-white'
                          : 'text-slate-300 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      <span className="shrink-0">{item.icon}</span>
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-white/10">
          {!collapsed ? (
            <div className="text-[11px] text-slate-300 space-y-0.5">
              <p className="font-medium text-white truncate">{user.full_name}</p>
              <p className="text-slate-400 truncate">{ROLE_LABELS[user.role]}</p>
            </div>
          ) : (
            <div className="flex justify-center">
              <span className="text-xs font-bold text-[#E7BE55]">
                {user.full_name.slice(0, 2).toUpperCase()}
              </span>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#142B4A]/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#142B4A] text-white flex flex-col h-full z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <StarLogo customLogoUrl={bootstrap.settings.app_logo_url} size={30} />
                <span className="font-display font-bold text-sm">STAR Lazuardi</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-4">
              {visibleGroups.map((grp) => (
                <div key={grp.group}>
                  <p className="px-2.5 mb-1 text-[10px] font-semibold tracking-wider text-slate-400">
                    {grp.group}
                  </p>
                  <div className="space-y-0.5">
                    {grp.items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onNavigate(item.path);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium ${
                          currentPath === item.path
                            ? 'bg-[#1755CE] text-white'
                            : 'text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {item.icon}
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (3 zones: Breadcrumb left, single workspace mode/period indicator, notifications + user actions right) */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className="font-semibold text-[#142B4A] whitespace-nowrap">STAR</span>
              <span className="text-slate-300">/</span>
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
                {activeBreadcrumb.group}
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-medium text-[#1755CE] truncate">{activeBreadcrumb.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {bootstrap.mode === 'sandbox' && (
              <div className="hidden md:flex items-center gap-2">
                <span className="text-[11px] font-medium text-[#D97706] whitespace-nowrap">
                  Mode Sandbox · {bootstrap.settings.active_academic_year || '2026/2027'}
                </span>
                {(user.role === 'super_admin' || Boolean(permissions.settings?.update)) && (
                  <button
                    type="button"
                    onClick={() => onNavigate('/admin/settings')}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-[#1755CE] text-white rounded-md hover:bg-blue-700 whitespace-nowrap"
                  >
                    Buat / Hubungkan Google Sheet
                  </button>
                )}
              </div>
            )}
            {bootstrap.mode === 'google_sheets' && (
              <span className="hidden md:inline text-[11px] font-medium text-[#16A34A] whitespace-nowrap">
                Google Sheets Aktif
              </span>
            )}

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
                aria-label="Notifikasi"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifs.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadNotifs.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-xl z-40">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#142B4A]">
                      Pusat Notifikasi ({unreadNotifs.length} belum dibaca)
                    </span>
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="text-[11px] font-medium text-[#1755CE] hover:underline"
                    >
                      Tandai dibaca
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {bootstrap.notifications.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500 text-center">
                        Tidak ada notifikasi saat ini.
                      </p>
                    ) : (
                      bootstrap.notifications.slice(0, 12).map((n) => (
                        <div
                          key={n.notification_id}
                          className={`px-4 py-3 text-xs ${n.is_read !== 'true' ? 'bg-blue-50/40' : ''}`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                            <span className="font-medium text-[#1755CE]">{n.category}</span>
                            <span>{formatDateTimeID(n.created_at)}</span>
                          </div>
                          <p className="font-semibold text-[#142B4A] mt-0.5">{n.title}</p>
                          <p className="text-slate-600 mt-0.5 leading-snug">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User menu */}
            <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
              <button
                type="button"
                onClick={() => setPasswordModalOpen(true)}
                className="text-right hidden sm:block hover:opacity-80"
                title="Ubah Password Akun"
              >
                <p className="text-xs font-semibold text-[#142B4A] leading-none">{user.full_name}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {ROLE_LABELS[user.role]}
                </p>
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                title="Keluar dari STAR"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Keluar</span>
              </button>
            </div>
          </div>
        </header>

        {/* Reconnect banner when OAuth Google Sheet is linked but browser reloaded */}
        {needsSheetsReconnect && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 lg:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 no-print">
            <p className="text-xs text-amber-900">
              Database Google Sheets <strong>{oauthSpreadsheetTitle || 'STAR Lazuardi'}</strong> telah terhubung, namun sesi Google perlu disambungkan ulang setelah halaman dimuat ulang.
            </p>
            <GoogleSignInButton
              label="Sambungkan Ulang Google Sheets"
              onClick={async () => {
                try {
                  await signInGoogleSheets();
                  showToast('Tersambung kembali ke Google Sheets.', 'success');
                  onRefreshBootstrap();
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Gagal menyambung ke Google Sheets.', 'error');
                }
              }}
            />
          </div>
        )}

        {/* Page Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>

        {/* Quiet Footer */}
        <footer className="px-6 py-3 border-t border-slate-200 bg-white text-[11px] text-slate-500 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 no-print">
          <span>
            STAR — Student Transportation &amp; Assisted Rides · Transportasi dan Pendampingan Siswa
          </span>
          <span>Lazuardi General Affairs · Safe Rides, Brighter Futures.</span>
        </footer>
      </div>

      {/* Password Change Modal */}
      <Modal
        open={passwordModalOpen}
        onClose={() => {
          if (user.must_change_password !== 'true') setPasswordModalOpen(false);
        }}
        title={user.must_change_password === 'true' ? 'Wajib Ganti Password Awal' : 'Ubah Password Akun'}
        subtitle="Gunakan minimal 8 karakter untuk keamanan akun STAR Anda."
        size="md"
      >
        <form onSubmit={handlePasswordChange} className="space-y-4">
          {user.must_change_password === 'true' && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Demi keamanan, Anda diwajibkan mengganti password awal sebelum melanjutkan operasional.
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Password Saat Ini</label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1755CE]"
              placeholder="Kosongkan jika belum memiliki password internal"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Password Baru</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1755CE]"
              placeholder="Minimal 8 karakter"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            {user.must_change_password !== 'true' && (
              <button
                type="button"
                onClick={() => setPasswordModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Batal
              </button>
            )}
            <button
              type="submit"
              disabled={savingPw}
              className="px-4 py-2 text-xs font-semibold bg-[#1755CE] text-white rounded-lg hover:bg-blue-700 disabled:opacity-60"
            >
              {savingPw ? 'Menyimpan...' : 'Simpan Password'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
