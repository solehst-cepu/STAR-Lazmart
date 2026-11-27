import React, { useCallback, useEffect, useState } from 'react';
import { LayoutGrid, List, RefreshCw } from 'lucide-react';
import { DataTable, DataColumn } from '../components/ui/DataTable';
import { StatusText } from '../components/ui/StatusText';
import { apiFetch } from '../lib/api';
import { formatDateTimeID, todayJakartaISO } from '../lib/format';

interface MonitoringItem {
  vehicle_id: string;
  vehicle_code: string;
  plate_number: string;
  vehicle_status: string;
  capacity: number;
  driver_name: string;
  assistant_name: string;
  route_name: string;
  scheduledCount: number;
  usingServiceCount: number;
  notUsingCount: number;
  unfilledCount: number;
  boardedCount: number;
  alightedCount: number;
  checklistStatus: string;
  tripStatus: string;
  lastUpdate: string;
  activeIncidents: number;
  incidentNotes: string;
}

export const MonitoringPage: React.FC = () => {
  const [date, setDate] = useState(todayJakartaISO());
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [items, setItems] = useState<MonitoringItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ items: MonitoringItem[] }>(`/api/monitoring?date=${encodeURIComponent(date)}`);
      setItems(res.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat monitoring harian.');
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(load, 90_000); // Efficient 90s interval
    return () => clearInterval(id);
  }, [autoRefresh, load]);

  const columns: DataColumn<MonitoringItem>[] = [
    { key: 'code', header: 'Kendaraan', sortable: true, sortValue: (r) => r.vehicle_code, exportValue: (r) => r.vehicle_code, render: (r) => <strong>{r.vehicle_code}</strong> },
    { key: 'driver', header: 'Pengemudi', sortable: true, sortValue: (r) => r.driver_name, exportValue: (r) => r.driver_name, render: (r) => r.driver_name },
    { key: 'assistant', header: 'Pendamping', exportValue: (r) => r.assistant_name, render: (r) => r.assistant_name },
    { key: 'sched', header: 'Dijadwalkan', align: 'right', exportValue: (r) => r.scheduledCount, render: (r) => r.scheduledCount },
    { key: 'use', header: 'Hadir', align: 'right', exportValue: (r) => r.usingServiceCount, render: (r) => r.usingServiceCount },
    { key: 'unfilled', header: 'Belum Diisi', align: 'right', exportValue: (r) => r.unfilledCount, render: (r) => r.unfilledCount },
    { key: 'board', header: 'Naik / Turun', align: 'center', exportValue: (r) => `${r.boardedCount}/${r.alightedCount}`, render: (r) => <span className="tabular-nums">{r.boardedCount} / {r.alightedCount}</span> },
    { key: 'chk', header: 'Checklist', exportValue: (r) => r.checklistStatus, render: (r) => <StatusText status={r.checklistStatus} /> },
    { key: 'trip', header: 'Status Perjalanan', exportValue: (r) => r.tripStatus, render: (r) => <StatusText status={r.tripStatus} /> },
    { key: 'upd', header: 'Pembaruan Terakhir', exportValue: (r) => formatDateTimeID(r.lastUpdate), render: (r) => formatDateTimeID(r.lastUpdate) },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-[#142B4A]">
            Monitoring Aktivitas Harian Armada
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Status didasarkan pada aktivitas terakhir yang dicatat pengemudi/pendamping (tanpa live GPS).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
          />
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg cursor-pointer">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="rounded border-slate-300 text-[#1755CE]"
            />
            <span>Auto-refresh (90 dtk)</span>
          </label>
          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`px-2.5 py-1 text-xs rounded-md flex items-center gap-1 ${viewMode === 'cards' ? 'bg-white text-[#142B4A] font-semibold shadow-xs' : 'text-slate-600'}`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Kartu</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1 text-xs rounded-md flex items-center gap-1 ${viewMode === 'table' ? 'bg-white text-[#142B4A] font-semibold shadow-xs' : 'text-slate-600'}`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Tabel</span>
            </button>
          </div>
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

      {error && <div className="p-4 bg-white border border-red-200 rounded-xl text-xs text-[#DC2626]">{error}</div>}

      {viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((item) => (
            <div key={item.vehicle_id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-base text-[#142B4A]">
                    {item.vehicle_code} · {item.plate_number || '-'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {item.driver_name}
                    {item.assistant_name !== '-' ? ` · Pendamping: ${item.assistant_name}` : ''}
                  </p>
                </div>
                <StatusText status={item.tripStatus} />
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs tabular-nums">
                <div>
                  <p className="text-slate-500">Jadwal / Hadir</p>
                  <p className="font-semibold text-[#142B4A]">
                    {item.scheduledCount} / {item.usingServiceCount}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Belum Diisi</p>
                  <p className={`font-semibold ${item.unfilledCount > 0 ? 'text-[#D97706]' : 'text-[#16A34A]'}`}>
                    {item.unfilledCount}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Naik / Turun</p>
                  <p className="font-semibold text-[#142B4A]">
                    {item.boardedCount} / {item.alightedCount}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px]">
                <span className="text-slate-500">
                  Checklist: <strong className="text-[#142B4A]">{item.checklistStatus}</strong>
                </span>
                <span className="text-slate-500">
                  Update: {item.lastUpdate ? formatDateTimeID(item.lastUpdate) : '-'}
                </span>
              </div>
              {item.activeIncidents > 0 && (
                <p className="text-xs text-[#DC2626] font-medium">
                  Kendala aktif ({item.activeIncidents}): {item.incidentNotes}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <DataTable
          title="Tabel Monitoring Armada Harian"
          data={items}
          columns={columns}
          rowKey={(r) => r.vehicle_id}
          loading={loading}
          onRefresh={load}
          canExport
          exportModule="monitoring"
          exportFilename={`STAR_Monitoring_${date}`}
        />
      )}
    </div>
  );
};
