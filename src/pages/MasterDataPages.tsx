import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, MapPin, MessageCircle, Phone, Plus, Edit2 } from 'lucide-react';
import { DataTable, DataColumn } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusText } from '../components/ui/StatusText';
import { useToast } from '../components/ui/Toast';
import { apiFetch } from '../lib/api';
import { buildMapsLink, buildWhatsAppLink, formatDateID, formatIDR, todayJakartaISO } from '../lib/format';
import { BootstrapResponse, PermissionMap, UserProfile } from '../types';

interface MasterProps {
  subRoute: string;
  user: UserProfile;
  permissions: PermissionMap;
  bootstrap: BootstrapResponse;
  onRefreshBootstrap: () => void;
}

export const MasterDataPages: React.FC<MasterProps> = ({
  subRoute,
  user,
  permissions,
  bootstrap,
  onRefreshBootstrap,
}) => {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<Record<string, string>[]>([]);
  const [extraData, setExtraData] = useState<{
    guardians: Record<string, string>[];
    assignments: Record<string, string>[];
  }>({ guardians: [], assignments: [] });

  const [unitFilter, setUnitFilter] = useState('Semua');
  const [statusFilter, setStatusFilter] = useState('Semua');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Record<string, string> | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [detailStudent, setDetailStudent] = useState<Record<string, string> | null>(null);

  const endpointMap: Record<string, { api: string; module: string; title: string; idKey: string }> = {
    students: { api: '/api/students', module: 'students', title: 'Master Data Siswa', idKey: 'student_id' },
    guardians: { api: '/api/guardians', module: 'guardians', title: 'Master Data Orang Tua / Wali', idKey: 'guardian_id' },
    drivers: { api: '/api/drivers', module: 'drivers', title: 'Master Data Pengemudi', idKey: 'driver_id' },
    assistants: { api: '/api/assistants', module: 'assistants', title: 'Master Data Petugas Pendamping', idKey: 'assistant_id' },
    vehicles: { api: '/api/vehicles', module: 'vehicles', title: 'Master Data Kendaraan', idKey: 'vehicle_id' },
    areas: { api: '/api/areas', module: 'areas', title: 'Master Wilayah Antar Jemput', idKey: 'area_id' },
    routes: { api: '/api/routes', module: 'routes', title: 'Master Rute Perjalanan', idKey: 'route_id' },
    'service-types': { api: '/api/service-types', module: 'service_types', title: 'Master Jenis Layanan', idKey: 'service_id' },
    tariffs: { api: '/api/tariffs', module: 'tariffs', title: 'Master Tarif Layanan', idKey: 'tariff_id' },
    calendar: { api: '/api/calendar', module: 'calendar', title: 'Kalender Operasional Sekolah', idKey: 'calendar_id' },
  };

  const cfg = endpointMap[subRoute] || endpointMap.students;
  const canCreate = user.role === 'super_admin' || Boolean(permissions[cfg.module]?.create);
  const canUpdate = user.role === 'super_admin' || Boolean(permissions[cfg.module]?.update);
  const canExport = user.role === 'super_admin' || Boolean(permissions[cfg.module]?.export);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<Record<string, unknown>>(cfg.api);
      if (subRoute === 'students') {
        setItems((res.students as Record<string, string>[]) || []);
        setExtraData({
          guardians: (res.guardians as Record<string, string>[]) || [],
          assignments: (res.assignments as Record<string, string>[]) || [],
        });
      } else {
        setItems((res.items as Record<string, string>[]) || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }, [cfg.api, subRoute]);

  useEffect(() => {
    setUnitFilter('Semua');
    setStatusFilter('Semua');
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    const defaults: Record<string, string> = { status: 'Aktif' };
    if (subRoute === 'students') {
      defaults.school_unit = 'SD';
      defaults.academic_year = bootstrap.settings.active_academic_year || '2026/2027';
      defaults.start_date = todayJakartaISO();
    }
    if (subRoute === 'vehicles') {
      defaults.ownership_type = 'Mitra';
      defaults.capacity = '7';
    }
    if (subRoute === 'drivers') {
      defaults.employment_type = 'Mitra';
      defaults.license_type = 'SIM A';
    }
    if (subRoute === 'calendar') {
      defaults.school_unit = 'Semua';
      defaults.day_type = 'Hari Sekolah';
      defaults.operational_status = 'Operasional';
      defaults.date = todayJakartaISO();
    }
    setForm(defaults);
    setModalOpen(true);
  };

  const openEdit = (row: Record<string, string>) => {
    setEditing(row);
    setForm({ ...row });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`${cfg.api}/${editing[cfg.idKey]}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        showToast('Data berhasil diperbarui.', 'success');
      } else {
        await apiFetch(cfg.api, {
          method: 'POST',
          body: JSON.stringify(form),
        });
        showToast('Data baru berhasil disimpan.', 'success');
      }
      setModalOpen(false);
      await load();
      onRefreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan data.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const areaMap = useMemo(
    () => new Map(bootstrap.lookups.areas.map((a) => [a.area_id, a.area_name])),
    [bootstrap.lookups.areas]
  );
  const vehicleMap = useMemo(
    () => new Map(bootstrap.lookups.vehicles.map((v) => [v.vehicle_id, v.vehicle_code])),
    [bootstrap.lookups.vehicles]
  );
  const driverMap = useMemo(
    () => new Map(bootstrap.lookups.drivers.map((d) => [d.driver_id, d.full_name])),
    [bootstrap.lookups.drivers]
  );
  const serviceMap = useMemo(
    () => new Map(bootstrap.lookups.serviceTypes.map((s) => [s.service_id, s])),
    [bootstrap.lookups.serviceTypes]
  );

  const filteredItems = useMemo(() => {
    return items.filter((r) => {
      if (unitFilter !== 'Semua' && r.school_unit && r.school_unit !== unitFilter) return false;
      if (statusFilter !== 'Semua' && r.status && r.status !== statusFilter) return false;
      return true;
    });
  }, [items, unitFilter, statusFilter]);

  const today = todayJakartaISO();
  const alertDays = Number(bootstrap.settings.driver_license_alert_days || 30);
  const isExpiringSoon = (isoDate: string) => {
    if (!isoDate) return false;
    const diff = Math.ceil(
      (new Date(`${isoDate}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86_400_000
    );
    return diff <= alertDays;
  };

  const columns: DataColumn<Record<string, string>>[] = useMemo(() => {
    const editCol: DataColumn<Record<string, string>> | null = canUpdate
      ? {
          key: '_actions',
          header: 'Aksi',
          align: 'right',
          render: (r) => (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openEdit(r);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#1755CE] hover:bg-blue-50 rounded-lg"
            >
              <Edit2 className="w-3 h-3" />
              <span>Edit</span>
            </button>
          ),
        }
      : null;

    let cols: DataColumn<Record<string, string>>[] = [];
    if (subRoute === 'students') {
      cols = [
        {
          key: 'school_student_id',
          header: 'NIS / ID Siswa',
          sortable: true,
          sortValue: (r) => r.school_student_id,
          exportValue: (r) => r.school_student_id,
          render: (r) => (
            <div>
              <span className="font-mono text-xs">{r.school_student_id}</span>
              {r.needs_id_verification === 'true' && (
                <p className="text-[10px] text-[#D97706] font-medium">Perlu verifikasi ID</p>
              )}
            </div>
          ),
        },
        {
          key: 'full_name',
          header: 'Nama Siswa',
          sortable: true,
          sortValue: (r) => r.full_name,
          exportValue: (r) => r.full_name,
          render: (r) => (
            <div>
              <p className="font-semibold text-[#142B4A]">{r.full_name}</p>
              <p className="text-[11px] text-slate-500">Panggilan: {r.nickname}</p>
            </div>
          ),
        },
        {
          key: 'class_name',
          header: 'Jenjang / Kelas',
          sortable: true,
          sortValue: (r) => `${r.school_unit} ${r.class_name}`,
          exportValue: (r) => `${r.school_unit} - ${r.class_name}`,
          render: (r) => `${r.school_unit} · ${r.class_name || r.grade}`,
        },
        {
          key: 'area',
          header: 'Wilayah',
          exportValue: (r) => areaMap.get(r.area_id) || '-',
          render: (r) => areaMap.get(r.area_id) || '-',
        },
        {
          key: 'start_date',
          header: 'Tgl Mulai',
          exportValue: (r) => formatDateID(r.start_date),
          render: (r) => <span className="tabular-nums">{formatDateID(r.start_date)}</span>,
        },
        {
          key: 'status',
          header: 'Status',
          exportValue: (r) => r.status,
          render: (r) => <StatusText status={r.status} />,
        },
      ];
    } else if (subRoute === 'guardians') {
      cols = [
        { key: 'full_name', header: 'Nama Orang Tua / Wali', sortable: true, sortValue: (r) => r.full_name, exportValue: (r) => r.full_name, render: (r) => <strong>{r.full_name}</strong> },
        { key: 'rel', header: 'Hubungan', exportValue: (r) => r.relationship, render: (r) => r.relationship },
        { key: 'phone', header: 'Telepon', exportValue: (r) => r.phone, render: (r) => <span className="font-mono">{r.phone}</span> },
        {
          key: 'links',
          header: 'Hubungi',
          render: (r) => (
            <div className="flex items-center gap-2">
              {r.phone && (
                <a href={`tel:${r.phone}`} className="text-[#1755CE] hover:underline text-xs inline-flex items-center gap-1">
                  <Phone className="w-3 h-3" /> Telp
                </a>
              )}
              {(r.whatsapp || r.phone) && (
                <a href={buildWhatsAppLink(r.whatsapp || r.phone)} target="_blank" rel="noreferrer" className="text-[#16A34A] hover:underline text-xs inline-flex items-center gap-1">
                  <MessageCircle className="w-3 h-3" /> WA
                </a>
              )}
            </div>
          ),
        },
        { key: 'primary', header: 'Kontak Utama', exportValue: (r) => (r.is_primary === 'true' ? 'Ya' : 'Tidak'), render: (r) => (r.is_primary === 'true' ? 'Utama' : 'Alternatif') },
        { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
      ];
    } else if (subRoute === 'drivers') {
      cols = [
        { key: 'name', header: 'Nama Pengemudi', sortable: true, sortValue: (r) => r.full_name, exportValue: (r) => r.full_name, render: (r) => <div><strong>{r.full_name}</strong><p className="text-[11px] text-slate-500">{r.nickname}</p></div> },
        { key: 'phone', header: 'Telepon', exportValue: (r) => r.phone, render: (r) => <span className="font-mono">{r.phone}</span> },
        { key: 'emp', header: 'Kemitraan', exportValue: (r) => r.employment_type, render: (r) => r.employment_type },
        { key: 'veh', header: 'Kendaraan Utama', exportValue: (r) => vehicleMap.get(r.primary_vehicle_id) || '-', render: (r) => vehicleMap.get(r.primary_vehicle_id) || '-' },
        {
          key: 'sim',
          header: 'Masa Berlaku SIM',
          exportValue: (r) => `${r.license_type} (${formatDateID(r.license_expiry)})`,
          render: (r) => (
            <div>
              <span>{r.license_type} · {formatDateID(r.license_expiry)}</span>
              {isExpiringSoon(r.license_expiry) && (
                <p className="text-[10px] text-[#DC2626] font-semibold">Mendekati kedaluwarsa!</p>
              )}
            </div>
          ),
        },
        { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
      ];
    } else if (subRoute === 'assistants') {
      cols = [
        { key: 'name', header: 'Nama Pendamping', sortable: true, sortValue: (r) => r.full_name, exportValue: (r) => r.full_name, render: (r) => <strong>{r.full_name}</strong> },
        { key: 'phone', header: 'Telepon', exportValue: (r) => r.phone, render: (r) => <span className="font-mono">{r.phone}</span> },
        { key: 'veh', header: 'Kendaraan', exportValue: (r) => vehicleMap.get(r.vehicle_id) || '-', render: (r) => vehicleMap.get(r.vehicle_id) || '-' },
        { key: 'drv', header: 'Pengemudi Terkait', exportValue: (r) => driverMap.get(r.driver_id) || '-', render: (r) => driverMap.get(r.driver_id) || '-' },
        { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
      ];
    } else if (subRoute === 'vehicles') {
      cols = [
        { key: 'code', header: 'Kode Mobil', sortable: true, sortValue: (r) => r.vehicle_code, exportValue: (r) => r.vehicle_code, render: (r) => <strong className="font-mono">{r.vehicle_code}</strong> },
        { key: 'plate', header: 'No. Polisi', exportValue: (r) => r.plate_number, render: (r) => <span className="font-mono">{r.plate_number || '-'}</span> },
        { key: 'model', header: 'Merek / Model', exportValue: (r) => `${r.brand} ${r.model}`, render: (r) => `${r.brand} ${r.model} (${r.year || '-'})` },
        { key: 'cap', header: 'Kapasitas', align: 'right', exportValue: (r) => r.capacity, render: (r) => `${r.capacity} kursi` },
        { key: 'own', header: 'Kepemilikan', exportValue: (r) => r.ownership_type, render: (r) => `${r.ownership_type} (${r.owner_name || '-'})` },
        {
          key: 'stnk',
          header: 'STNK / KIR',
          exportValue: (r) => formatDateID(r.registration_expiry),
          render: (r) => (
            <div>
              <span>STNK: {formatDateID(r.registration_expiry)}</span>
              {isExpiringSoon(r.registration_expiry) && (
                <p className="text-[10px] text-[#DC2626] font-semibold">Segera perpanjang STNK</p>
              )}
            </div>
          ),
        },
        { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
      ];
    } else if (subRoute === 'areas') {
      cols = [
        { key: 'name', header: 'Nama Wilayah', sortable: true, sortValue: (r) => r.area_name, exportValue: (r) => r.area_name, render: (r) => <strong>{r.area_name}</strong> },
        { key: 'desc', header: 'Deskripsi Cakupan', exportValue: (r) => r.description, render: (r) => r.description },
        { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
      ];
    } else if (subRoute === 'routes') {
      cols = [
        { key: 'code', header: 'Kode Rute', exportValue: (r) => r.route_code, render: (r) => <span className="font-mono font-semibold">{r.route_code}</span> },
        { key: 'name', header: 'Nama Rute', sortable: true, sortValue: (r) => r.route_name, exportValue: (r) => r.route_name, render: (r) => r.route_name },
        { key: 'dir', header: 'Arah', exportValue: (r) => r.direction, render: (r) => r.direction === 'B' ? 'Berangkat (B)' : r.direction === 'P' ? 'Pulang (P)' : 'BP' },
        { key: 'veh', header: 'Kendaraan', exportValue: (r) => vehicleMap.get(r.vehicle_id) || '-', render: (r) => vehicleMap.get(r.vehicle_id) || '-' },
        { key: 'time', header: 'Estimasi Jam', exportValue: (r) => `${r.start_time}-${r.end_time}`, render: (r) => <span className="tabular-nums">{r.start_time} – {r.end_time}</span> },
        { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
      ];
    } else if (subRoute === 'service-types') {
      cols = [
        { key: 'code', header: 'Kode', exportValue: (r) => r.service_code, render: (r) => <strong className="font-mono">{r.service_code}</strong> },
        { key: 'name', header: 'Nama Layanan', exportValue: (r) => r.service_name, render: (r) => r.service_name },
        { key: 'dir', header: 'Arah', exportValue: (r) => r.direction, render: (r) => r.direction },
        { key: 'desc', header: 'Keterangan', exportValue: (r) => r.description, render: (r) => r.description },
        {
          key: 'conf',
          header: 'Konfirmasi Admin',
          exportValue: (r) => (r.requires_confirmation === 'true' ? 'Wajib Konfirmasi' : 'Terkonfirmasi'),
          render: (r) =>
            r.requires_confirmation === 'true' ? (
              <span className="text-[#D97706] font-medium">Menunggu Definisi GA/Finance</span>
            ) : (
              <span className="text-[#16A34A]">Siap Digunakan</span>
            ),
        },
        { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
      ];
    } else if (subRoute === 'tariffs') {
      cols = [
        { key: 'name', header: 'Nama Tarif', sortable: true, sortValue: (r) => r.tariff_name, exportValue: (r) => r.tariff_name, render: (r) => <strong>{r.tariff_name}</strong> },
        { key: 'srv', header: 'Layanan', exportValue: (r) => serviceMap.get(r.service_id)?.service_code || '-', render: (r) => serviceMap.get(r.service_id)?.service_code || '-' },
        { key: 'area', header: 'Wilayah', exportValue: (r) => areaMap.get(r.area_id) || 'Semua', render: (r) => areaMap.get(r.area_id) || 'Semua' },
        { key: 'amt', header: 'Tarif Dasar', align: 'right', sortable: true, sortValue: (r) => Number(r.base_amount), exportValue: (r) => Number(r.base_amount), render: (r) => <strong className="tabular-nums">{formatIDR(r.base_amount)}</strong> },
        { key: 'mtd', header: 'Metode', exportValue: (r) => r.calculation_method, render: (r) => r.calculation_method },
        { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
      ];
    } else if (subRoute === 'calendar') {
      cols = [
        { key: 'date', header: 'Tanggal', sortable: true, sortValue: (r) => r.date, exportValue: (r) => formatDateID(r.date), render: (r) => <span className="font-mono">{formatDateID(r.date)}</span> },
        { key: 'unit', header: 'Jenjang', exportValue: (r) => r.school_unit, render: (r) => r.school_unit },
        { key: 'type', header: 'Jenis Hari', exportValue: (r) => r.day_type, render: (r) => r.day_type },
        { key: 'op', header: 'Status Operasional', exportValue: (r) => r.operational_status, render: (r) => <StatusText status={r.operational_status} /> },
        { key: 'desc', header: 'Keterangan', exportValue: (r) => r.description, render: (r) => r.description },
      ];
    }

    if (editCol) cols.push(editCol);
    return cols;
  }, [subRoute, canUpdate, areaMap, vehicleMap, driverMap, serviceMap]);

  return (
    <div className="space-y-5">
      {subRoute === 'service-types' && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-950">
          <strong>Catatan Konfigurasi Layanan Khusus (B+ / P+):</strong> Sesuai kebijakan operasional, arti dan aturan tagihan untuk kode <code>B+</code> dan <code>P+</code> tidak di-hardcode dan harus ditetapkan secara resmi oleh Admin General Affairs &amp; Finance.
        </div>
      )}

      <DataTable
        title={cfg.title}
        subtitle={`Pengelolaan terpusat berbasis Google Sheets · ${filteredItems.length} rekaman`}
        data={filteredItems}
        columns={columns}
        rowKey={(r) => r[cfg.idKey]}
        loading={loading}
        error={error}
        onRefresh={load}
        canExport={canExport}
        exportModule={cfg.module}
        exportFilename={`STAR_${subRoute}`}
        printedBy={user.full_name}
        onRowClick={subRoute === 'students' ? (row) => setDetailStudent(row) : undefined}
        filterSlot={
          <>
            {(subRoute === 'students' || subRoute === 'calendar') && (
              <select
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="Semua">Semua Jenjang</option>
                <option value="TK">TK</option>
                <option value="SD">SD</option>
                <option value="SMP">SMP</option>
              </select>
            )}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="Semua">Semua Status</option>
              <option value="Aktif">Aktif</option>
              <option value="Nonaktif">Nonaktif</option>
              <option value="Off">Off</option>
              <option value="Maintenance">Maintenance</option>
              <option value="Libur">Libur</option>
              <option value="Operasional">Operasional</option>
            </select>
          </>
        }
        primaryAction={
          canCreate ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#1755CE] text-white rounded-lg hover:bg-blue-700 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Baru</span>
            </button>
          ) : null
        }
      />

      {/* Student 360 Detail Drawer Modal */}
      <Modal
        open={Boolean(detailStudent)}
        onClose={() => setDetailStudent(null)}
        title={detailStudent?.full_name || ''}
        subtitle={`UUID: ${detailStudent?.student_id} · NIS: ${detailStudent?.school_student_id}`}
        size="lg"
      >
        {detailStudent && (
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-slate-100">
              <div>
                <p className="text-slate-500">Jenjang / Kelas</p>
                <p className="font-semibold text-[#142B4A] mt-0.5">
                  {detailStudent.school_unit} · {detailStudent.class_name} ({detailStudent.academic_year})
                </p>
              </div>
              <div>
                <p className="text-slate-500">Status Layanan</p>
                <div className="mt-0.5">
                  <StatusText status={detailStudent.status} />
                </div>
              </div>
              <div className="sm:col-span-2">
                <p className="text-slate-500">Alamat Penjemputan</p>
                <div className="flex items-center justify-between gap-2 mt-0.5">
                  <p className="font-medium text-[#142B4A]">{detailStudent.pickup_address || '-'}</p>
                  {detailStudent.pickup_address && (
                    <a
                      href={buildMapsLink(detailStudent.pickup_address)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#1755CE] hover:underline shrink-0"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Google Maps</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>

            <div>
              <h4 className="font-semibold text-[#142B4A] mb-2">Kontak Orang Tua / Wali</h4>
              <div className="space-y-2">
                {extraData.guardians
                  .filter((g) => g.student_id === detailStudent.student_id)
                  .map((g) => (
                    <div key={g.guardian_id} className="p-3 bg-[#F5F7FA] rounded-lg flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-[#142B4A]">{g.full_name} ({g.relationship})</p>
                        <p className="text-slate-500 font-mono">{g.phone}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <a href={`tel:${g.phone}`} className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-[#1755CE] font-medium">
                          Telepon
                        </a>
                        <a
                          href={buildWhatsAppLink(g.whatsapp || g.phone)}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 bg-[#16A34A] text-white rounded-lg font-medium"
                        >
                          WhatsApp
                        </a>
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            <div>
              <h4 className="font-semibold text-[#142B4A] mb-2">Penempatan Kendaraan (Keberangkatan &amp; Kepulangan)</h4>
              <div className="space-y-2">
                {extraData.assignments
                  .filter((a) => a.student_id === detailStudent.student_id)
                  .map((a) => (
                    <div key={a.assignment_id} className="p-3 border border-slate-200 rounded-lg flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-[#142B4A]">
                          Arah {a.direction === 'B' ? 'Berangkat (B)' : 'Pulang (P)'} · Mobil {vehicleMap.get(a.vehicle_id) || '-'}
                        </p>
                        <p className="text-slate-500">
                          Pengemudi: {driverMap.get(a.driver_id) || '-'} · Efektif: {formatDateID(a.effective_from)}
                        </p>
                      </div>
                      <StatusText status={a.status} />
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Generic Add/Edit Modal tailored per Master Data Type */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${cfg.title}` : `Tambah ${cfg.title}`}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-3 text-xs">
          {subRoute === 'students' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InputField label="NIS / ID Siswa (kosongkan/New jika baru)" value={form.school_student_id || ''} onChange={(v) => setForm({ ...form, school_student_id: v })} />
              <InputField label="Nama Lengkap Siswa" required value={form.full_name || ''} onChange={(v) => setForm({ ...form, full_name: v })} />
              <InputField label="Nama Panggilan" value={form.nickname || ''} onChange={(v) => setForm({ ...form, nickname: v })} />
              <SelectField label="Jenjang" value={form.school_unit || 'SD'} options={['TK', 'SD', 'SMP']} onChange={(v) => setForm({ ...form, school_unit: v })} />
              <InputField label="Kelas" value={form.class_name || ''} onChange={(v) => setForm({ ...form, class_name: v })} />
              <InputField label="Tahun Ajaran" value={form.academic_year || '2026/2027'} onChange={(v) => setForm({ ...form, academic_year: v })} />
              <div className="sm:col-span-2">
                <InputField label="Alamat Penjemputan" value={form.pickup_address || ''} onChange={(v) => setForm({ ...form, pickup_address: v })} />
              </div>
              <SelectField
                label="Wilayah"
                value={form.area_id || ''}
                options={[{ value: '', label: '-- Pilih Wilayah --' }, ...bootstrap.lookups.areas.map((a) => ({ value: a.area_id, label: a.area_name }))]}
                onChange={(v) => setForm({ ...form, area_id: v })}
              />
              <SelectField
                label="Status"
                value={form.status || 'Aktif'}
                options={['Aktif', 'Nonaktif', 'Berhenti sementara', 'Lulus', 'Mengundurkan diri']}
                onChange={(v) => setForm({ ...form, status: v })}
              />
            </div>
          )}

          {subRoute === 'guardians' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InputField label="Student UUID" required value={form.student_id || ''} onChange={(v) => setForm({ ...form, student_id: v })} />
              <InputField label="Nama Orang Tua / Wali" required value={form.full_name || ''} onChange={(v) => setForm({ ...form, full_name: v })} />
              <InputField label="Hubungan" value={form.relationship || 'Ibu'} onChange={(v) => setForm({ ...form, relationship: v })} />
              <InputField label="Nomor Telepon" required value={form.phone || ''} onChange={(v) => setForm({ ...form, phone: v })} />
              <InputField label="Nomor WhatsApp (628...)" value={form.whatsapp || ''} onChange={(v) => setForm({ ...form, whatsapp: v })} />
              <SelectField label="Status" value={form.status || 'Aktif'} options={['Aktif', 'Nonaktif']} onChange={(v) => setForm({ ...form, status: v })} />
            </div>
          )}

          {subRoute === 'drivers' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InputField label="Nama Lengkap" required value={form.full_name || ''} onChange={(v) => setForm({ ...form, full_name: v })} />
              <InputField label="Nama Panggilan" value={form.nickname || ''} onChange={(v) => setForm({ ...form, nickname: v })} />
              <InputField label="Nomor Telepon" required value={form.phone || ''} onChange={(v) => setForm({ ...form, phone: v })} />
              <SelectField label="Jenis Kemitraan" value={form.employment_type || 'Mitra'} options={['Internal', 'Mitra', 'Kontrak']} onChange={(v) => setForm({ ...form, employment_type: v })} />
              <InputField label="Nomor SIM" value={form.license_number || ''} onChange={(v) => setForm({ ...form, license_number: v })} />
              <InputField label="Masa Berlaku SIM (YYYY-MM-DD)" type="date" value={form.license_expiry || ''} onChange={(v) => setForm({ ...form, license_expiry: v })} />
              <SelectField label="Status" value={form.status || 'Aktif'} options={['Aktif', 'Nonaktif', 'Cuti', 'Pengganti', 'Berhenti']} onChange={(v) => setForm({ ...form, status: v })} />
            </div>
          )}

          {subRoute === 'assistants' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InputField label="Nama Lengkap" required value={form.full_name || ''} onChange={(v) => setForm({ ...form, full_name: v })} />
              <InputField label="Nomor Telepon" required value={form.phone || ''} onChange={(v) => setForm({ ...form, phone: v })} />
              <SelectField label="Status" value={form.status || 'Aktif'} options={['Aktif', 'Nonaktif', 'Pengganti']} onChange={(v) => setForm({ ...form, status: v })} />
            </div>
          )}

          {subRoute === 'vehicles' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InputField label="Kode Kendaraan (contoh: L1)" required value={form.vehicle_code || ''} onChange={(v) => setForm({ ...form, vehicle_code: v })} />
              <InputField label="Nomor Polisi" value={form.plate_number || ''} onChange={(v) => setForm({ ...form, plate_number: v })} />
              <InputField label="Merek" value={form.brand || ''} onChange={(v) => setForm({ ...form, brand: v })} />
              <InputField label="Model" value={form.model || ''} onChange={(v) => setForm({ ...form, model: v })} />
              <InputField label="Kapasitas Penumpang" type="number" required value={form.capacity || '7'} onChange={(v) => setForm({ ...form, capacity: v })} />
              <SelectField label="Kepemilikan" value={form.ownership_type || 'Mitra'} options={['Milik Sekolah', 'Mitra', 'Sewa']} onChange={(v) => setForm({ ...form, ownership_type: v })} />
              <InputField label="Pemilik / Mitra" value={form.owner_name || ''} onChange={(v) => setForm({ ...form, owner_name: v })} />
              <InputField label="Masa Berlaku STNK" type="date" value={form.registration_expiry || ''} onChange={(v) => setForm({ ...form, registration_expiry: v })} />
              <SelectField label="Status Kendaraan" value={form.status || 'Aktif'} options={['Aktif', 'Off', 'Maintenance', 'Pengganti', 'Nonaktif']} onChange={(v) => setForm({ ...form, status: v })} />
            </div>
          )}

          {subRoute === 'areas' && (
            <div className="grid grid-cols-1 gap-3">
              <InputField label="Nama Wilayah" required value={form.area_name || ''} onChange={(v) => setForm({ ...form, area_name: v })} />
              <InputField label="Deskripsi" value={form.description || ''} onChange={(v) => setForm({ ...form, description: v })} />
              <SelectField label="Status" value={form.status || 'Aktif'} options={['Aktif', 'Nonaktif']} onChange={(v) => setForm({ ...form, status: v })} />
            </div>
          )}

          {subRoute === 'routes' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InputField label="Kode Rute" required value={form.route_code || ''} onChange={(v) => setForm({ ...form, route_code: v })} />
              <InputField label="Nama Rute" required value={form.route_name || ''} onChange={(v) => setForm({ ...form, route_name: v })} />
              <SelectField label="Arah Perjalanan" value={form.direction || 'B'} options={['B', 'P', 'BP']} onChange={(v) => setForm({ ...form, direction: v })} />
              <SelectField
                label="Kendaraan"
                value={form.vehicle_id || ''}
                options={[{ value: '', label: '-- Pilih Kendaraan --' }, ...bootstrap.lookups.vehicles.map((v) => ({ value: v.vehicle_id, label: v.vehicle_code }))]}
                onChange={(v) => setForm({ ...form, vehicle_id: v })}
              />
              <InputField label="Jam Mulai" value={form.start_time || '06:00'} onChange={(v) => setForm({ ...form, start_time: v })} />
              <InputField label="Jam Selesai" value={form.end_time || '07:15'} onChange={(v) => setForm({ ...form, end_time: v })} />
              <SelectField label="Status" value={form.status || 'Aktif'} options={['Aktif', 'Nonaktif']} onChange={(v) => setForm({ ...form, status: v })} />
            </div>
          )}

          {subRoute === 'service-types' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InputField label="Kode Layanan" required value={form.service_code || ''} onChange={(v) => setForm({ ...form, service_code: v })} />
              <InputField label="Nama Layanan" required value={form.service_name || ''} onChange={(v) => setForm({ ...form, service_name: v })} />
              <SelectField label="Arah" value={form.direction || 'BP'} options={['BP', 'B', 'P', 'Khusus']} onChange={(v) => setForm({ ...form, direction: v })} />
              <InputField label="Metode Penagihan" value={form.billing_method || ''} onChange={(v) => setForm({ ...form, billing_method: v })} />
              <div className="sm:col-span-2">
                <InputField label="Deskripsi" value={form.description || ''} onChange={(v) => setForm({ ...form, description: v })} />
              </div>
              <SelectField label="Perlu Konfirmasi Aturan?" value={form.requires_confirmation || 'false'} options={[{ value: 'false', label: 'Terkonfirmasi' }, { value: 'true', label: 'Wajib Konfirmasi' }]} onChange={(v) => setForm({ ...form, requires_confirmation: v })} />
              <SelectField label="Status" value={form.status || 'Aktif'} options={['Aktif', 'Nonaktif']} onChange={(v) => setForm({ ...form, status: v })} />
            </div>
          )}

          {subRoute === 'tariffs' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InputField label="Nama Tarif" required value={form.tariff_name || ''} onChange={(v) => setForm({ ...form, tariff_name: v })} />
              <SelectField
                label="Jenis Layanan"
                value={form.service_id || ''}
                options={[{ value: '', label: '-- Pilih Layanan --' }, ...bootstrap.lookups.serviceTypes.map((s) => ({ value: s.service_id, label: s.service_code }))]}
                onChange={(v) => setForm({ ...form, service_id: v })}
              />
              <InputField label="Tarif Dasar (IDR)" type="number" required value={form.base_amount || ''} onChange={(v) => setForm({ ...form, base_amount: v })} />
              <SelectField
                label="Metode Perhitungan"
                value={form.calculation_method || 'Tarif tetap bulanan'}
                options={['Tarif tetap bulanan', 'Tarif berdasarkan perjalanan', 'Tarif berdasarkan hari', 'Tarif bertingkat', 'Prorata', 'Tarif khusus']}
                onChange={(v) => setForm({ ...form, calculation_method: v })}
              />
              <InputField label="Berlaku Dari" type="date" value={form.effective_from || ''} onChange={(v) => setForm({ ...form, effective_from: v })} />
              <SelectField label="Status" value={form.status || 'Aktif'} options={['Aktif', 'Nonaktif']} onChange={(v) => setForm({ ...form, status: v })} />
            </div>
          )}

          {subRoute === 'calendar' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InputField label="Tanggal" type="date" required value={form.date || ''} onChange={(v) => setForm({ ...form, date: v })} />
              <SelectField label="Jenjang" value={form.school_unit || 'Semua'} options={['Semua', 'TK', 'SD', 'SMP']} onChange={(v) => setForm({ ...form, school_unit: v })} />
              <SelectField label="Jenis Hari" value={form.day_type || 'Hari Sekolah'} options={['Hari Sekolah', 'Libur Nasional', 'Libur Semester', 'Kegiatan Khusus', 'Hari Tanpa Layanan']} onChange={(v) => setForm({ ...form, day_type: v })} />
              <SelectField label="Status Operasional" value={form.operational_status || 'Operasional'} options={['Operasional', 'Libur', 'Jadwal Khusus']} onChange={(v) => setForm({ ...form, operational_status: v })} />
              <div className="sm:col-span-2">
                <InputField label="Keterangan" value={form.description || ''} onChange={(v) => setForm({ ...form, description: v })} />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-slate-200 rounded-lg text-slate-700">
              Batal
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-[#1755CE] text-white font-semibold rounded-lg disabled:opacity-60">
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const InputField: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
}> = ({ label, value, onChange, type = 'text', required, disabled, placeholder }) => (
  <div>
    <label className="block text-xs font-medium text-slate-700 mb-1">{label}</label>
    <input
      type={type}
      required={required}
      disabled={disabled}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-[#1755CE]"
    />
  </div>
);

export const SelectField: React.FC<{
  label: string;
  value: string;
  options: Array<string | { value: string; label: string }>;
  onChange: (v: string) => void;
}> = ({ label, value, options, onChange }) => (
  <div>
    <label className="block text-xs font-medium text-slate-700 mb-1">{label}</label>
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#1755CE]"
    >
      {options.map((o) =>
        typeof o === 'string' ? (
          <option key={o} value={o}>{o}</option>
        ) : (
          <option key={o.value} value={o.value}>{o.label}</option>
        )
      )}
    </select>
  </div>
);
