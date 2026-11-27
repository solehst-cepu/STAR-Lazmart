import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Printer, RefreshCw } from 'lucide-react';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { StatusText } from '../components/ui/StatusText';
import { useToast } from '../components/ui/Toast';
import { apiFetch } from '../lib/api';
import { exportMonthlyMatrixExcel, exportToExcel, exportToPDF } from '../lib/export';
import { formatDateID, formatIDR, MONTH_NAMES_ID, todayJakartaISO } from '../lib/format';
import { BootstrapResponse, PermissionMap, UserProfile } from '../types';

interface ReportsPageProps {
  user: UserProfile;
  permissions: PermissionMap;
  bootstrap: BootstrapResponse;
}

type ReportTab = 'participants' | 'attendance' | 'care' | 'finance';

interface MonthlyReportRow {
  no: number;
  student_id: string;
  school_student_id: string;
  full_name: string;
  school_unit: string;
  class_name: string;
  nickname: string;
  service_code: string;
  driver_label: string;
  vehicle_label: string;
  tariff_amount: number | null;
  days: Record<number, { B: string; P: string }>;
  total_b: number;
  total_p: number;
  total_trips: number;
  condition: string;
  notes: string;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({ user, permissions, bootstrap }) => {
  const { showToast } = useToast();
  const canViewFinance =
    user.role === 'super_admin' ||
    Boolean(permissions.invoices?.read) ||
    Boolean(permissions.fees?.read);
  const canExport =
    user.role === 'super_admin' || Boolean(permissions.reports?.export);

  const [tab, setTab] = useState<ReportTab>('participants');
  const [period, setPeriod] = useState(todayJakartaISO().slice(0, 7));
  const [unitFilter, setUnitFilter] = useState('Semua');
  const [vehicleFilter, setVehicleFilter] = useState('Semua');
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [loading, setLoading] = useState(true);

  const [students, setStudents] = useState<Record<string, string>[]>([]);
  const [monthlyData, setMonthlyData] = useState<{
    daysInMonth: number;
    rows: MonthlyReportRow[];
  }>({ daysInMonth: 30, rows: [] });
  const [careData, setCareData] = useState<{
    results: Record<string, string>[];
    incidents: Record<string, string>[];
    inspections: Record<string, string>[];
    maintenance: Record<string, string>[];
  }>({ results: [], incidents: [], inspections: [], maintenance: [] });
  const [financeData, setFinanceData] = useState<{
    invoices: Record<string, string>[];
    fees: Record<string, string>[];
    payments: Record<string, string>[];
    students: Record<string, string>[];
  }>({ invoices: [], fees: [], payments: [], students: [] });

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'participants') {
        const res = await apiFetch<{ students: Record<string, string>[] }>('/api/students');
        setStudents(res.students || []);
      } else if (tab === 'attendance') {
        const res = await apiFetch<{ daysInMonth: number; rows: MonthlyReportRow[] }>(
          `/api/attendance/monthly?period=${encodeURIComponent(period)}`
        );
        setMonthlyData({ daysInMonth: res.daysInMonth || 30, rows: res.rows || [] });
      } else if (tab === 'care') {
        const res = await apiFetch<typeof careData>('/api/care/overview');
        setCareData({
          results: res.results || [],
          incidents: res.incidents || [],
          inspections: res.inspections || [],
          maintenance: res.maintenance || [],
        });
      } else if (tab === 'finance' && canViewFinance) {
        const res = await apiFetch<typeof financeData>(
          `/api/finance/overview?period=${encodeURIComponent(period)}`
        );
        setFinanceData({
          invoices: res.invoices || [],
          fees: res.fees || [],
          payments: res.payments || [],
          students: res.students || [],
        });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data laporan.', 'error');
    } finally {
      setLoading(false);
    }
  }, [tab, period, canViewFinance, showToast]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const periodLabel = useMemo(() => {
    const [yr, mo] = period.split('-').map(Number);
    if (!yr || !mo) return period;
    return `${MONTH_NAMES_ID[mo - 1] || mo} ${yr}`;
  }, [period]);

  const filteredStudents = useMemo(
    () =>
      students.filter(
        (s) => unitFilter === 'Semua' || s.school_unit === unitFilter
      ),
    [students, unitFilter]
  );

  const filteredMonthly = useMemo(
    () =>
      monthlyData.rows.filter(
        (r) =>
          (unitFilter === 'Semua' || r.school_unit === unitFilter) &&
          (vehicleFilter === 'Semua' || r.vehicle_label.includes(vehicleFilter))
      ),
    [monthlyData.rows, unitFilter, vehicleFilter]
  );

  const studentNameMap = useMemo(
    () => new Map(financeData.students.map((s) => [s.student_id, s])),
    [financeData.students]
  );

  const filteredInvoices = useMemo(
    () =>
      financeData.invoices.filter((inv) => {
        if (inv.billing_period !== period) return false;
        if (unitFilter === 'Semua') return true;
        return studentNameMap.get(inv.student_id)?.school_unit === unitFilter;
      }),
    [financeData.invoices, period, unitFilter, studentNameMap]
  );

  const participantCols: DataColumn<Record<string, string>>[] = [
    { key: 'school_student_id', header: 'ID Siswa', sortable: true, sortValue: (r) => r.school_student_id, exportValue: (r) => r.school_student_id, render: (r) => <span className="font-mono text-[11px]">{r.school_student_id}</span> },
    { key: 'full_name', header: 'Nama Siswa', sortable: true, sortValue: (r) => r.full_name, exportValue: (r) => r.full_name, render: (r) => <span className="font-medium">{r.full_name}</span> },
    { key: 'school_unit', header: 'Unit', sortable: true, sortValue: (r) => r.school_unit, exportValue: (r) => r.school_unit, render: (r) => r.school_unit },
    { key: 'class_name', header: 'Kelas', sortable: true, sortValue: (r) => r.class_name, exportValue: (r) => r.class_name, render: (r) => r.class_name },
    { key: 'pickup_address', header: 'Alamat Jemput', exportValue: (r) => r.pickup_address, render: (r) => <span className="max-w-xs truncate block">{r.pickup_address}</span> },
    { key: 'start_date', header: 'Mulai', sortable: true, sortValue: (r) => r.start_date, exportValue: (r) => formatDateID(r.start_date), render: (r) => formatDateID(r.start_date) },
    { key: 'status', header: 'Status', sortable: true, sortValue: (r) => r.status, exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
  ];

  const monthlyCols: DataColumn<MonthlyReportRow>[] = [
    { key: 'no', header: 'No', align: 'center', sortValue: (r) => r.no, exportValue: (r) => r.no, render: (r) => r.no },
    { key: 'school_student_id', header: 'ID Siswa', sortValue: (r) => r.school_student_id, exportValue: (r) => r.school_student_id, render: (r) => <span className="font-mono text-[11px]">{r.school_student_id}</span> },
    { key: 'full_name', header: 'Nama Siswa', sortable: true, sortValue: (r) => r.full_name, exportValue: (r) => r.full_name, render: (r) => <span className="font-medium">{r.full_name}</span> },
    { key: 'class_name', header: 'Kelas', sortValue: (r) => r.class_name, exportValue: (r) => r.class_name, render: (r) => r.class_name },
    { key: 'service_code', header: 'Layanan', align: 'center', sortValue: (r) => r.service_code, exportValue: (r) => r.service_code, render: (r) => r.service_code },
    { key: 'vehicle_label', header: 'Mobil', sortValue: (r) => r.vehicle_label, exportValue: (r) => r.vehicle_label, render: (r) => r.vehicle_label },
    { key: 'driver_label', header: 'Pengemudi', sortValue: (r) => r.driver_label, exportValue: (r) => r.driver_label, render: (r) => r.driver_label },
    { key: 'total_b', header: 'Total B', align: 'right', sortable: true, sortValue: (r) => r.total_b, exportValue: (r) => r.total_b, render: (r) => r.total_b },
    { key: 'total_p', header: 'Total P', align: 'right', sortable: true, sortValue: (r) => r.total_p, exportValue: (r) => r.total_p, render: (r) => r.total_p },
    { key: 'total_trips', header: 'Total Trip', align: 'right', sortable: true, sortValue: (r) => r.total_trips, exportValue: (r) => r.total_trips, render: (r) => <span className="font-semibold">{r.total_trips}</span> },
    { key: 'condition', header: 'Kondisi', exportValue: (r) => r.condition, render: (r) => r.condition },
  ];

  const incidentCols: DataColumn<Record<string, string>>[] = [
    { key: 'incident_id', header: 'ID Insiden', exportValue: (r) => r.incident_id, render: (r) => <span className="font-mono text-[11px]">{r.incident_id}</span> },
    { key: 'reported_at', header: 'Tanggal', sortable: true, sortValue: (r) => r.reported_at, exportValue: (r) => formatDateID(r.reported_at), render: (r) => formatDateID(r.reported_at) },
    { key: 'category', header: 'Kategori', sortable: true, sortValue: (r) => r.category, exportValue: (r) => r.category, render: (r) => r.category },
    { key: 'severity', header: 'Tingkat', sortable: true, sortValue: (r) => r.severity, exportValue: (r) => r.severity, render: (r) => <StatusText status={r.severity} /> },
    { key: 'description', header: 'Deskripsi', exportValue: (r) => r.description, render: (r) => <span className="max-w-sm truncate block">{r.description}</span> },
    { key: 'status', header: 'Status', sortable: true, sortValue: (r) => r.status, exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
  ];

  const invoiceCols: DataColumn<Record<string, string>>[] = [
    { key: 'invoice_number', header: 'No. Tagihan', sortable: true, sortValue: (r) => r.invoice_number, exportValue: (r) => r.invoice_number, render: (r) => <span className="font-mono text-[11px]">{r.invoice_number}</span> },
    { key: 'student_id', header: 'Siswa', sortable: true, sortValue: (r) => studentNameMap.get(r.student_id)?.full_name || r.student_id, exportValue: (r) => studentNameMap.get(r.student_id)?.full_name || r.student_id, render: (r) => studentNameMap.get(r.student_id)?.full_name || r.student_id },
    { key: 'unit', header: 'Unit', exportValue: (r) => studentNameMap.get(r.student_id)?.school_unit || '-', render: (r) => studentNameMap.get(r.student_id)?.school_unit || '-' },
    { key: 'base_amount', header: 'Tarif Dasar', align: 'right', sortValue: (r) => Number(r.base_amount), exportValue: (r) => Number(r.base_amount), render: (r) => formatIDR(r.base_amount) },
    { key: 'total_amount', header: 'Total Tagihan', align: 'right', sortValue: (r) => Number(r.total_amount), exportValue: (r) => Number(r.total_amount), render: (r) => <span className="font-semibold">{formatIDR(r.total_amount)}</span> },
    { key: 'status', header: 'Status', sortable: true, sortValue: (r) => r.status, exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
  ];

  const toExportCols = <T,>(cols: DataColumn<T>[]) =>
    cols.map((c) => ({
      header: c.header,
      accessor: (r: T) => (c.exportValue ? c.exportValue(r) : ''),
    }));

  const handleExportCustomPDF = () => {
    if (!canExport) {
      showToast('Role Anda tidak memiliki izin ekspor laporan.', 'warning');
      return;
    }
    if (tab === 'participants') {
      exportToPDF({
        filename: `STAR_Laporan_Peserta_${period}`,
        title: 'Laporan Peserta Layanan Transportasi STAR',
        period: periodLabel,
        printedBy: user.full_name,
        orientation,
        summaryLine: `Total peserta ditampilkan: ${filteredStudents.length} siswa (Unit: ${unitFilter})`,
        columns: toExportCols(participantCols),
        rows: filteredStudents,
        module: 'reports',
      });
    } else if (tab === 'attendance') {
      exportToPDF({
        filename: `STAR_Rekap_Absensi_${period}`,
        title: 'Rekap Absensi Antar-Jemput Siswa',
        period: periodLabel,
        printedBy: user.full_name,
        orientation,
        summaryLine: `Total baris: ${filteredMonthly.length} · Hari pada bulan ini: ${monthlyData.daysInMonth}`,
        columns: toExportCols(monthlyCols),
        rows: filteredMonthly,
        module: 'reports',
      });
    } else if (tab === 'care') {
      exportToPDF({
        filename: `STAR_Laporan_Care_Insiden_${period}`,
        title: 'Laporan STAR Care, Keselamatan & Insiden',
        period: periodLabel,
        printedBy: user.full_name,
        orientation,
        summaryLine: `Checklist: ${careData.results.length} · Inspeksi: ${careData.inspections.length} · Insiden: ${careData.incidents.length}`,
        columns: toExportCols(incidentCols),
        rows: careData.incidents,
        module: 'reports',
      });
    } else if (tab === 'finance' && canViewFinance) {
      const totalAmt = filteredInvoices.reduce((s, i) => s + (Number(i.total_amount) || 0), 0);
      exportToPDF({
        filename: `STAR_Laporan_Tagihan_${period}`,
        title: 'Laporan Tagihan Layanan STAR',
        period: periodLabel,
        printedBy: user.full_name,
        orientation,
        summaryLine: `Total tagihan (${filteredInvoices.length} invoice): ${formatIDR(totalAmt)}`,
        columns: toExportCols(invoiceCols),
        rows: filteredInvoices,
        module: 'reports',
      });
    }
  };

  const handleExportCustomExcel = () => {
    if (!canExport) {
      showToast('Role Anda tidak memiliki izin ekspor laporan.', 'warning');
      return;
    }
    if (tab === 'attendance') {
      exportMonthlyMatrixExcel({
        period,
        daysInMonth: monthlyData.daysInMonth,
        rows: filteredMonthly,
        includeTariff: canViewFinance,
      });
      return;
    }
    if (tab === 'participants') {
      exportToExcel({
        filename: `STAR_Peserta_${period}`,
        sheetName: 'Peserta STAR',
        columns: toExportCols(participantCols),
        rows: filteredStudents,
        module: 'reports',
      });
    } else if (tab === 'care') {
      exportToExcel({
        filename: `STAR_Insiden_${period}`,
        sheetName: 'Insiden STAR Care',
        columns: toExportCols(incidentCols),
        rows: careData.incidents,
        module: 'reports',
      });
    } else if (tab === 'finance' && canViewFinance) {
      exportToExcel({
        filename: `STAR_Tagihan_${period}`,
        sheetName: `Tagihan ${period}`,
        columns: toExportCols(invoiceCols),
        rows: filteredInvoices,
        module: 'reports',
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 no-print">
        <div>
          <h1 className="text-lg font-bold text-[#142B4A] font-display">
            Pusat Laporan &amp; Ekspor
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Pratinjau laporan operasional, keselamatan STAR Care, dan keuangan dengan kop resmi Lazuardi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          />
          <select
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="Semua">Semua Unit</option>
            <option value="TK">TK</option>
            <option value="SD">SD</option>
            <option value="SMP">SMP</option>
          </select>
          {tab === 'attendance' && (
            <select
              value={vehicleFilter}
              onChange={(e) => setVehicleFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="Semua">Semua Mobil</option>
              {bootstrap.lookups.vehicles.map((v) => (
                <option key={v.vehicle_id} value={v.vehicle_code}>
                  {v.vehicle_code}
                </option>
              ))}
            </select>
          )}
          <select
            value={orientation}
            onChange={(e) => setOrientation(e.target.value as 'landscape' | 'portrait')}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            title="Orientasi halaman PDF"
          >
            <option value="landscape">PDF Landscape</option>
            <option value="portrait">PDF Portrait</option>
          </select>
          <button
            type="button"
            onClick={loadReport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
          {canExport && (
            <>
              <button
                type="button"
                onClick={handleExportCustomExcel}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#16A34A]" />
                <span>Export Excel</span>
              </button>
              <button
                type="button"
                onClick={handleExportCustomPDF}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#1755CE] text-white rounded-lg hover:bg-blue-700"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2 no-print">
        {(
          [
            { id: 'participants', label: 'Peserta & Armada' },
            { id: 'attendance', label: 'Absensi Bulanan' },
            { id: 'care', label: 'STAR Care & Insiden' },
            ...(canViewFinance ? [{ id: 'finance' as const, label: 'Tagihan & Keuangan' }] : []),
          ] as Array<{ id: ReportTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
              tab === t.id
                ? 'bg-[#1755CE] text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Print Header */}
      <div className="hidden print:block border-b-2 border-[#142B4A] pb-3 mb-4">
        <h2 className="text-lg font-bold text-[#142B4A]">
          STAR — Student Transportation &amp; Assisted Rides (Lazuardi General Affairs)
        </h2>
        <p className="text-xs text-slate-600">
          Periode: {periodLabel} · Dicetak oleh: {user.full_name}
        </p>
      </div>

      {tab === 'participants' && (
        <DataTable
          title={`Pratinjau Laporan Peserta STAR (${unitFilter})`}
          subtitle="Sumber data langsung dari worksheet STUDENTS"
          data={filteredStudents}
          columns={participantCols}
          rowKey={(r) => r.student_id}
          loading={loading}
          canExport={canExport}
          exportModule="reports"
          exportFilename={`STAR_Peserta_${period}`}
          printedBy={user.full_name}
        />
      )}

      {tab === 'attendance' && (
        <DataTable
          title={`Pratinjau Rekap Absensi Bulanan — ${periodLabel}`}
          subtitle={`Jumlah hari kalender bulan terpilih: ${monthlyData.daysInMonth} hari`}
          data={filteredMonthly}
          columns={monthlyCols}
          rowKey={(r) => r.student_id}
          loading={loading}
          canExport={canExport}
          exportModule="reports"
          exportFilename={`STAR_Absensi_${period}`}
          printedBy={user.full_name}
        />
      )}

      {tab === 'care' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Checklist Keselamatan</p>
              <p className="text-2xl font-bold text-[#142B4A] tabular-nums mt-1">{careData.results.length}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Inspeksi Kendaraan</p>
              <p className="text-2xl font-bold text-[#142B4A] tabular-nums mt-1">{careData.inspections.length}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Perawatan Armada</p>
              <p className="text-2xl font-bold text-[#142B4A] tabular-nums mt-1">{careData.maintenance.length}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Laporan Insiden</p>
              <p className="text-2xl font-bold text-[#DC2626] tabular-nums mt-1">{careData.incidents.length}</p>
            </div>
          </div>
          <DataTable
            title="Laporan Insiden & Kendala STAR Care"
            data={careData.incidents}
            columns={incidentCols}
            rowKey={(r) => r.incident_id}
            loading={loading}
            canExport={canExport}
            exportModule="reports"
            exportFilename={`STAR_Insiden_${period}`}
            printedBy={user.full_name}
          />
        </div>
      )}

      {tab === 'finance' && canViewFinance && (
        <DataTable
          title={`Laporan Tagihan Bulanan — ${periodLabel}`}
          subtitle="Rekap invoice berdasarkan unit dan status finalisasi"
          data={filteredInvoices}
          columns={invoiceCols}
          rowKey={(r) => r.invoice_id}
          loading={loading}
          canExport={canExport}
          exportModule="reports"
          exportFilename={`STAR_Tagihan_${period}`}
          printedBy={user.full_name}
        />
      )}
    </div>
  );
};
