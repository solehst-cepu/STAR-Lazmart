import React, { useCallback, useEffect, useState } from 'react';
import { FileText, RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { exportToPDF } from '../lib/export';
import { formatIDR, todayJakartaISO } from '../lib/format';
import { UserProfile } from '../types';

interface ExecResponse {
  period: string;
  kpis: {
    activeStudents: number;
    activeVehicles: number;
    vehicleOccupancyPct: number | null;
    attendanceCompletenessPct: number | null;
    tripCompletionPct: number | null;
    safetyChecklistPct: number | null;
    handoverCompletenessPct: number | null;
    incidentCount: number;
    unresolvedFollowups: number;
    totalBilled: number;
    totalLazuardiFee: number;
  };
  definitions: Record<string, string>;
}

export const ExecutivePage: React.FC<{ user: UserProfile }> = ({ user }) => {
  const [period, setPeriod] = useState(todayJakartaISO().slice(0, 7));
  const [data, setData] = useState<ExecResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<ExecResponse>(`/api/executive?period=${encodeURIComponent(period)}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    load();
  }, [load]);

  const kpiCards = data
    ? [
        { label: 'Siswa Aktif', value: String(data.kpis.activeStudents), def: 'Total peserta aktif terdaftar pada periode berjalan.' },
        { label: 'Kendaraan Aktif', value: String(data.kpis.activeVehicles), def: 'Unit berstatus Aktif siap operasi.' },
        { label: 'Tingkat Keterisian Kendaraan', value: data.kpis.vehicleOccupancyPct !== null ? `${data.kpis.vehicleOccupancyPct}%` : 'Belum Ada Data', def: data.definitions.vehicleOccupancyPct },
        { label: 'Kelengkapan Absensi', value: data.kpis.attendanceCompletenessPct !== null ? `${data.kpis.attendanceCompletenessPct}%` : 'Belum Ada Data', def: data.definitions.attendanceCompletenessPct },
        { label: 'Penyelesaian Perjalanan', value: data.kpis.tripCompletionPct !== null ? `${data.kpis.tripCompletionPct}%` : 'Belum Ada Data', def: data.definitions.tripCompletionPct },
        { label: 'Kelengkapan Checklist Keselamatan', value: data.kpis.safetyChecklistPct !== null ? `${data.kpis.safetyChecklistPct}%` : 'Belum Ada Data', def: data.definitions.safetyChecklistPct },
        { label: 'Kelengkapan Serah Terima', value: data.kpis.handoverCompletenessPct !== null ? `${data.kpis.handoverCompletenessPct}%` : 'Belum Ada Data', def: data.definitions.handoverCompletenessPct },
        { label: 'Insiden & Tindak Lanjut', value: `${data.kpis.incidentCount} (${data.kpis.unresolvedFollowups} terbuka)`, def: 'Total kendala/insiden dilaporkan beserta tindak lanjut belum selesai.' },
        { label: 'Total Tagihan Periode', value: formatIDR(data.kpis.totalBilled), def: 'Akumulasi nilai tagihan bulanan non-batal.' },
        { label: 'Total Fee Lazuardi', value: formatIDR(data.kpis.totalLazuardiFee), def: 'Akumulasi perhitungan fee Lazuardi pada periode terpilih.' },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-[#142B4A]">
            Executive Dashboard
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Ringkasan KPI operasional, keselamatan, dan keuangan dengan definisi metrik transparan.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="month"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
          />
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
          {data && (
            <button
              type="button"
              onClick={() =>
                exportToPDF({
                  filename: `STAR_Executive_Summary_${period}`,
                  title: 'Executive Summary — STAR Lazuardi',
                  period,
                  printedBy: user.full_name,
                  columns: [
                    { header: 'Indikator KPI', accessor: (r) => r.label },
                    { header: 'Nilai', accessor: (r) => r.value },
                    { header: 'Definisi Perhitungan', accessor: (r) => r.def },
                  ],
                  rows: kpiCards,
                  module: 'executive',
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#1755CE] text-white rounded-lg hover:bg-blue-700"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Export Summary PDF</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {kpiCards.map((k) => (
          <div key={k.label} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">{k.label}</p>
              <p className="font-display text-2xl font-bold text-[#142B4A] mt-1 tabular-nums">
                {k.value}
              </p>
            </div>
            <p className="text-[11px] text-slate-500 mt-3 pt-2 border-t border-slate-100 leading-relaxed">
              {k.def}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};
