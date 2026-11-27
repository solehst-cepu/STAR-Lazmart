import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert, Bus, Users, ClipboardCheck, Wallet } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../lib/api';
import { formatIDR, MONTH_NAMES_ID, todayJakartaISO } from '../lib/format';
import { BootstrapResponse } from '../types';

interface DashboardData {
  period: string;
  participants: {
    totalActive: number;
    tk: number;
    sd: number;
    smp: number;
    newThisMonth: number;
    stoppedThisMonth: number;
    bp: number;
    b: number;
    p: number;
    special: number;
  };
  fleet: {
    totalVehicles: number;
    activeVehicles: number;
    offVehicles: number;
    maintenanceVehicles: number;
    replacementVehicles: number;
    totalCapacity: number;
    occupancyPct: number | null;
    activeDrivers: number;
    activeAssistants: number;
  };
  operations: {
    tripsToday: number;
    notStarted: number;
    inProgress: number;
    completed: number;
    constrained: number;
    attendanceB: number;
    attendanceP: number;
    attendanceIncomplete: number;
  };
  safety: {
    checklistMissing: number;
    checklistFailed: number;
    handoverUnconfirmed: number;
    activeIncidents: number;
    criticalIncidents: number;
    expiringVehicleDocs: number;
    expiringDriverLicenses: number;
  };
  finance: {
    totalBilled: number;
    totalPaid: number;
    totalUnpaid: number;
    totalFee: number;
    totalAdjustment: number;
    totalPartnerNet: number;
  } | null;
  charts: {
    byUnit: Array<{ name: string; value: number }>;
    byService: Array<{ name: string; value: number }>;
    byVehicle: Array<{ code: string; berangkat: number; pulang: number; kapasitas: number; okupansiPct: number }>;
    byArea: Array<{ name: string; value: number }>;
    attendanceTrend: Array<{ date: string; hadir: number; tidakHadir: number }>;
  };
}

const CHART_COLORS = ['#1755CE', '#142B4A', '#E7BE55', '#16A34A', '#F59E0B'];

export const DashboardPage: React.FC<{ bootstrap: BootstrapResponse }> = ({ bootstrap }) => {
  const today = todayJakartaISO();
  const [schoolUnit, setSchoolUnit] = useState('Semua');
  const [areaId, setAreaId] = useState('Semua');
  const [vehicleId, setVehicleId] = useState('Semua');
  const [driverId, setDriverId] = useState('Semua');
  const [month, setMonth] = useState(today.slice(5, 7));
  const [year, setYear] = useState(today.slice(0, 4));

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = new URLSearchParams({ schoolUnit, areaId, vehicleId, driverId, month, year });
      const res = await apiFetch<DashboardData>(`/api/dashboard?${q.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat dashboard.');
    } finally {
      setLoading(false);
    }
  }, [schoolUnit, areaId, vehicleId, driverId, month, year]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      {/* Page Title & Global Filters */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-[#142B4A]">
            Overview Operasional STAR
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Student Transportation &amp; Assisted Rides · Tahun Ajaran{' '}
            {bootstrap.settings.active_academic_year || '2026/2027'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
          >
            {MONTH_NAMES_ID.map((m, idx) => (
              <option key={m} value={String(idx + 1).padStart(2, '0')}>
                {m}
              </option>
            ))}
          </select>
          <select
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="2025">2025</option>
            <option value="2026">2026</option>
            <option value="2027">2027</option>
          </select>
          <select
            value={schoolUnit}
            onChange={(e) => setSchoolUnit(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="Semua">Semua Jenjang</option>
            <option value="TK">TK</option>
            <option value="SD">SD</option>
            <option value="SMP">SMP</option>
          </select>
          <select
            value={areaId}
            onChange={(e) => setAreaId(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="Semua">Semua Wilayah</option>
            {bootstrap.lookups.areas.map((a) => (
              <option key={a.area_id} value={a.area_id}>
                {a.area_name}
              </option>
            ))}
          </select>
          <select
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="Semua">Semua Kendaraan</option>
            {bootstrap.lookups.vehicles.map((v) => (
              <option key={v.vehicle_id} value={v.vehicle_id}>
                {v.vehicle_code}
              </option>
            ))}
          </select>
          <select
            value={driverId}
            onChange={(e) => setDriverId(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="Semua">Semua Pengemudi</option>
            {bootstrap.lookups.drivers.map((d) => (
              <option key={d.driver_id} value={d.driver_id}>
                {d.nickname || d.full_name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-white border border-red-200 rounded-xl p-4 text-xs text-[#DC2626]">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-36 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : data ? (
        <>
          {/* 4 Primary Domain Summary Sections */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* Peserta */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Peserta Aktif</span>
                <Users className="w-4 h-4 text-[#1755CE]" />
              </div>
              <p className="font-display text-2xl font-bold text-[#142B4A] tabular-nums">
                {data.participants.totalActive}
              </p>
              <div className="text-xs text-slate-600 space-y-1 pt-2 border-t border-slate-100 tabular-nums">
                <p>
                  TK: <strong>{data.participants.tk}</strong> · SD: <strong>{data.participants.sd}</strong> · SMP: <strong>{data.participants.smp}</strong>
                </p>
                <p>
                  BP: {data.participants.bp} · B: {data.participants.b} · P: {data.participants.p} · Khusus: {data.participants.special}
                </p>
                <p className="text-[11px] text-slate-500">
                  Baru bulan ini: {data.participants.newThisMonth} · Berhenti: {data.participants.stoppedThisMonth}
                </p>
              </div>
            </div>

            {/* Armada */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Armada &amp; Kru</span>
                <Bus className="w-4 h-4 text-[#1755CE]" />
              </div>
              <div className="flex items-baseline gap-2">
                <p className="font-display text-2xl font-bold text-[#142B4A] tabular-nums">
                  {data.fleet.activeVehicles} / {data.fleet.totalVehicles}
                </p>
                <span className="text-xs text-slate-500">unit aktif</span>
              </div>
              <div className="text-xs text-slate-600 space-y-1 pt-2 border-t border-slate-100 tabular-nums">
                <p>
                  Kapasitas: <strong>{data.fleet.totalCapacity}</strong> kursi · Okupansi:{' '}
                  <strong>{data.fleet.occupancyPct !== null ? `${data.fleet.occupancyPct}%` : 'Belum Ada Data'}</strong>
                </p>
                <p>
                  Off: {data.fleet.offVehicles} · Maint: {data.fleet.maintenanceVehicles} · Pengganti: {data.fleet.replacementVehicles}
                </p>
                <p className="text-[11px] text-slate-500">
                  Pengemudi aktif: {data.fleet.activeDrivers} · Pendamping: {data.fleet.activeAssistants}
                </p>
              </div>
            </div>

            {/* Operasional Hari Ini */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Operasional Hari Ini</span>
                <ClipboardCheck className="w-4 h-4 text-[#16A34A]" />
              </div>
              <div className="flex items-baseline gap-2">
                <p className="font-display text-2xl font-bold text-[#142B4A] tabular-nums">
                  {data.operations.tripsToday}
                </p>
                <span className="text-xs text-slate-500">perjalanan terjadwal</span>
              </div>
              <div className="text-xs text-slate-600 space-y-1 pt-2 border-t border-slate-100 tabular-nums">
                <p>
                  Jalan: <strong>{data.operations.inProgress}</strong> · Selesai: <strong>{data.operations.completed}</strong> · Kendala:{' '}
                  <strong className={data.operations.constrained > 0 ? 'text-[#DC2626]' : ''}>
                    {data.operations.constrained}
                  </strong>
                </p>
                <p>
                  Absensi B: {data.operations.attendanceB} · Absensi P: {data.operations.attendanceP}
                </p>
                <p className="text-[11px] text-slate-500">
                  Belum diisi: {data.operations.attendanceIncomplete} entri
                </p>
              </div>
            </div>

            {/* Keselamatan STAR Care */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">STAR Care &amp; Dokumen</span>
                <ShieldAlert className={`w-4 h-4 ${data.safety.activeIncidents > 0 || data.safety.checklistFailed > 0 ? 'text-[#DC2626]' : 'text-[#16A34A]'}`} />
              </div>
              <div className="flex items-baseline gap-2">
                <p className="font-display text-2xl font-bold text-[#142B4A] tabular-nums">
                  {data.safety.activeIncidents}
                </p>
                <span className="text-xs text-slate-500">
                  insiden aktif ({data.safety.criticalIncidents} kritis)
                </span>
              </div>
              <div className="text-xs text-slate-600 space-y-1 pt-2 border-t border-slate-100 tabular-nums">
                <p>
                  Checklist belum: <strong>{data.safety.checklistMissing}</strong> · Gagal kritis:{' '}
                  <strong className={data.safety.checklistFailed > 0 ? 'text-[#DC2626]' : ''}>{data.safety.checklistFailed}</strong>
                </p>
                <p>Serah terima tertunda: {data.safety.handoverUnconfirmed}</p>
                <p className="text-[11px] text-[#D97706]">
                  SIM/STNK mendekati kedaluwarsa: {data.safety.expiringDriverLicenses} SIM · {data.safety.expiringVehicleDocs} unit
                </p>
              </div>
            </div>
          </div>

          {/* Finance Summary (Strictly Authorized Roles Only) */}
          {data.finance && (
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#142B4A]">
                    Ringkasan Keuangan Periode {data.period}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Ditampilkan khusus untuk pengguna berwenang (Super Admin, Finance, Manajemen).
                  </p>
                </div>
                <Wallet className="w-4 h-4 text-[#1755CE]" />
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 text-xs tabular-nums">
                <div>
                  <p className="text-slate-500">Total Tagihan</p>
                  <p className="font-display text-base font-bold text-[#142B4A] mt-0.5">
                    {formatIDR(data.finance.totalBilled)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Total Terbayar</p>
                  <p className="font-display text-base font-bold text-[#16A34A] mt-0.5">
                    {formatIDR(data.finance.totalPaid)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Belum Dibayar</p>
                  <p className="font-display text-base font-bold text-[#D97706] mt-0.5">
                    {formatIDR(data.finance.totalUnpaid)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Total Fee Lazuardi</p>
                  <p className="font-display text-base font-bold text-[#1755CE] mt-0.5">
                    {formatIDR(data.finance.totalFee)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Koreksi Tagihan</p>
                  <p className="font-display text-base font-bold text-[#142B4A] mt-0.5">
                    {formatIDR(data.finance.totalAdjustment)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Bagian Pengemudi/Mitra</p>
                  <p className="font-display text-base font-bold text-[#142B4A] mt-0.5">
                    {formatIDR(data.finance.totalPartnerNet)}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold text-[#142B4A] mb-4">
                Jumlah Siswa &amp; Kapasitas per Kendaraan
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.byVehicle}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="berangkat" name="Berangkat (B)" fill="#1755CE" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="pulang" name="Pulang (P)" fill="#E7BE55" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="kapasitas" name="Kapasitas Kursi" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold text-[#142B4A] mb-4">
                Distribusi Siswa per Jenjang &amp; Jenis Layanan
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={data.charts.byUnit} dataKey="value" nameKey="name" innerRadius={45} outerRadius={72} paddingAngle={3}>
                      {data.charts.byUnit.map((_, i) => (
                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.byService} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={52} />
                    <Tooltip />
                    <Bar dataKey="value" name="Siswa" fill="#142B4A" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold text-[#142B4A] mb-4">
                Distribusi Peserta per Wilayah
              </h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.byArea}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="value" name="Siswa Aktif" fill="#1755CE" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold text-[#142B4A] mb-4">
                Tren Kehadiran Antar Jemput
              </h3>
              {data.charts.attendanceTrend.length === 0 ? (
                <div className="h-56 flex items-center justify-center text-xs text-slate-500">
                  Belum Ada Data absensi pada periode ini.
                </div>
              ) : (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.charts.attendanceTrend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="hadir" name="Menggunakan Layanan" fill="#16A34A" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="tidakHadir" name="Tidak Menggunakan / Izin" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};
