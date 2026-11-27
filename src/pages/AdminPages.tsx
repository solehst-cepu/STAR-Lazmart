import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Link2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Unlink,
  Upload,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { ConfirmDialog, Modal } from '../components/ui/Modal';
import { StatusText } from '../components/ui/StatusText';
import { useToast } from '../components/ui/Toast';
import { apiFetch } from '../lib/api';
import {
  analyzeExcelSheet,
  downloadSampleOperationalExcel,
  ExcelWorkbookAnalysis,
} from '../lib/excelImport';
import { formatDateTimeID, todayJakartaISO } from '../lib/format';
import {
  getConnectedGoogleUser,
  getSheetsAccessToken,
  GoogleSignInButton,
  signInGoogleSheets,
  signOutGoogleSheets,
} from '../lib/googleWorkspace';
import { BootstrapResponse, OAuthSpreadsheetInfo, ROLE_LABELS, UserProfile, UserRole } from '../types';
import { InputField, SelectField } from './MasterDataPages';

interface AdminPagesProps {
  subRoute: string;
  user: UserProfile;
  bootstrap: BootstrapResponse;
  onRefreshBootstrap: () => void;
}

export const AdminPages: React.FC<AdminPagesProps> = ({
  subRoute,
  user,
  bootstrap,
  onRefreshBootstrap,
}) => {
  const { showToast } = useToast();

  if (subRoute === 'users') {
    return <UsersAdminView bootstrap={bootstrap} user={user} showToast={showToast} />;
  }
  if (subRoute === 'permissions') {
    return <PermissionsMatrixView showToast={showToast} onRefreshBootstrap={onRefreshBootstrap} />;
  }
  if (subRoute === 'import') {
    return <ExcelImportWizardView showToast={showToast} onRefreshBootstrap={onRefreshBootstrap} />;
  }
  if (subRoute === 'audit') {
    return <AuditLogsView user={user} showToast={showToast} />;
  }
  if (subRoute === 'backup') {
    return <BackupRolloverView bootstrap={bootstrap} showToast={showToast} onRefreshBootstrap={onRefreshBootstrap} />;
  }
  return <SettingsAndDbView showToast={showToast} onRefreshBootstrap={onRefreshBootstrap} />;
};

// ============================================================================
// 1. USERS MANAGEMENT
// ============================================================================
const UsersAdminView: React.FC<{
  bootstrap: BootstrapResponse;
  user: UserProfile;
  showToast: (m: string, t?: 'success' | 'error' | 'warning' | 'info') => void;
}> = ({ bootstrap, user, showToast }) => {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [form, setForm] = useState<Record<string, string>>({
    role: 'admin_ga',
    school_unit: 'Semua',
    status: 'Aktif',
  });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ users: UserProfile[] }>('/api/admin/users');
      setUsers(res.users || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data pengguna.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setEditing(null);
    setForm({ role: 'admin_ga', school_unit: 'Semua', status: 'Aktif' });
    setModalOpen(true);
  };

  const openEdit = (u: UserProfile) => {
    setEditing(u);
    setForm({
      full_name: u.full_name,
      email: u.email,
      username: u.username,
      role: u.role,
      driver_id: u.driver_id || '',
      assistant_id: u.assistant_id || '',
      school_unit: u.school_unit || 'Semua',
      status: u.status || 'Aktif',
      reset_password: '',
    });
    setModalOpen(true);
  };

  const saveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`/api/admin/users/${editing.user_id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        showToast('Akun pengguna berhasil diperbarui.', 'success');
      } else {
        await apiFetch('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        showToast('Akun pengguna baru berhasil dibuat.', 'success');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengguna.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const cols: DataColumn<UserProfile>[] = [
    { key: 'full_name', header: 'Nama Lengkap', sortable: true, sortValue: (r) => r.full_name, exportValue: (r) => r.full_name, render: (r) => <span className="font-medium">{r.full_name}</span> },
    { key: 'username', header: 'Username', sortable: true, sortValue: (r) => r.username, exportValue: (r) => r.username, render: (r) => <span className="font-mono text-[11px]">{r.username}</span> },
    { key: 'email', header: 'Email SSO', exportValue: (r) => r.email || '-', render: (r) => r.email || <span className="text-slate-400">Akun Internal</span> },
    { key: 'role', header: 'Role', sortable: true, sortValue: (r) => r.role, exportValue: (r) => ROLE_LABELS[r.role] || r.role, render: (r) => ROLE_LABELS[r.role] || r.role },
    { key: 'link', header: 'Tautan Driver/Pendamping', exportValue: (r) => r.driver_id || r.assistant_id || '-', render: (r) => r.driver_id || r.assistant_id || '-' },
    { key: 'last_login_at', header: 'Login Terakhir', exportValue: (r) => formatDateTimeID(r.last_login_at), render: (r) => formatDateTimeID(r.last_login_at) },
    { key: 'status', header: 'Status', sortable: true, sortValue: (r) => r.status, exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
    {
      key: 'actions',
      header: 'Aksi',
      render: (r) => (
        <button
          type="button"
          onClick={() => openEdit(r)}
          className="text-xs font-medium text-[#1755CE] hover:underline"
        >
          Edit / Reset PW
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <DataTable
        title="Manajemen Pengguna STAR"
        subtitle="Kelola akun Google SSO (@lazuardi.sch.id) dan akun internal pengemudi/pendamping/staf"
        data={users}
        columns={cols}
        rowKey={(r) => r.user_id}
        loading={loading}
        onRefresh={load}
        canExport
        exportModule="users"
        exportFilename="STAR_Daftar_Pengguna"
        printedBy={user.full_name}
        primaryAction={
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#1755CE] text-white rounded-lg hover:bg-blue-700"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Pengguna</span>
          </button>
        }
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Pengguna: ${editing.full_name}` : 'Tambah Pengguna Baru'}
        subtitle="Password disimpan aman menggunakan hash scrypt dan tidak pernah ditampilkan kembali."
      >
        <form onSubmit={saveUser} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <InputField label="Nama Lengkap" value={form.full_name || ''} onChange={(v) => setForm({ ...form, full_name: v })} required />
            <InputField label="Username" value={form.username || ''} onChange={(v) => setForm({ ...form, username: v })} required disabled={Boolean(editing)} />
            <InputField label="Email Google (@lazuardi.sch.id, opsional)" value={form.email || ''} onChange={(v) => setForm({ ...form, email: v })} placeholder="nama@lazuardi.sch.id" />
            <SelectField
              label="Role Akses"
              value={form.role || 'admin_ga'}
              onChange={(v) => setForm({ ...form, role: v })}
              options={(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
            />
            {form.role === 'pengemudi' && (
              <SelectField
                label="Tautkan ke Data Pengemudi"
                value={form.driver_id || ''}
                onChange={(v) => setForm({ ...form, driver_id: v })}
                options={bootstrap.lookups.drivers.map((d) => ({ value: d.driver_id, label: `${d.full_name} (${d.driver_id})` }))}
              />
            )}
            {form.role === 'pendamping' && (
              <SelectField
                label="Tautkan ke Data Pendamping"
                value={form.assistant_id || ''}
                onChange={(v) => setForm({ ...form, assistant_id: v })}
                options={bootstrap.lookups.assistants.map((a) => ({ value: a.assistant_id, label: `${a.full_name} (${a.assistant_id})` }))}
              />
            )}
            <SelectField
              label="Unit Sekolah"
              value={form.school_unit || 'Semua'}
              onChange={(v) => setForm({ ...form, school_unit: v })}
              options={['Semua', 'TK', 'SD', 'SMP'].map((u) => ({ value: u, label: u }))}
            />
            {editing && (
              <SelectField
                label="Status Akun"
                value={form.status || 'Aktif'}
                onChange={(v) => setForm({ ...form, status: v })}
                options={[{ value: 'Aktif', label: 'Aktif' }, { value: 'Nonaktif', label: 'Nonaktif' }]}
              />
            )}
            {!editing ? (
              <InputField
                label="Password Awal (min. 8 karakter jika non-SSO)"
                type="password"
                value={form.password || ''}
                onChange={(v) => setForm({ ...form, password: v })}
                required={!form.email}
              />
            ) : (
              <InputField
                label="Reset Password Baru (opsional, min. 8 karakter)"
                type="password"
                value={form.reset_password || ''}
                onChange={(v) => setForm({ ...form, reset_password: v })}
                placeholder="Kosongkan jika tidak reset"
              />
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg">
              Batal
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold bg-[#1755CE] text-white rounded-lg hover:bg-blue-700 disabled:opacity-60">
              {saving ? 'Menyimpan...' : 'Simpan Pengguna'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

// ============================================================================
// 2. ROLE PERMISSIONS MATRIX
// ============================================================================
const PermissionsMatrixView: React.FC<{
  showToast: (m: string, t?: 'success' | 'error' | 'warning' | 'info') => void;
  onRefreshBootstrap: () => void;
}> = ({ showToast, onRefreshBootstrap }) => {
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [selectedRole, setSelectedRole] = useState<UserRole>('admin_ga');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ permissions: Record<string, string>[] }>('/api/admin/permissions');
      setRows(res.permissions || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat matriks hak akses.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const roleRows = useMemo(() => rows.filter((r) => r.role === selectedRole), [rows, selectedRole]);

  const togglePerm = async (
    row: Record<string, string>,
    field: 'can_read' | 'can_create' | 'can_update' | 'can_delete' | 'can_export'
  ) => {
    const nextVal = row[field] !== 'true';
    const payload = {
      permission_id: row.permission_id,
      can_read: field === 'can_read' ? nextVal : row.can_read === 'true',
      can_create: field === 'can_create' ? nextVal : row.can_create === 'true',
      can_update: field === 'can_update' ? nextVal : row.can_update === 'true',
      can_delete: field === 'can_delete' ? nextVal : row.can_delete === 'true',
      can_export: field === 'can_export' ? nextVal : row.can_export === 'true',
    };
    try {
      await apiFetch('/api/admin/permissions', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setRows((prev) =>
        prev.map((r) =>
          r.permission_id === row.permission_id
            ? {
                ...r,
                can_read: String(payload.can_read),
                can_create: String(payload.can_create),
                can_update: String(payload.can_update),
                can_delete: String(payload.can_delete),
                can_export: String(payload.can_export),
              }
            : r
        )
      );
      showToast(`Hak akses modul ${row.module_name} diperbarui.`, 'success');
      onRefreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan hak akses.', 'error');
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-base font-bold text-[#142B4A] font-display flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#1755CE]" />
            <span>Matriks Hak Akses Role (RBAC Dinamis)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Atur izin Baca, Tambah, Ubah, Hapus, dan Ekspor per modul pada worksheet ROLE_PERMISSIONS.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setSelectedRole(r)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                selectedRole === r
                  ? 'bg-[#1755CE] text-white'
                  : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {ROLE_LABELS[r]}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-9 bg-slate-100 rounded animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F5F7FA] border-b border-slate-200 text-slate-600">
                <th className="px-4 py-2.5 font-semibold">Modul</th>
                <th className="px-4 py-2.5 text-center font-semibold">Baca</th>
                <th className="px-4 py-2.5 text-center font-semibold">Tambah</th>
                <th className="px-4 py-2.5 text-center font-semibold">Ubah</th>
                <th className="px-4 py-2.5 text-center font-semibold">Hapus</th>
                <th className="px-4 py-2.5 text-center font-semibold">Ekspor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {roleRows.map((row) => (
                <tr key={row.permission_id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono text-[11px] font-medium text-[#142B4A]">
                    {row.module_name}
                  </td>
                  {(['can_read', 'can_create', 'can_update', 'can_delete', 'can_export'] as const).map(
                    (field) => (
                      <td key={field} className="px-4 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={row[field] === 'true'}
                          disabled={selectedRole === 'super_admin' || (selectedRole === 'manajemen' && field !== 'can_read' && field !== 'can_export')}
                          onChange={() => togglePerm(row, field)}
                          className="w-4 h-4 rounded border-slate-300 text-[#1755CE] disabled:opacity-40"
                        />
                      </td>
                    )
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 3. EXCEL IMPORT WIZARD (Full RESOURCES DATA ANTARA JEMPUT.xlsx support)
// ============================================================================
const ExcelImportWizardView: React.FC<{
  showToast: (m: string, t?: 'success' | 'error' | 'warning' | 'info') => void;
  onRefreshBootstrap: () => void;
}> = ({ showToast, onRefreshBootstrap }) => {
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [fileName, setFileName] = useState('');
  const [selectedSheet, setSelectedSheet] = useState('');
  const [period, setPeriod] = useState(todayJakartaISO().slice(0, 7));
  const [importMode, setImportMode] = useState('Full Migration');
  const [conflictStrategy, setConflictStrategy] = useState<'keep_old' | 'use_new' | 'merge_by_name' | 'skip'>('use_new');
  const [analysis, setAnalysis] = useState<ExcelWorkbookAnalysis | null>(null);
  const [committing, setCommitting] = useState(false);
  const [logs, setLogs] = useState<Record<string, string>[]>([]);

  const loadLogs = useCallback(async () => {
    try {
      const res = await apiFetch<{ logs: Record<string, string>[] }>('/api/admin/import/logs');
      setLogs(res.logs || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const runAnalyze = useCallback(
    (wb: XLSX.WorkBook, fName: string, sheetName: string, per: string) => {
      const [yr, mo] = per.split('-').map(Number);
      const res = analyzeExcelSheet(wb, fName, sheetName, yr || 2026, mo || 11);
      setAnalysis(res);
    },
    []
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellFormula: true });
      const firstSheet = wb.SheetNames[0];
      setWorkbook(wb);
      setFileName(file.name);
      setSelectedSheet(firstSheet);
      runAnalyze(wb, file.name, firstSheet, period);
      showToast(`File ${file.name} berhasil dibaca (${wb.SheetNames.length} worksheet).`, 'success');
    } catch {
      showToast('Gagal membaca file Excel. Pastikan format .xlsx atau .xls valid.', 'error');
    }
  };

  useEffect(() => {
    if (workbook && selectedSheet) {
      runAnalyze(workbook, fileName, selectedSheet, period);
    }
  }, [workbook, fileName, selectedSheet, period, runAnalyze]);

  const studentRows = useMemo(
    () => (analysis?.rows || []).filter((r) => r.classification === 'student'),
    [analysis]
  );

  const handleCommit = async () => {
    if (!analysis || studentRows.length === 0) {
      showToast('Tidak ada baris siswa valid untuk diimpor.', 'warning');
      return;
    }
    setCommitting(true);
    try {
      const idempotencyKey = `IMP-${fileName}-${selectedSheet}-${period}-${studentRows.length}-${Date.now()}`;
      const res = await apiFetch<{ importLog: Record<string, string> }>('/api/admin/import/commit', {
        method: 'POST',
        body: JSON.stringify({
          fileName,
          worksheetName: selectedSheet,
          importMode,
          period,
          conflictStrategy,
          idempotencyKey,
          rows: studentRows,
        }),
      });
      showToast(
        `Import selesai: ${res.importLog.success_rows} baris diproses, ${res.importLog.skipped_rows} dilewati, ${res.importLog.conflict_rows} konflik.`,
        'success'
      );
      loadLogs();
      onRefreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan hasil import.', 'error');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Step 1 & 2 */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-bold text-[#142B4A] font-display">
              Wizard Import Data Excel Operasional
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Mendukung struktur file operasional ber-header multi-baris, merged cells, subtotal, pasangan B/P tanggal 1–31, status mobil OFF, dan deteksi formula #REF! / B+ / P+.
            </p>
          </div>
          <button
            type="button"
            onClick={downloadSampleOperationalExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#1755CE]" />
            <span>Unduh Contoh Struktur Excel</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              1. Upload File Excel (.xlsx / .xls)
            </label>
            <label className="flex items-center justify-center gap-2 px-4 py-2.5 border border-dashed border-[#1755CE]/50 rounded-lg bg-[#F5F7FA] hover:bg-blue-50/40 cursor-pointer text-xs font-medium text-[#142B4A]">
              <Upload className="w-4 h-4 text-[#1755CE]" />
              <span>{fileName || 'Pilih file Excel RESOURCES DATA ANTARA JEMPUT...'}</span>
              <input type="file" accept=".xlsx,.xls" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              2. Periode Operasional
            </label>
            <input
              type="month"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              3. Mode Import
            </label>
            <select
              value={importMode}
              onChange={(e) => setImportMode(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="Full Migration">Full Migration (Master + Penempatan + Absensi)</option>
              <option value="Master Data Siswa">Master Data Siswa Saja</option>
              <option value="Penempatan Siswa">Penempatan Siswa &amp; Armada</option>
              <option value="Absensi">Absensi Bulanan Saja</option>
            </select>
          </div>
        </div>

        {workbook && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <SelectField
              label="Pilih Worksheet"
              value={selectedSheet}
              onChange={setSelectedSheet}
              options={workbook.SheetNames.map((s) => ({ value: s, label: s }))}
            />
            <SelectField
              label="Strategi Konflik Data (jika ID/Nama sudah ada)"
              value={conflictStrategy}
              onChange={(v) => setConflictStrategy(v as typeof conflictStrategy)}
              options={[
                { value: 'use_new', label: 'Perbarui dengan data Excel terbaru (berdasarkan ID Siswa)' },
                { value: 'keep_old', label: 'Pertahankan data lama di database STAR' },
                { value: 'merge_by_name', label: 'Gabungkan jika nama persis sama' },
                { value: 'skip', label: 'Lewati baris yang bentrok' },
              ]}
            />
          </div>
        )}
      </div>

      {/* Step 3: Diagnostic & Preview */}
      {analysis && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#142B4A]">
                Analisis Struktur &amp; Anomali ({analysis.selectedSheet})
              </h3>
              <p className="text-xs text-slate-500">
                Baris header terdeteksi di baris ke-{analysis.headerRowIndex} · Merged cells: {analysis.mergedCellCount} · Baris siswa valid: {studentRows.length}
              </p>
            </div>
            <button
              type="button"
              disabled={committing || studentRows.length === 0}
              onClick={handleCommit}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#16A34A] text-white rounded-lg hover:bg-green-700 disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{committing ? 'Mengimpor ke Database...' : `Konfirmasi & Import ${studentRows.length} Siswa`}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[#F5F7FA] border border-slate-200">
              <p className="text-slate-500">Baris Subtotal Dilewati</p>
              <p className="text-lg font-bold text-[#142B4A] tabular-nums">{analysis.anomaliesSummary.subtotalRows}</p>
            </div>
            <div className="p-3 rounded-lg bg-[#F5F7FA] border border-slate-200">
              <p className="text-slate-500">ID Kosong / New (Temp ID)</p>
              <p className="text-lg font-bold text-[#D97706] tabular-nums">{analysis.anomaliesSummary.missingOrNewIds}</p>
            </div>
            <div className="p-3 rounded-lg bg-[#F5F7FA] border border-slate-200">
              <p className="text-slate-500">Mobil Status OFF</p>
              <p className="text-lg font-bold text-[#DC2626] tabular-nums">{analysis.anomaliesSummary.offVehicles}</p>
            </div>
            <div className="p-3 rounded-lg bg-[#F5F7FA] border border-slate-200">
              <p className="text-slate-500">Error Formula (#REF! dll)</p>
              <p className="text-lg font-bold text-[#DC2626] tabular-nums">{analysis.anomaliesSummary.formulaErrors}</p>
            </div>
          </div>

          {(analysis.formulaPatternsDetected.length > 0 || analysis.anomaliesSummary.specialServiceCodes > 0 || analysis.anomaliesSummary.duplicateNames.length > 0) && (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-[#D97706]" />
                <span>Catatan Verifikasi Sebelum Finalisasi Billing</span>
              </p>
              {analysis.formulaPatternsDetected.map((f, idx) => (
                <p key={idx}>· {f}</p>
              ))}
              {analysis.anomaliesSummary.specialServiceCodes > 0 && (
                <p>· Ditemukan {analysis.anomaliesSummary.specialServiceCodes} baris kode layanan B+/P+ (tarif otomatis dikonfigurasi lewat Aturan Tagihan, bukan asumsi kode).</p>
              )}
              {analysis.anomaliesSummary.duplicateNames.length > 0 && (
                <p>· Nama identik terdeteksi ({analysis.anomaliesSummary.duplicateNames.join(', ')}): STAR mencocokkan berdasarkan ID Siswa terlebih dahulu.</p>
              )}
            </div>
          )}

          <div className="overflow-x-auto max-h-96 border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#F5F7FA] border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 font-semibold">Baris</th>
                  <th className="px-3 py-2 font-semibold">ID Siswa</th>
                  <th className="px-3 py-2 font-semibold">Nama Siswa</th>
                  <th className="px-3 py-2 font-semibold">Unit / Kelas</th>
                  <th className="px-3 py-2 font-semibold">Layanan</th>
                  <th className="px-3 py-2 font-semibold">Pengemudi / Mobil</th>
                  <th className="px-3 py-2 font-semibold">Entri Absensi</th>
                  <th className="px-3 py-2 font-semibold">Anomali / Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analysis.rows.slice(0, 60).map((r) => (
                  <tr key={r.rowIndex} className={r.classification !== 'student' ? 'bg-slate-50 text-slate-400' : ''}>
                    <td className="px-3 py-2 tabular-nums">{r.rowIndex}</td>
                    <td className="px-3 py-2 font-mono text-[11px]">{r.schoolStudentId || 'New'}</td>
                    <td className="px-3 py-2 font-medium text-[#142B4A]">{r.fullName}</td>
                    <td className="px-3 py-2">{r.schoolUnit} · {r.className}</td>
                    <td className="px-3 py-2">{r.serviceCode}</td>
                    <td className="px-3 py-2">{r.driverName} / {r.vehicleCode}</td>
                    <td className="px-3 py-2 tabular-nums">{r.attendanceEntries.length} sel</td>
                    <td className="px-3 py-2 text-[11px] text-[#D97706]">
                      {r.classification !== 'student'
                        ? `Dilewati (${r.classification})`
                        : [...r.anomalies, ...r.formulaWarnings].join('; ') || 'Bersih'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Import Logs History */}
      <DataTable
        title="Riwayat Import Data Excel"
        data={logs}
        rowKey={(r) => r.import_id}
        onRefresh={loadLogs}
        columns={[
          { key: 'imported_at', header: 'Waktu', sortable: true, sortValue: (r) => r.imported_at, render: (r) => formatDateTimeID(r.imported_at) },
          { key: 'file_name', header: 'File', render: (r) => <span className="font-medium">{r.file_name}</span> },
          { key: 'worksheet_name', header: 'Worksheet', render: (r) => r.worksheet_name },
          { key: 'import_type', header: 'Mode', render: (r) => r.import_type },
          { key: 'counts', header: 'Berhasil / Dilewati / Konflik', render: (r) => `${r.success_rows} / ${r.skipped_rows} / ${r.conflict_rows}` },
          { key: 'status', header: 'Status', render: (r) => <StatusText status={r.status} /> },
        ]}
      />
    </div>
  );
};

// ============================================================================
// 4. AUDIT LOGS
// ============================================================================
const AuditLogsView: React.FC<{
  user: UserProfile;
  showToast: (m: string, t?: 'success' | 'error' | 'warning' | 'info') => void;
}> = ({ user, showToast }) => {
  const [logs, setLogs] = useState<Record<string, string>[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ logs: Record<string, string>[] }>('/api/admin/audit-logs');
      setLogs(res.logs || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat audit log.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const cols: DataColumn<Record<string, string>>[] = [
    { key: 'timestamp', header: 'Waktu', sortable: true, sortValue: (r) => r.timestamp, exportValue: (r) => formatDateTimeID(r.timestamp), render: (r) => formatDateTimeID(r.timestamp) },
    { key: 'user_id', header: 'Pengguna', sortable: true, sortValue: (r) => r.user_id, exportValue: (r) => r.user_id, render: (r) => <span className="font-mono text-[11px]">{r.user_id}</span> },
    { key: 'action', header: 'Aksi', sortable: true, sortValue: (r) => r.action, exportValue: (r) => r.action, render: (r) => <span className="font-semibold text-[#1755CE]">{r.action}</span> },
    { key: 'module', header: 'Modul', sortable: true, sortValue: (r) => r.module, exportValue: (r) => r.module, render: (r) => r.module },
    { key: 'record_id', header: 'ID Record', exportValue: (r) => r.record_id, render: (r) => <span className="font-mono text-[11px]">{r.record_id}</span> },
    { key: 'reason', header: 'Keterangan', exportValue: (r) => r.reason || '-', render: (r) => r.reason || '-' },
  ];

  return (
    <DataTable
      title="Audit Log Aktivitas Sistem"
      subtitle="Rekam jejak seluruh perubahan data, finalisasi tagihan, import Excel, dan ekspor laporan"
      data={logs}
      columns={cols}
      rowKey={(r) => r.audit_id}
      loading={loading}
      onRefresh={load}
      canExport
      exportModule="audit"
      exportFilename="STAR_Audit_Logs"
      printedBy={user.full_name}
    />
  );
};

// ============================================================================
// 5. BACKUP, RESTORE & ACADEMIC YEAR ROLLOVER
// ============================================================================
const BackupRolloverView: React.FC<{
  bootstrap: BootstrapResponse;
  showToast: (m: string, t?: 'success' | 'error' | 'warning' | 'info') => void;
  onRefreshBootstrap: () => void;
}> = ({ bootstrap, showToast, onRefreshBootstrap }) => {
  const [downloading, setDownloading] = useState(false);
  const [restorePreview, setRestorePreview] = useState<{
    fileName: string;
    worksheets: Record<string, Record<string, string>[]>;
    totalRows: number;
  } | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [newYear, setNewYear] = useState('2027/2028');
  const [rollingOver, setRollingOver] = useState(false);

  const handleBackup = async () => {
    setDownloading(true);
    try {
      const dump = await apiFetch<Record<string, unknown>>('/api/admin/backup');
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `STAR_BACKUP_${todayJakartaISO()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('File backup lengkap JSON berhasil diunduh.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat backup.', 'error');
    } finally {
      setDownloading(false);
    }
  };

  const handleRestoreSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed.worksheets || typeof parsed.worksheets !== 'object') {
        throw new Error('Struktur JSON backup tidak valid.');
      }
      const totalRows = Object.values(parsed.worksheets).reduce(
        (sum: number, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
        0
      );
      setRestorePreview({ fileName: file.name, worksheets: parsed.worksheets, totalRows });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'File backup JSON tidak valid.', 'error');
    }
  };

  const executeRestore = async () => {
    if (!restorePreview) return;
    setRestoring(true);
    try {
      const res = await apiFetch<{ preBackupTimestamp: string }>('/api/admin/restore', {
        method: 'POST',
        body: JSON.stringify({ worksheets: restorePreview.worksheets }),
      });
      showToast(`Restore berhasil (Pre-backup dicatat: ${res.preBackupTimestamp}).`, 'success');
      setConfirmRestore(false);
      setRestorePreview(null);
      onRefreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal melakukan restore.', 'error');
    } finally {
      setRestoring(false);
    }
  };

  const handleRollover = async (e: React.FormEvent) => {
    e.preventDefault();
    setRollingOver(true);
    try {
      const res = await apiFetch<{ rolledStudents: number; newAcademicYear: string }>('/api/admin/rollover', {
        method: 'POST',
        body: JSON.stringify({ newAcademicYear: newYear }),
      });
      showToast(`Rollover tahun ajaran ${res.newAcademicYear} berhasil untuk ${res.rolledStudents} siswa aktif.`, 'success');
      onRefreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menjalankan rollover.', 'error');
    } finally {
      setRollingOver(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Backup & Restore */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="text-base font-bold text-[#142B4A] font-display">
          Backup &amp; Restore Database
        </h2>
        <p className="text-xs text-slate-500">
          Unduh salinan JSON seluruh 36 worksheet secara manual, atau pulihkan data dari arsip backup sebelumnya (sistem otomatis membuat snapshot pre-backup sebelum restore).
        </p>

        <button
          type="button"
          disabled={downloading}
          onClick={handleBackup}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#1755CE] text-white rounded-lg hover:bg-blue-700 disabled:opacity-60"
        >
          <Download className="w-4 h-4" />
          <span>{downloading ? 'Menyiapkan Backup...' : 'Unduh Full Backup (.JSON)'}</span>
        </button>

        <div className="pt-4 border-t border-slate-200 space-y-3">
          <label className="block text-xs font-semibold text-[#142B4A]">
            Pulihkan Database dari File Backup (.JSON)
          </label>
          <input
            type="file"
            accept=".json"
            onChange={handleRestoreSelect}
            className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-200 file:text-xs file:font-medium file:bg-slate-50 hover:file:bg-slate-100"
          />
          {restorePreview && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
              <p className="font-semibold">Pratinjau Restore: {restorePreview.fileName}</p>
              <p>
                Berisi {Object.keys(restorePreview.worksheets).length} worksheet dengan total {restorePreview.totalRows} baris data.
              </p>
              <button
                type="button"
                onClick={() => setConfirmRestore(true)}
                className="px-3 py-1.5 text-xs font-semibold bg-[#DC2626] text-white rounded-lg hover:bg-red-700"
              >
                Jalankan Restore Database
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Academic Rollover */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="text-base font-bold text-[#142B4A] font-display">
          Rollover Tahun Ajaran Baru
        </h2>
        <p className="text-xs text-slate-500">
          Tahun ajaran aktif saat ini: <strong className="text-[#142B4A]">{bootstrap.settings.active_academic_year || '2026/2027'}</strong>. Rollover hanya memperbarui tahun ajaran siswa aktif serta master terverifikasi; <strong>data absensi dan invoice historis tidak disalin</strong>.
        </p>

        <form onSubmit={handleRollover} className="space-y-3">
          <InputField
            label="Tahun Ajaran Baru"
            value={newYear}
            onChange={setNewYear}
            placeholder="2027/2028"
            required
          />
          <button
            type="submit"
            disabled={rollingOver}
            className="px-4 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-slate-800 disabled:opacity-60"
          >
            {rollingOver ? 'Memproses Rollover...' : 'Terapkan Tahun Ajaran Baru'}
          </button>
        </form>
      </div>

      <ConfirmDialog
        open={confirmRestore}
        onClose={() => setConfirmRestore(false)}
        onConfirm={executeRestore}
        loading={restoring}
        danger
        title="Konfirmasi Restore Database"
        message="Data worksheet saat ini akan digantikan dengan isi file backup JSON. Sistem akan membuat snapshot pre-backup otomatis terlebih dahulu. Lanjutkan?"
        confirmLabel="Ya, Restore Sekarang"
      />
    </div>
  );
};

// ============================================================================
// 6. SETTINGS & GOOGLE SHEETS DATABASE HEALTH / CREATE / CONNECT / INIT
// ============================================================================
const SettingsAndDbView: React.FC<{
  showToast: (m: string, t?: 'success' | 'error' | 'warning' | 'info') => void;
  onRefreshBootstrap: () => void;
}> = ({ showToast, onRefreshBootstrap }) => {
  const [settingsMap, setSettingsMap] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [health, setHealth] = useState<{
    mode: 'google_sheets' | 'sandbox';
    connected: boolean;
    authType?: 'service_account' | 'oauth' | 'none';
    spreadsheetId?: string;
    spreadsheetUrl?: string;
    spreadsheetTitle: string;
    oauthSpreadsheet?: OAuthSpreadsheetInfo | null;
    needsSheetsReconnect?: boolean;
    worksheetsExpected: number;
    worksheetsPresent: number;
    missingWorksheets: string[];
    lastError?: string | null;
  } | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(true);
  const [initializing, setInitializing] = useState(false);
  const [seedDefaults, setSeedDefaults] = useState(false);

  // Google Workspace OAuth Sheet Creation & Connection state
  const [googleEmail, setGoogleEmail] = useState<string | null>(
    () => getConnectedGoogleUser()?.email || null
  );
  const [hasGoogleToken, setHasGoogleToken] = useState<boolean>(
    () => Boolean(getSheetsAccessToken())
  );
  const [signingInGoogle, setSigningInGoogle] = useState(false);

  const [newSheetTitle, setNewSheetTitle] = useState('STAR Lazuardi — Database Operasional');
  const [newSheetSeedMode, setNewSheetSeedMode] = useState<'current_sandbox' | 'schema_only'>('current_sandbox');
  const [confirmCreateOpen, setConfirmCreateOpen] = useState(false);
  const [creatingSheet, setCreatingSheet] = useState(false);

  const [existingSheetInput, setExistingSheetInput] = useState('');
  const [confirmConnectOpen, setConfirmConnectOpen] = useState(false);
  const [connectingSheet, setConnectingSheet] = useState(false);

  const [confirmDisconnectOpen, setConfirmDisconnectOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const loadAll = useCallback(async () => {
    setCheckingHealth(true);
    setHasGoogleToken(Boolean(getSheetsAccessToken()));
    setGoogleEmail(getConnectedGoogleUser()?.email || null);
    try {
      const [sRes, hRes] = await Promise.all([
        apiFetch<{ settings: Array<{ setting_key: string; setting_value: string }> }>('/api/admin/settings'),
        apiFetch<NonNullable<typeof health>>('/api/admin/database/health'),
      ]);
      const map: Record<string, string> = {};
      for (const item of sRes.settings || []) map[item.setting_key] = item.setting_value;
      setSettingsMap(map);
      setHealth(hRes);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat pengaturan sistem.', 'error');
    } finally {
      setCheckingHealth(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleGoogleConnectAuth = async () => {
    setSigningInGoogle(true);
    try {
      const res = await signInGoogleSheets();
      setGoogleEmail(res.user.email || 'Akun Google Terhubung');
      setHasGoogleToken(true);
      showToast(`Akun Google (${res.user.email || 'terverifikasi'}) terhubung untuk Google Sheets.`, 'success');
      await loadAll();
      onRefreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Login Google gagal atau dibatalkan.', 'error');
    } finally {
      setSigningInGoogle(false);
    }
  };

  const handleCreateGoogleSheet = async () => {
    setCreatingSheet(true);
    try {
      const res = await apiFetch<{
        spreadsheetId: string;
        spreadsheetUrl: string;
        title: string;
        worksheetsCreated: number;
        seededRows: number;
      }>('/api/admin/database/create-google-sheet', {
        method: 'POST',
        body: JSON.stringify({
          title: newSheetTitle,
          seedMode: newSheetSeedMode,
        }),
      });
      setConfirmCreateOpen(false);
      showToast(
        `Database Google Sheets "${res.title}" berhasil dibuat (${res.worksheetsCreated} worksheet, ${res.seededRows} baris awal).`,
        'success'
      );
      await loadAll();
      onRefreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat spreadsheet Google Sheets.', 'error');
    } finally {
      setCreatingSheet(false);
    }
  };

  const handleConnectExistingSheet = async () => {
    setConnectingSheet(true);
    try {
      const res = await apiFetch<{
        spreadsheetId: string;
        title: string;
        createdWorksheets: string[];
      }>('/api/admin/database/connect-google-sheet', {
        method: 'POST',
        body: JSON.stringify({
          spreadsheetId: existingSheetInput,
          seedDefaults,
        }),
      });
      setConfirmConnectOpen(false);
      setExistingSheetInput('');
      showToast(
        `Terhubung ke "${res.title}". ${res.createdWorksheets.length} worksheet tambahan dibuat.`,
        'success'
      );
      await loadAll();
      onRefreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghubungkan spreadsheet.', 'error');
    } finally {
      setConnectingSheet(false);
    }
  };

  const handleDisconnectSheet = async () => {
    setDisconnecting(true);
    try {
      await apiFetch('/api/admin/database/disconnect-google-sheet', { method: 'POST' });
      await signOutGoogleSheets().catch(() => {});
      setConfirmDisconnectOpen(false);
      setHasGoogleToken(false);
      setGoogleEmail(null);
      showToast('Koneksi Google Spreadsheet diputus. Sistem kembali ke mode Sandbox/env.', 'info');
      await loadAll();
      onRefreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memutus koneksi spreadsheet.', 'error');
    } finally {
      setDisconnecting(false);
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ updates: settingsMap }),
      });
      showToast('Pengaturan sistem berhasil disimpan.', 'success');
      onRefreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleInitSheets = async () => {
    setInitializing(true);
    try {
      const res = await apiFetch<{ createdWorksheets: string[]; updatedHeaders: string[] }>('/api/admin/database/init', {
        method: 'POST',
        body: JSON.stringify({ seedDefaults }),
      });
      showToast(
        `Inisialisasi selesai: ${res.createdWorksheets.length} worksheet baru dibuat, ${res.updatedHeaders.length} header disiapkan.`,
        'success'
      );
      loadAll();
      onRefreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menginisialisasi Google Sheets.', 'error');
    } finally {
      setInitializing(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Database Connection Diagnostics & Creator */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-bold text-[#142B4A] font-display flex items-center gap-2">
              <Database className="w-4 h-4 text-[#1755CE]" />
              <span>Database Google Sheets (36 Worksheet STAR)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Buat spreadsheet baru langsung di Google Drive Anda atau hubungkan spreadsheet yang sudah ada.
            </p>
          </div>
          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
            <span>Test Connection / Check Schema</span>
          </button>
        </div>

        {health && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-lg bg-[#F5F7FA] border border-slate-200">
                <p className="text-slate-500">Mode Penyimpanan</p>
                <p className="font-bold text-[#142B4A] mt-1">
                  {health.mode === 'google_sheets'
                    ? health.authType === 'service_account'
                      ? 'Google Sheets (Service Account)'
                      : 'Google Sheets (Akun Google Terhubung)'
                    : 'Mode Sandbox Lokal'}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#F5F7FA] border border-slate-200">
                <p className="text-slate-500">Status Koneksi</p>
                <p className={`font-bold mt-1 flex items-center gap-1.5 ${health.connected ? 'text-[#16A34A]' : 'text-[#D97706]'}`}>
                  {health.connected ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                  <span>{health.connected ? 'Terhubung & Aktif' : 'Belum tersambung ke Google Sheets'}</span>
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#F5F7FA] border border-slate-200">
                <p className="text-slate-500">Kelengkapan Worksheet</p>
                <p className="font-bold text-[#142B4A] mt-1 tabular-nums">
                  {health.worksheetsPresent} / {health.worksheetsExpected} worksheet
                </p>
              </div>
            </div>

            {/* Active Linked Spreadsheet Info */}
            {(health.spreadsheetId || health.oauthSpreadsheet) && (
              <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div className="space-y-1 text-xs">
                  <p className="font-bold text-[#142B4A]">
                    {health.oauthSpreadsheet?.title || health.spreadsheetTitle}
                  </p>
                  <p className="text-slate-600 font-mono text-[11px]">
                    ID: {health.spreadsheetId || health.oauthSpreadsheet?.spreadsheetId}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(health.spreadsheetUrl || health.oauthSpreadsheet?.spreadsheetUrl) && (
                    <a
                      href={health.spreadsheetUrl || health.oauthSpreadsheet?.spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#16A34A] text-white rounded-lg hover:bg-green-700"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Buka Google Sheet</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const id = health.spreadsheetId || health.oauthSpreadsheet?.spreadsheetId || '';
                      navigator.clipboard?.writeText(id);
                      showToast('Spreadsheet ID disalin ke clipboard.', 'info');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin ID</span>
                  </button>
                  {health.oauthSpreadsheet && (
                    <button
                      type="button"
                      onClick={() => setConfirmDisconnectOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#DC2626] bg-white border border-red-200 rounded-lg hover:bg-red-50"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                      <span>Putuskan</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Google Account Auth Step + Create / Connect Cards (when not locked to Service Account) */}
            {health.authType !== 'service_account' && (
              <div className="border border-slate-200 rounded-xl p-4 bg-[#F5F7FA]/60 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-[#142B4A]">
                      1. Otorisasi Akun Google Sheets
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      {hasGoogleToken
                        ? `Terhubung sebagai ${googleEmail || 'Akun Google Anda'}. Anda siap membuat atau menyinkronkan spreadsheet.`
                        : 'Masuk dengan akun Google Anda untuk membuat spreadsheet database baru secara otomatis.'}
                    </p>
                  </div>
                  <GoogleSignInButton
                    onClick={handleGoogleConnectAuth}
                    disabled={signingInGoogle}
                    label={hasGoogleToken ? 'Ganti Akun Google' : 'Sign in with Google'}
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                  {/* Create New Google Sheet */}
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#142B4A]">
                      <FileSpreadsheet className="w-4 h-4 text-[#16A34A]" />
                      <span>2A. Buat Spreadsheet Database Baru (36 Worksheet)</span>
                    </div>
                    <InputField
                      label="Nama File Google Spreadsheet"
                      value={newSheetTitle}
                      onChange={setNewSheetTitle}
                      placeholder="STAR Lazuardi — Database Operasional"
                    />
                    <SelectField
                      label="Isi Data Awal"
                      value={newSheetSeedMode}
                      onChange={(v) => setNewSheetSeedMode(v as 'current_sandbox' | 'schema_only')}
                      options={[
                        {
                          value: 'current_sandbox',
                          label: 'Salin seluruh data aktif/contoh saat ini ke Google Sheets',
                        },
                        {
                          value: 'schema_only',
                          label: 'Struktur 36 worksheet, header kolom & pengaturan dasar saja',
                        },
                      ]}
                    />
                    <button
                      type="button"
                      disabled={!hasGoogleToken || creatingSheet || !newSheetTitle.trim()}
                      onClick={() => setConfirmCreateOpen(true)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-[#1755CE] text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Buat Database Google Sheet Sekarang</span>
                    </button>
                  </div>

                  {/* Connect Existing Google Sheet */}
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#142B4A]">
                      <Link2 className="w-4 h-4 text-[#1755CE]" />
                      <span>2B. Hubungkan Spreadsheet yang Sudah Ada</span>
                    </div>
                    <InputField
                      label="URL atau Spreadsheet ID Google Sheets"
                      value={existingSheetInput}
                      onChange={setExistingSheetInput}
                      placeholder="https://docs.google.com/spreadsheets/d/... atau ID"
                    />
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={seedDefaults}
                        onChange={(e) => setSeedDefaults(e.target.checked)}
                        className="rounded border-slate-300 text-[#1755CE]"
                      />
                      <span>Isi data awal referensi jika worksheet masih kosong</span>
                    </label>
                    <button
                      type="button"
                      disabled={!hasGoogleToken || connectingSheet || !existingSheetInput.trim()}
                      onClick={() => setConfirmConnectOpen(true)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold border border-[#1755CE] text-[#1755CE] rounded-lg hover:bg-blue-50 disabled:opacity-50"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Hubungkan &amp; Lengkapi 36 Worksheet</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {health.missingWorksheets.length > 0 && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
                Worksheet belum ada: {health.missingWorksheets.join(', ')}
              </div>
            )}

            {health.mode === 'google_sheets' && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={seedDefaults}
                    onChange={(e) => setSeedDefaults(e.target.checked)}
                    className="rounded border-slate-300 text-[#1755CE]"
                  />
                  <span>Isi data awal referensi &amp; contoh fiktif jika worksheet kosong</span>
                </label>
                <button
                  type="button"
                  disabled={initializing}
                  onClick={handleInitSheets}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1755CE] text-white rounded-lg hover:bg-blue-700 disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{initializing ? 'Menginisialisasi...' : 'Initialize Missing Worksheets & Headers'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmCreateOpen}
        onClose={() => setConfirmCreateOpen(false)}
        onConfirm={handleCreateGoogleSheet}
        loading={creatingSheet}
        title="Konfirmasi Pembuatan Database Google Sheets"
        message={`Buat file Google Spreadsheet baru "${newSheetTitle}" dengan 36 worksheet inti STAR, baris header terkunci, dan ${
          newSheetSeedMode === 'current_sandbox'
            ? 'salinan seluruh data aktif/contoh saat ini'
            : 'struktur kolom serta pengaturan dasar'
        } di akun Google (${googleEmail || 'Anda'})?`}
        confirmLabel="Ya, Buat Google Sheet"
      />

      <ConfirmDialog
        open={confirmConnectOpen}
        onClose={() => setConfirmConnectOpen(false)}
        onConfirm={handleConnectExistingSheet}
        loading={connectingSheet}
        title="Konfirmasi Hubungkan Spreadsheet"
        message="Hubungkan STAR ke Google Spreadsheet tersebut dan tambahkan worksheet serta kolom header yang belum ada dari 36 skema database STAR?"
        confirmLabel="Ya, Hubungkan & Inisialisasi"
      />

      <ConfirmDialog
        open={confirmDisconnectOpen}
        onClose={() => setConfirmDisconnectOpen(false)}
        onConfirm={handleDisconnectSheet}
        loading={disconnecting}
        danger
        title="Putuskan Koneksi Google Spreadsheet?"
        message="File Google Sheet Anda di Google Drive tetap aman dan tidak dihapus. Aplikasi hanya akan kembali ke mode Sandbox lokal hingga dihubungkan ulang."
        confirmLabel="Ya, Putuskan Koneksi"
      />

      {/* System Settings Form */}
      <form onSubmit={saveSettings} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-[#142B4A] font-display">
            Pengaturan Aplikasi &amp; Modul STAR
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Konfigurasi identitas portal, pengaktifan modul opsional, dan parameter operasional Lazuardi.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <InputField
            label="Nama Aplikasi"
            value={settingsMap.app_name || ''}
            onChange={(v) => setSettingsMap({ ...settingsMap, app_name: v })}
          />
          <InputField
            label="URL Logo Sekolah / Aplikasi Kustom (opsional)"
            value={settingsMap.app_logo_url || ''}
            onChange={(v) => setSettingsMap({ ...settingsMap, app_logo_url: v })}
            placeholder="https://... atau /assets/..."
          />
          <InputField
            label="Tahun Ajaran Aktif"
            value={settingsMap.active_academic_year || ''}
            onChange={(v) => setSettingsMap({ ...settingsMap, active_academic_year: v })}
          />
          <InputField
            label="Email Kontak Admin General Affairs"
            value={settingsMap.contact_admin_ga || ''}
            onChange={(v) => setSettingsMap({ ...settingsMap, contact_admin_ga: v })}
          />
          <SelectField
            label="Model Settlement Pembayaran"
            value={settingsMap.settlement_model || 'Gabungan'}
            onChange={(v) => setSettingsMap({ ...settingsMap, settlement_model: v })}
            options={[
              { value: 'Melalui Sekolah', label: 'Melalui Sekolah' },
              { value: 'Langsung ke Pengemudi/Mitra', label: 'Langsung ke Pengemudi/Mitra' },
              { value: 'Gabungan', label: 'Gabungan (Fleksibel per transaksi)' },
            ]}
          />
          <SelectField
            label="Aktifkan Modul Petugas Pendamping"
            value={settingsMap.assistant_module_enabled || 'true'}
            onChange={(v) => setSettingsMap({ ...settingsMap, assistant_module_enabled: v })}
            options={[{ value: 'true', label: 'Aktif' }, { value: 'false', label: 'Nonaktif' }]}
          />
          <SelectField
            label="Aktifkan Modul Pembayaran & Piutang"
            value={settingsMap.payment_module_enabled || 'true'}
            onChange={(v) => setSettingsMap({ ...settingsMap, payment_module_enabled: v })}
            options={[{ value: 'true', label: 'Aktif' }, { value: 'false', label: 'Nonaktif' }]}
          />
          <InputField
            label="Peringatan Masa Berlaku SIM/STNK (hari sebelumnya)"
            type="number"
            value={settingsMap.driver_license_alert_days || '30'}
            onChange={(v) => setSettingsMap({ ...settingsMap, driver_license_alert_days: v })}
          />
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-xs font-semibold bg-[#1755CE] text-white rounded-lg hover:bg-blue-700 disabled:opacity-60"
          >
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan Sistem'}
          </button>
        </div>
      </form>
    </div>
  );
};
