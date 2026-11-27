import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Plus, RefreshCw } from 'lucide-react';
import { DataTable, DataColumn } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusText } from '../components/ui/StatusText';
import { useToast } from '../components/ui/Toast';
import { apiFetch } from '../lib/api';
import { exportMonthlyMatrixExcel, exportToPDF } from '../lib/export';
import { formatDateID, formatIDR, MONTH_NAMES_ID, todayJakartaISO } from '../lib/format';
import { BootstrapResponse, PermissionMap, UserProfile } from '../types';
import { InputField, SelectField } from './MasterDataPages';

interface OpsProps {
  subRoute: string;
  user: UserProfile;
  permissions: PermissionMap;
  bootstrap: BootstrapResponse;
}

export const OperationsPages: React.FC<OpsProps> = ({ subRoute, user, permissions, bootstrap }) => {
  const { showToast } = useToast();
  const today = todayJakartaISO();

  if (subRoute === 'assignments') {
    return <AssignmentsView user={user} permissions={permissions} bootstrap={bootstrap} showToast={showToast} />;
  }
  if (subRoute === 'monthly-attendance') {
    return <MonthlyAttendanceView user={user} permissions={permissions} showToast={showToast} />;
  }
  if (subRoute === 'attendance') {
    return <DailyAttendanceAdminView today={today} showToast={showToast} />;
  }
  if (subRoute === 'trips') {
    return <DailyTripsView today={today} bootstrap={bootstrap} showToast={showToast} />;
  }
  if (subRoute === 'changes') {
    return <SimpleOpsTable endpoint="/api/service-changes" title="Riwayat Perubahan Layanan Siswa" idKey="change_id" user={user} showToast={showToast} mode="changes" bootstrap={bootstrap} />;
  }
  return <SimpleOpsTable endpoint="/api/replacements" title="Kendaraan & Pengemudi Pengganti Sementara" idKey="replacement_id" user={user} showToast={showToast} mode="replacements" bootstrap={bootstrap} />;
};

// ============================================================================
// STUDENT ASSIGNMENTS (Split B/P + Capacity Check)
// ============================================================================
const AssignmentsView: React.FC<{
  user: UserProfile;
  permissions: PermissionMap;
  bootstrap: BootstrapResponse;
  showToast: (m: string, k?: 'success' | 'error' | 'warning' | 'info') => void;
}> = ({ user, permissions, bootstrap, showToast }) => {
  const [data, setData] = useState<{
    items: Record<string, string>[];
    students: Record<string, string>[];
    vehicles: Record<string, string>[];
    drivers: Record<string, string>[];
    routes: Record<string, string>[];
    tariffs: Record<string, string>[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({
    direction: 'B',
    service_id: 'SRV-BP',
    effective_from: todayJakartaISO(),
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<typeof data>('/api/assignments');
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const stuMap = useMemo(() => new Map((data?.students || []).map((s) => [s.student_id, s])), [data]);
  const vehMap = useMemo(() => new Map((data?.vehicles || []).map((v) => [v.vehicle_id, v])), [data]);
  const drvMap = useMemo(() => new Map((data?.drivers || []).map((d) => [d.driver_id, d])), [data]);

  const unplacedStudents = useMemo(() => {
    if (!data) return [];
    const placed = new Set(data.items.filter((a) => a.status === 'Aktif').map((a) => a.student_id));
    return data.students.filter((s) => s.status === 'Aktif' && !placed.has(s.student_id));
  }, [data]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ overCapacity?: boolean; currentLoad?: number; capacity?: number }>('/api/assignments', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      if (res.overCapacity) {
        showToast(
          `Penempatan tersimpan, namun kapasitas kendaraan terlampaui (${res.currentLoad}/${res.capacity} kursi)!`,
          'warning'
        );
      } else {
        showToast('Penempatan siswa berhasil ditambahkan.', 'success');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menambah penempatan.', 'error');
    }
  };

  const columns: DataColumn<Record<string, string>>[] = [
    { key: 'stu', header: 'Siswa', sortable: true, sortValue: (r) => stuMap.get(r.student_id)?.full_name || r.student_id, exportValue: (r) => stuMap.get(r.student_id)?.full_name || r.student_id, render: (r) => <strong>{stuMap.get(r.student_id)?.full_name || r.student_id}</strong> },
    { key: 'dir', header: 'Arah', exportValue: (r) => r.direction, render: (r) => r.direction === 'B' ? 'Berangkat (B)' : 'Pulang (P)' },
    { key: 'veh', header: 'Kendaraan', exportValue: (r) => vehMap.get(r.vehicle_id)?.vehicle_code || '-', render: (r) => <span className="font-mono font-semibold">{vehMap.get(r.vehicle_id)?.vehicle_code || '-'}</span> },
    { key: 'drv', header: 'Pengemudi', exportValue: (r) => drvMap.get(r.driver_id)?.full_name || '-', render: (r) => drvMap.get(r.driver_id)?.full_name || '-' },
    { key: 'ord', header: 'Urutan', align: 'right', exportValue: (r) => r.pickup_order, render: (r) => r.pickup_order },
    { key: 'eff', header: 'Efektif Mulai', exportValue: (r) => formatDateID(r.effective_from), render: (r) => formatDateID(r.effective_from) },
    { key: 'st', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
  ];

  const canCreate = user.role === 'super_admin' || Boolean(permissions.assignments?.create);

  return (
    <div className="space-y-5">
      {/* Capacity Indicator Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="font-display text-sm font-semibold text-[#142B4A]">
            Indikator Kapasitas Kendaraan (Berangkat / Pulang)
          </h3>
          {unplacedStudents.length > 0 && (
            <span className="text-xs font-medium text-[#D97706]">
              {unplacedStudents.length} siswa aktif belum memiliki penempatan
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {(data?.vehicles || []).map((v) => {
            const countB = (data?.items || []).filter((a) => a.vehicle_id === v.vehicle_id && a.direction === 'B' && a.status === 'Aktif').length;
            const countP = (data?.items || []).filter((a) => a.vehicle_id === v.vehicle_id && a.direction === 'P' && a.status === 'Aktif').length;
            const cap = Number(v.capacity) || 0;
            const over = countB > cap || countP > cap;
            return (
              <div key={v.vehicle_id} className={`p-3 rounded-lg border ${over ? 'border-red-300 bg-red-50/40' : 'border-slate-200 bg-[#F5F7FA]/50'}`}>
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-xs text-[#142B4A]">{v.vehicle_code}</span>
                  <StatusText status={v.status} />
                </div>
                <p className="text-xs text-slate-600 mt-1 tabular-nums">
                  B: <strong>{countB}/{cap}</strong> · P: <strong>{countP}/{cap}</strong>
                </p>
              </div>
            );
          })}
        </div>
      </div>

      <DataTable
        title="Penempatan Siswa ke Armada & Rute"
        subtitle="Mendukung kendaraan berbeda untuk arah Berangkat (B) dan Pulang (P) dalam satu profil siswa."
        data={data?.items || []}
        columns={columns}
        rowKey={(r) => r.assignment_id}
        loading={loading}
        onRefresh={load}
        canExport
        exportModule="assignments"
        exportFilename="STAR_Penempatan_Siswa"
        printedBy={user.full_name}
        primaryAction={
          canCreate ? (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#1755CE] text-white rounded-lg hover:bg-blue-700"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Penempatan</span>
            </button>
          ) : null
        }
      />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Tambah Penempatan Siswa" size="lg">
        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <SelectField
            label="Siswa"
            value={form.student_id || ''}
            options={[{ value: '', label: '-- Pilih Siswa --' }, ...(data?.students || []).map((s) => ({ value: s.student_id, label: `${s.full_name} (${s.class_name})` }))]}
            onChange={(v) => setForm({ ...form, student_id: v })}
          />
          <SelectField
            label="Arah Perjalanan"
            value={form.direction || 'B'}
            options={[{ value: 'B', label: 'Berangkat (B)' }, { value: 'P', label: 'Pulang (P)' }]}
            onChange={(v) => setForm({ ...form, direction: v })}
          />
          <SelectField
            label="Kendaraan (Unit Off/Maintenance diblokir)"
            value={form.vehicle_id || ''}
            options={[{ value: '', label: '-- Pilih Kendaraan --' }, ...(data?.vehicles || []).map((v) => ({ value: v.vehicle_id, label: `${v.vehicle_code} (${v.status} · Kap ${v.capacity})` }))]}
            onChange={(v) => setForm({ ...form, vehicle_id: v })}
          />
          <SelectField
            label="Pengemudi"
            value={form.driver_id || ''}
            options={[{ value: '', label: '-- Otomatis dari Kendaraan --' }, ...(data?.drivers || []).map((d) => ({ value: d.driver_id, label: d.full_name }))]}
            onChange={(v) => setForm({ ...form, driver_id: v })}
          />
          <SelectField
            label="Jenis Layanan"
            value={form.service_id || 'SRV-BP'}
            options={bootstrap.lookups.serviceTypes.map((s) => ({ value: s.service_id, label: `${s.service_code} - ${s.service_name}` }))}
            onChange={(v) => setForm({ ...form, service_id: v })}
          />
          <SelectField
            label="Tarif"
            value={form.tariff_id || ''}
            options={[{ value: '', label: '-- Pilih Tarif --' }, ...(data?.tariffs || []).map((t) => ({ value: t.tariff_id, label: `${t.tariff_name} (${formatIDR(t.base_amount)})` }))]}
            onChange={(v) => setForm({ ...form, tariff_id: v })}
          />
          <InputField label="Urutan Penjemputan" type="number" value={form.pickup_order || '1'} onChange={(v) => setForm({ ...form, pickup_order: v })} />
          <InputField label="Tanggal Efektif" type="date" value={form.effective_from || todayJakartaISO()} onChange={(v) => setForm({ ...form, effective_from: v })} />
          <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-slate-200 rounded-lg">Batal</button>
            <button type="submit" className="px-4 py-2 bg-[#1755CE] text-white font-semibold rounded-lg">Simpan Penempatan</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

// ============================================================================
// MONTHLY ATTENDANCE MATRIX (Sticky Identity + Calendar Days + Color Legend + Export)
// ============================================================================
const MonthlyAttendanceView: React.FC<{
  user: UserProfile;
  permissions: PermissionMap;
  showToast: (m: string, k?: 'success' | 'error' | 'warning' | 'info') => void;
}> = ({ user, permissions, showToast }) => {
  const today = todayJakartaISO();
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [month, setMonth] = useState(Number(today.slice(5, 7)));
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [matrix, setMatrix] = useState<{
    daysInMonth: number;
    period: string;
    canViewTariff: boolean;
    rows: Array<{
      no: number;
      student_id: string;
      school_student_id: string;
      full_name: string;
      nickname: string;
      class_name: string;
      service_code: string;
      driver_label: string;
      vehicle_label: string;
      tariff_amount: number | null;
      days: Record<number, { B: string; P: string; statusB: string; statusP: string }>;
      total_b: number;
      total_p: number;
      total_trips: number;
      condition: string;
      notes: string;
    }>;
  } | null>(null);

  const [editCell, setEditCell] = useState<{ studentId: string; name: string; day: number; direction: 'B' | 'P'; currentStatus: string } | null>(null);
  const [newStatus, setNewStatus] = useState('Menggunakan layanan');
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<typeof matrix>(`/api/attendance/monthly?year=${year}&month=${month}`);
      setMatrix(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat rekap bulanan.', 'error');
    } finally {
      setLoading(false);
    }
  }, [year, month, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const canCorrect = user.role === 'super_admin' || Boolean(permissions.monthly_attendance?.update);
  const canExport = user.role === 'super_admin' || Boolean(permissions.monthly_attendance?.export);

  const filteredRows = useMemo(() => {
    if (!matrix) return [];
    const q = search.trim().toLowerCase();
    if (!q) return matrix.rows;
    return matrix.rows.filter(
      (r) =>
        r.full_name.toLowerCase().includes(q) ||
        r.nickname.toLowerCase().includes(q) ||
        r.vehicle_label.toLowerCase().includes(q) ||
        r.driver_label.toLowerCase().includes(q)
    );
  }, [matrix, search]);

  const cellColorClass = (status: string) => {
    if (status === 'Menggunakan layanan') return 'bg-emerald-100 text-[#16A34A] font-semibold';
    if (status === 'Tidak menggunakan layanan') return 'bg-rose-100 text-[#DC2626] font-semibold';
    if (status === 'Izin' || status === 'Sakit' || status === 'Kendala operasional') return 'bg-amber-100 text-[#D97706] font-semibold';
    if (status === 'Tidak dijadwalkan') return 'bg-slate-200/80 text-slate-500';
    return 'bg-white text-slate-400';
  };

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCell || !reason.trim()) return;
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(editCell.day).padStart(2, '0')}`;
    try {
      await apiFetch('/api/attendance/batch', {
        method: 'POST',
        body: JSON.stringify({
          entries: [
            {
              student_id: editCell.studentId,
              date: dateStr,
              direction: editCell.direction,
              attendance_status: newStatus,
            },
          ],
          mode: 'submit',
          reason,
        }),
      });
      showToast('Koreksi absensi tersimpan dan dicatat pada Audit Log.', 'success');
      setEditCell(null);
      setReason('');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan koreksi.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-lg font-bold text-[#142B4A]">
            Rekap Absensi Bulanan ({MONTH_NAMES_ID[month - 1]} {year} · {matrix?.daysInMonth || '-'} Hari)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Jumlah tanggal menyesuaikan kalender aktual. Klik sel untuk koreksi absensi (Admin GA).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <input
            type="text"
            placeholder="Cari siswa/mobil/supir..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          />
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white">
            {MONTH_NAMES_ID.map((m, i) => (
              <option key={m} value={i + 1}>{m}</option>
            ))}
          </select>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white">
            <option value={2025}>2025</option>
            <option value={2026}>2026</option>
            <option value={2027}>2027</option>
          </select>
          <button type="button" onClick={load} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg hover:bg-slate-50">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
          {canExport && matrix && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportMonthlyMatrixExcel({
                    period: matrix.period,
                    daysInMonth: matrix.daysInMonth,
                    rows: filteredRows,
                    includeTariff: matrix.canViewTariff,
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#16A34A]" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToPDF({
                    filename: `STAR_Rekap_Absensi_${matrix.period}`,
                    title: `Rekap Absensi Bulanan — ${MONTH_NAMES_ID[month - 1]} ${year}`,
                    period: matrix.period,
                    printedBy: user.full_name,
                    orientation: 'landscape',
                    columns: [
                      { header: 'No', accessor: (r) => r.no },
                      { header: 'ID Siswa', accessor: (r) => r.school_student_id },
                      { header: 'Nama Siswa', accessor: (r) => r.full_name },
                      { header: 'Kelas', accessor: (r) => r.class_name },
                      { header: 'Layanan', accessor: (r) => r.service_code },
                      { header: 'Pengemudi', accessor: (r) => r.driver_label },
                      { header: 'Mobil', accessor: (r) => r.vehicle_label },
                      { header: 'Total B', accessor: (r) => r.total_b },
                      { header: 'Total P', accessor: (r) => r.total_p },
                      { header: 'Total', accessor: (r) => r.total_trips },
                      { header: 'Kondisi', accessor: (r) => r.condition },
                    ],
                    rows: filteredRows,
                    module: 'monthly_attendance',
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <FileText className="w-3.5 h-3.5 text-[#DC2626]" />
                <span>PDF Landscape</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Color Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 px-1">
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-emerald-200 border border-emerald-300 inline-block" /> Menggunakan layanan (1)</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-rose-200 border border-rose-300 inline-block" /> Tidak menggunakan (0)</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-amber-200 border border-amber-300 inline-block" /> Izin / Sakit / Verifikasi (I/S)</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-slate-200 border border-slate-300 inline-block" /> Libur / Tidak dijadwalkan (-)</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-white border border-slate-300 inline-block" /> Belum diisi</span>
      </div>

      {/* Scrollable Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto max-h-[70vh]">
        {matrix && (
          <table className="border-collapse text-[11px] tabular-nums">
            <thead className="sticky top-0 z-20 bg-[#142B4A] text-white">
              <tr>
                <th rowSpan={2} className="sticky left-0 z-30 bg-[#142B4A] px-2.5 py-2 border-r border-white/15">No</th>
                <th rowSpan={2} className="sticky left-8 z-30 bg-[#142B4A] px-3 py-2 border-r border-white/15 min-w-[160px] text-left">Nama Siswa</th>
                <th rowSpan={2} className="px-2.5 py-2 border-r border-white/15">Layanan</th>
                <th rowSpan={2} className="px-2.5 py-2 border-r border-white/15">Mobil</th>
                <th rowSpan={2} className="px-2.5 py-2 border-r border-white/15 min-w-[110px] text-left">Pengemudi</th>
                {matrix.canViewTariff && <th rowSpan={2} className="px-2.5 py-2 border-r border-white/15 text-right">Tarif</th>}
                {Array.from({ length: matrix.daysInMonth }, (_, i) => i + 1).map((d) => (
                  <th key={d} colSpan={2} className="px-1 py-1 border-r border-white/15 text-center">
                    {d}
                  </th>
                ))}
                <th rowSpan={2} className="px-2 py-2 border-r border-white/15">Tot B</th>
                <th rowSpan={2} className="px-2 py-2 border-r border-white/15">Tot P</th>
                <th rowSpan={2} className="px-2 py-2 border-r border-white/15">Total</th>
                <th rowSpan={2} className="px-2 py-2">Kondisi</th>
              </tr>
              <tr>
                {Array.from({ length: matrix.daysInMonth }, (_, i) => i + 1).map((d) => (
                  <React.Fragment key={d}>
                    <th className="px-1.5 py-1 border-r border-white/10 text-[10px] font-normal">B</th>
                    <th className="px-1.5 py-1 border-r border-white/15 text-[10px] font-normal">P</th>
                  </React.Fragment>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredRows.map((r) => (
                <tr key={r.student_id} className="hover:bg-slate-50">
                  <td className="sticky left-0 z-10 bg-white px-2.5 py-2 border-r border-slate-200 text-center">{r.no}</td>
                  <td className="sticky left-8 z-10 bg-white px-3 py-2 border-r border-slate-200">
                    <p className="font-semibold text-[#142B4A] whitespace-nowrap">{r.full_name}</p>
                    <p className="text-[10px] text-slate-500">{r.nickname} · {r.class_name}</p>
                  </td>
                  <td className="px-2.5 py-2 border-r border-slate-100 text-center font-mono">{r.service_code}</td>
                  <td className="px-2.5 py-2 border-r border-slate-100 text-center font-mono">{r.vehicle_label}</td>
                  <td className="px-2.5 py-2 border-r border-slate-100 whitespace-nowrap">{r.driver_label}</td>
                  {matrix.canViewTariff && (
                    <td className="px-2.5 py-2 border-r border-slate-100 text-right whitespace-nowrap">
                      {r.tariff_amount ? formatIDR(r.tariff_amount) : '-'}
                    </td>
                  )}
                  {Array.from({ length: matrix.daysInMonth }, (_, i) => i + 1).map((d) => {
                    const cell = r.days[d];
                    return (
                      <React.Fragment key={d}>
                        <td
                          onClick={() =>
                            canCorrect &&
                            setEditCell({ studentId: r.student_id, name: r.full_name, day: d, direction: 'B', currentStatus: cell.statusB })
                          }
                          className={`px-1.5 py-2 border-r border-slate-100 text-center ${cellColorClass(cell.statusB)} ${canCorrect ? 'cursor-pointer hover:opacity-75' : ''}`}
                          title={`Tgl ${d} B: ${cell.statusB}`}
                        >
                          {cell.B}
                        </td>
                        <td
                          onClick={() =>
                            canCorrect &&
                            setEditCell({ studentId: r.student_id, name: r.full_name, day: d, direction: 'P', currentStatus: cell.statusP })
                          }
                          className={`px-1.5 py-2 border-r border-slate-200 text-center ${cellColorClass(cell.statusP)} ${canCorrect ? 'cursor-pointer hover:opacity-75' : ''}`}
                          title={`Tgl ${d} P: ${cell.statusP}`}
                        >
                          {cell.P}
                        </td>
                      </React.Fragment>
                    );
                  })}
                  <td className="px-2 py-2 border-r border-slate-100 text-center font-semibold">{r.total_b}</td>
                  <td className="px-2 py-2 border-r border-slate-100 text-center font-semibold">{r.total_p}</td>
                  <td className="px-2 py-2 border-r border-slate-100 text-center font-bold text-[#1755CE]">{r.total_trips}</td>
                  <td className="px-2 py-2 text-center font-mono font-semibold">{r.condition}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={Boolean(editCell)} onClose={() => setEditCell(null)} title="Koreksi Absensi (Audit Log)" size="md">
        {editCell && (
          <form onSubmit={handleSaveCorrection} className="space-y-3 text-xs">
            <p className="text-slate-600">
              Siswa: <strong>{editCell.name}</strong> · Tanggal <strong>{editCell.day}/{month}/{year}</strong> ({editCell.direction === 'B' ? 'Berangkat' : 'Pulang'})
            </p>
            <SelectField
              label="Status Absensi Baru"
              value={newStatus}
              options={['Menggunakan layanan', 'Tidak menggunakan layanan', 'Izin', 'Sakit', 'Kendala operasional', 'Tidak dijadwalkan']}
              onChange={setNewStatus}
            />
            <InputField
              label="Alasan Koreksi (Wajib dicatat di Audit Log)"
              required
              value={reason}
              onChange={setReason}
              placeholder="Contoh: Konfirmasi ulang dengan pengemudi & orang tua"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditCell(null)} className="px-4 py-2 border border-slate-200 rounded-lg">Batal</button>
              <button type="submit" className="px-4 py-2 bg-[#1755CE] text-white font-semibold rounded-lg">Simpan Koreksi</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};

// ============================================================================
// DAILY ATTENDANCE & TRIPS ADMIN VIEWS
// ============================================================================
const DailyAttendanceAdminView: React.FC<{ today: string; showToast: (m: string, k?: 'success' | 'error') => void }> = ({ today, showToast }) => {
  const [date, setDate] = useState(today);
  const [data, setData] = useState<{
    assignments: Record<string, string>[];
    students: Record<string, string>[];
    vehicles: Record<string, string>[];
    attendance: Record<string, string>[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<typeof data>(`/api/trips?date=${encodeURIComponent(date)}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  const stuMap = new Map((data?.students || []).map((s) => [s.student_id, s]));
  const vehMap = new Map((data?.vehicles || []).map((v) => [v.vehicle_id, v]));

  const rows = (data?.assignments || []).map((a) => {
    const att = (data?.attendance || []).find((x) => x.student_id === a.student_id && x.direction === a.direction);
    return {
      id: a.assignment_id,
      student_id: a.student_id,
      student_name: stuMap.get(a.student_id)?.full_name || a.student_id,
      vehicle_code: vehMap.get(a.vehicle_id)?.vehicle_code || '-',
      direction: a.direction,
      status: att?.attendance_status || 'Belum diisi',
      verification: att?.verification_status || '-',
    };
  });

  const handleQuickUpdate = async (row: typeof rows[0], status: string) => {
    try {
      await apiFetch('/api/attendance/batch', {
        method: 'POST',
        body: JSON.stringify({
          entries: [{ student_id: row.student_id, date, direction: row.direction, attendance_status: status }],
          mode: 'submit',
          reason: 'Verifikasi admin harian',
        }),
      });
      showToast('Status absensi diperbarui.', 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui absensi.', 'error');
    }
  };

  return (
    <DataTable
      title="Absensi Harian Antar Jemput"
      subtitle="Membedakan status Belum Diisi dari Tidak Menggunakan Layanan."
      data={rows}
      rowKey={(r) => r.id}
      loading={loading}
      onRefresh={load}
      filterSlot={<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white" />}
      columns={[
        { key: 'stu', header: 'Siswa', sortable: true, sortValue: (r) => r.student_name, exportValue: (r) => r.student_name, render: (r) => <strong>{r.student_name}</strong> },
        { key: 'veh', header: 'Mobil', exportValue: (r) => r.vehicle_code, render: (r) => <span className="font-mono">{r.vehicle_code}</span> },
        { key: 'dir', header: 'Arah', exportValue: (r) => r.direction, render: (r) => r.direction === 'B' ? 'Berangkat' : 'Pulang' },
        { key: 'st', header: 'Status Kehadiran', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
        { key: 'ver', header: 'Verifikasi', exportValue: (r) => r.verification, render: (r) => r.verification },
        {
          key: 'act',
          header: 'Koreksi Cepat',
          align: 'right',
          render: (r) => (
            <select
              value={r.status}
              onChange={(e) => handleQuickUpdate(r, e.target.value)}
              className="px-2 py-1 text-xs border border-slate-200 rounded bg-white"
            >
              <option>Belum diisi</option>
              <option>Menggunakan layanan</option>
              <option>Tidak menggunakan layanan</option>
              <option>Izin</option>
              <option>Sakit</option>
            </select>
          ),
        },
      ]}
    />
  );
};

const DailyTripsView: React.FC<{
  today: string;
  bootstrap: BootstrapResponse;
  showToast: (m: string, k?: 'success' | 'error') => void;
}> = ({ today, bootstrap, showToast }) => {
  const [date, setDate] = useState(today);
  const [trips, setTrips] = useState<Record<string, string>[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ route_id: '', vehicle_id: '', driver_id: '', direction: 'B', scheduled_start: '06:00' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ trips: Record<string, string>[] }>(`/api/trips?date=${encodeURIComponent(date)}`);
      setTrips(res.trips || []);
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  const vehMap = new Map(bootstrap.lookups.vehicles.map((v) => [v.vehicle_id, v.vehicle_code]));
  const drvMap = new Map(bootstrap.lookups.drivers.map((d) => [d.driver_id, d.full_name]));
  const rteMap = new Map(bootstrap.lookups.routes.map((r) => [r.route_id, r.route_name]));

  const createTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/trips', { method: 'POST', body: JSON.stringify({ ...form, date }) });
      showToast('Jadwal perjalanan berhasil dibuat.', 'success');
      setModalOpen(false);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat perjalanan.', 'error');
    }
  };

  return (
    <>
      <DataTable
        title="Jadwal & Perjalanan Harian"
        data={trips}
        rowKey={(r) => r.trip_id}
        loading={loading}
        onRefresh={load}
        filterSlot={<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white" />}
        primaryAction={
          <button type="button" onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#1755CE] text-white rounded-lg">
            <Plus className="w-3.5 h-3.5" />
            <span>Buat Perjalanan</span>
          </button>
        }
        columns={[
          { key: 'id', header: 'Trip ID', exportValue: (r) => r.trip_id, render: (r) => <span className="font-mono">{r.trip_id}</span> },
          { key: 'rte', header: 'Rute', exportValue: (r) => rteMap.get(r.route_id) || '-', render: (r) => rteMap.get(r.route_id) || '-' },
          { key: 'veh', header: 'Mobil', exportValue: (r) => vehMap.get(r.vehicle_id) || '-', render: (r) => <span className="font-mono font-semibold">{vehMap.get(r.vehicle_id) || '-'}</span> },
          { key: 'drv', header: 'Pengemudi', exportValue: (r) => drvMap.get(r.driver_id) || '-', render: (r) => drvMap.get(r.driver_id) || '-' },
          { key: 'dir', header: 'Arah', exportValue: (r) => r.direction, render: (r) => r.direction === 'B' ? 'Berangkat' : 'Pulang' },
          { key: 'jam', header: 'Jadwal', exportValue: (r) => r.scheduled_start, render: (r) => r.scheduled_start },
          { key: 'st', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
        ]}
      />
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Jadwalkan Perjalanan Harian" size="md">
        <form onSubmit={createTrip} className="space-y-3 text-xs">
          <SelectField label="Rute" value={form.route_id} options={[{ value: '', label: '-- Pilih Rute --' }, ...bootstrap.lookups.routes.map((r) => ({ value: r.route_id, label: r.route_name }))]} onChange={(v) => setForm({ ...form, route_id: v })} />
          <SelectField label="Kendaraan" value={form.vehicle_id} options={[{ value: '', label: '-- Pilih Kendaraan --' }, ...bootstrap.lookups.vehicles.map((v) => ({ value: v.vehicle_id, label: v.vehicle_code }))]} onChange={(v) => setForm({ ...form, vehicle_id: v })} />
          <SelectField label="Pengemudi" value={form.driver_id} options={[{ value: '', label: '-- Pilih Pengemudi --' }, ...bootstrap.lookups.drivers.map((d) => ({ value: d.driver_id, label: d.full_name }))]} onChange={(v) => setForm({ ...form, driver_id: v })} />
          <SelectField label="Arah" value={form.direction} options={['B', 'P']} onChange={(v) => setForm({ ...form, direction: v })} />
          <InputField label="Jam Mulai" value={form.scheduled_start} onChange={(v) => setForm({ ...form, scheduled_start: v })} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-slate-200 rounded-lg">Batal</button>
            <button type="submit" className="px-4 py-2 bg-[#1755CE] text-white font-semibold rounded-lg">Simpan</button>
          </div>
        </form>
      </Modal>
    </>
  );
};

// ============================================================================
// SERVICE CHANGES & REPLACEMENT VEHICLES
// ============================================================================
const SimpleOpsTable: React.FC<{
  endpoint: string;
  title: string;
  idKey: string;
  user: UserProfile;
  showToast: (m: string, k?: 'success' | 'error') => void;
  mode: 'changes' | 'replacements';
  bootstrap: BootstrapResponse;
}> = ({ endpoint, title, idKey, user, showToast, mode, bootstrap }) => {
  const [items, setItems] = useState<Record<string, string>[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({ status: 'Aktif', effective_date: todayJakartaISO(), effective_from: todayJakartaISO() });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: Record<string, string>[] }>(endpoint);
      setItems(res.items || []);
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    load();
  }, [load]);

  const vehMap = new Map(bootstrap.lookups.vehicles.map((v) => [v.vehicle_id, v.vehicle_code]));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(endpoint, { method: 'POST', body: JSON.stringify(form) });
      showToast('Data berhasil disimpan.', 'success');
      setModalOpen(false);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan.', 'error');
    }
  };

  return (
    <>
      <DataTable
        title={title}
        data={items}
        rowKey={(r) => r[idKey]}
        loading={loading}
        onRefresh={load}
        canExport
        printedBy={user.full_name}
        primaryAction={
          <button type="button" onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#1755CE] text-white rounded-lg">
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah</span>
          </button>
        }
        columns={
          mode === 'changes'
            ? [
                { key: 'type', header: 'Jenis Perubahan', exportValue: (r) => r.change_type, render: (r) => <strong>{r.change_type}</strong> },
                { key: 'stu', header: 'Student ID', exportValue: (r) => r.student_id, render: (r) => <span className="font-mono">{r.student_id}</span> },
                { key: 'old', header: 'Data Lama', exportValue: (r) => r.old_value, render: (r) => r.old_value },
                { key: 'new', header: 'Data Baru', exportValue: (r) => r.new_value, render: (r) => r.new_value },
                { key: 'eff', header: 'Efektif', exportValue: (r) => formatDateID(r.effective_date), render: (r) => formatDateID(r.effective_date) },
                { key: 'st', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
              ]
            : [
                { key: 'orig', header: 'Kendaraan Utama', exportValue: (r) => vehMap.get(r.original_vehicle_id) || r.original_vehicle_id, render: (r) => vehMap.get(r.original_vehicle_id) || r.original_vehicle_id },
                { key: 'rep', header: 'Kendaraan Pengganti', exportValue: (r) => vehMap.get(r.replacement_vehicle_id) || r.replacement_vehicle_id, render: (r) => <strong>{vehMap.get(r.replacement_vehicle_id) || r.replacement_vehicle_id}</strong> },
                { key: 'dir', header: 'Arah', exportValue: (r) => r.direction, render: (r) => r.direction },
                { key: 'from', header: 'Mulai', exportValue: (r) => formatDateID(r.effective_from), render: (r) => formatDateID(r.effective_from) },
                { key: 'until', header: 'Selesai', exportValue: (r) => formatDateID(r.effective_until), render: (r) => formatDateID(r.effective_until) },
                { key: 'rsn', header: 'Alasan', exportValue: (r) => r.reason, render: (r) => r.reason },
                { key: 'st', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
              ]
        }
      />
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={`Tambah ${title}`} size="md">
        <form onSubmit={handleSave} className="space-y-3 text-xs">
          {mode === 'changes' ? (
            <>
              <InputField label="Student UUID" required value={form.student_id || ''} onChange={(v) => setForm({ ...form, student_id: v })} />
              <SelectField label="Kategori Perubahan" value={form.change_type || 'Perubahan kendaraan'} options={['Pendaftaran siswa baru', 'Berhenti layanan', 'Berhenti sementara', 'Aktif kembali', 'Perubahan alamat', 'Perubahan kelas', 'Perubahan kendaraan', 'Perubahan jenis layanan', 'Perubahan tarif']} onChange={(v) => setForm({ ...form, change_type: v })} />
              <InputField label="Data Sebelumnya" value={form.old_value || ''} onChange={(v) => setForm({ ...form, old_value: v })} />
              <InputField label="Data Baru" required value={form.new_value || ''} onChange={(v) => setForm({ ...form, new_value: v })} />
              <InputField label="Tanggal Efektif" type="date" value={form.effective_date || ''} onChange={(v) => setForm({ ...form, effective_date: v })} />
              <InputField label="Alasan" value={form.reason || ''} onChange={(v) => setForm({ ...form, reason: v })} />
            </>
          ) : (
            <>
              <SelectField label="Kendaraan Utama" value={form.original_vehicle_id || ''} options={[{ value: '', label: '-- Pilih --' }, ...bootstrap.lookups.vehicles.map((v) => ({ value: v.vehicle_id, label: v.vehicle_code }))]} onChange={(v) => setForm({ ...form, original_vehicle_id: v })} />
              <SelectField label="Kendaraan Pengganti" value={form.replacement_vehicle_id || ''} options={[{ value: '', label: '-- Pilih --' }, ...bootstrap.lookups.vehicles.map((v) => ({ value: v.vehicle_id, label: `${v.vehicle_code} (${v.status})` }))]} onChange={(v) => setForm({ ...form, replacement_vehicle_id: v })} />
              <SelectField label="Arah" value={form.direction || 'BP'} options={['BP', 'B', 'P']} onChange={(v) => setForm({ ...form, direction: v })} />
              <InputField label="Tanggal Mulai" type="date" value={form.effective_from || ''} onChange={(v) => setForm({ ...form, effective_from: v })} />
              <InputField label="Tanggal Selesai" type="date" value={form.effective_until || ''} onChange={(v) => setForm({ ...form, effective_until: v })} />
              <InputField label="Alasan Penggantian" required value={form.reason || ''} onChange={(v) => setForm({ ...form, reason: v })} />
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-slate-200 rounded-lg">Batal</button>
            <button type="submit" className="px-4 py-2 bg-[#1755CE] text-white font-semibold rounded-lg">Simpan</button>
          </div>
        </form>
      </Modal>
    </>
  );
};
