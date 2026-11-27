import React, { useCallback, useEffect, useState } from 'react';
import { Phone, Plus, ShieldAlert } from 'lucide-react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusText } from '../components/ui/StatusText';
import { useToast } from '../components/ui/Toast';
import { apiFetch } from '../lib/api';
import { buildWhatsAppLink, formatDateID, formatDateTimeID, formatIDR, todayJakartaISO } from '../lib/format';
import { BootstrapResponse, UserProfile } from '../types';
import { InputField, SelectField } from './MasterDataPages';

interface CareProps {
  subRoute: string;
  user: UserProfile;
  bootstrap: BootstrapResponse;
}

export const StarCarePages: React.FC<CareProps> = ({ subRoute, user, bootstrap }) => {
  const { showToast } = useToast();
  const [data, setData] = useState<{
    templates: Record<string, string>[];
    results: Record<string, string>[];
    rideEvents: Record<string, string>[];
    handovers: Record<string, string>[];
    inspections: Record<string, string>[];
    maintenance: Record<string, string>[];
    incidents: Record<string, string>[];
    emergencyContacts: Record<string, string>[];
    trips: Record<string, string>[];
    students: Record<string, string>[];
    vehicles: Record<string, string>[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalType, setModalType] = useState<'incident' | 'inspection' | 'maintenance' | 'emergency' | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<typeof data>('/api/care/overview');
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const vehMap = new Map((data?.vehicles || bootstrap.lookups.vehicles).map((v) => [v.vehicle_id, v.vehicle_code]));
  const stuMap = new Map((data?.students || []).map((s) => [s.student_id, s.full_name]));
  const tplMap = new Map((data?.templates || []).map((t) => [t.template_id, t]));

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (modalType === 'incident') {
        await apiFetch('/api/care/incidents', { method: 'POST', body: JSON.stringify(form) });
      } else if (modalType === 'inspection') {
        await apiFetch('/api/inspections', { method: 'POST', body: JSON.stringify(form) });
      } else if (modalType === 'maintenance') {
        await apiFetch('/api/maintenance', { method: 'POST', body: JSON.stringify(form) });
      } else if (modalType === 'emergency') {
        await apiFetch('/api/emergency-contacts', { method: 'POST', body: JSON.stringify(form) });
      }
      showToast('Data STAR Care berhasil disimpan.', 'success');
      setModalType(null);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan data.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {subRoute === 'checklist' && (
        <>
          <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 text-xs text-[#142B4A]">
            <strong>Standar Keselamatan STAR Care:</strong> Checklist digital membantu pencatatan pra-perjalanan, namun tidak otomatis menyatakan kendaraan layak jalan secara fisik. Item kritis berstatus <em>Tidak baik</em> otomatis memblokir status Siap Berangkat.
          </div>
          <DataTable
            title="Hasil Checklist Keselamatan Kendaraan"
            data={data?.results || []}
            rowKey={(r) => r.result_id}
            loading={loading}
            onRefresh={load}
            canExport
            exportModule="star_care"
            exportFilename="STAR_Checklist_Keselamatan"
            printedBy={user.full_name}
            columns={[
              { key: 'trip', header: 'Trip ID', exportValue: (r) => r.trip_id, render: (r) => <span className="font-mono">{r.trip_id}</span> },
              { key: 'veh', header: 'Kendaraan', exportValue: (r) => vehMap.get(r.vehicle_id) || r.vehicle_id, render: (r) => <strong>{vehMap.get(r.vehicle_id) || r.vehicle_id}</strong> },
              { key: 'item', header: 'Item Pemeriksaan', exportValue: (r) => tplMap.get(r.template_id)?.item_name || r.template_id, render: (r) => tplMap.get(r.template_id)?.item_name || r.template_id },
              { key: 'res', header: 'Hasil', exportValue: (r) => r.result, render: (r) => <StatusText status={r.result} /> },
              { key: 'time', header: 'Waktu Catat', exportValue: (r) => formatDateTimeID(r.recorded_at), render: (r) => formatDateTimeID(r.recorded_at) },
            ]}
          />
        </>
      )}

      {subRoute === 'handovers' && (
        <div className="space-y-5">
          <DataTable
            title="Rekam Serah Terima Siswa"
            subtitle="Serah terima dicatat secara eksplisit (tidak otomatis dari absensi). Status Eskalasi memicu SOP tindak lanjut GA."
            data={data?.handovers || []}
            rowKey={(r) => r.handover_id}
            loading={loading}
            onRefresh={load}
            canExport
            exportModule="star_care"
            exportFilename="STAR_Serah_Terima_Siswa"
            printedBy={user.full_name}
            columns={[
              { key: 'stu', header: 'Siswa', exportValue: (r) => stuMap.get(r.student_id) || r.student_id, render: (r) => <strong>{stuMap.get(r.student_id) || r.student_id}</strong> },
              { key: 'type', header: 'Jenis Penerima', exportValue: (r) => r.receiver_type, render: (r) => r.receiver_type },
              { key: 'name', header: 'Nama Penerima', exportValue: (r) => r.receiver_name, render: (r) => r.receiver_name || '-' },
              { key: 'time', header: 'Waktu', exportValue: (r) => formatDateTimeID(r.handover_time), render: (r) => formatDateTimeID(r.handover_time) },
              { key: 'st', header: 'Status', exportValue: (r) => r.handover_status, render: (r) => <StatusText status={r.handover_status} /> },
            ]}
          />

          <DataTable
            title="Log Siswa Naik & Turun Kendaraan"
            data={data?.rideEvents || []}
            rowKey={(r) => r.event_id}
            loading={loading}
            onRefresh={load}
            columns={[
              { key: 'stu', header: 'Siswa', exportValue: (r) => stuMap.get(r.student_id) || r.student_id, render: (r) => <strong>{stuMap.get(r.student_id) || r.student_id}</strong> },
              { key: 'evt', header: 'Aktivitas', exportValue: (r) => r.event_type, render: (r) => <span className={r.event_type === 'Naik' ? 'text-[#1755CE] font-semibold' : 'text-[#16A34A] font-semibold'}>{r.event_type}</span> },
              { key: 'trip', header: 'Trip ID', exportValue: (r) => r.trip_id, render: (r) => <span className="font-mono">{r.trip_id}</span> },
              { key: 'time', header: 'Waktu Tercatat', exportValue: (r) => formatDateTimeID(r.event_time), render: (r) => formatDateTimeID(r.event_time) },
              { key: 'notes', header: 'Catatan', exportValue: (r) => r.notes, render: (r) => r.notes || '-' },
            ]}
          />
        </div>
      )}

      {subRoute === 'inspections' && (
        <div className="space-y-5">
          <DataTable
            title="Pemeriksaan Kelayakan Kendaraan"
            data={data?.inspections || []}
            rowKey={(r) => r.inspection_id}
            loading={loading}
            onRefresh={load}
            canExport
            exportFilename="STAR_Pemeriksaan_Kendaraan"
            primaryAction={
              <button
                type="button"
                onClick={() => {
                  setForm({ inspection_date: todayJakartaISO(), inspection_type: 'Pemeriksaan berkala', result: 'Layak', followup_status: 'Selesai' });
                  setModalType('inspection');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#1755CE] text-white rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Catat Pemeriksaan</span>
              </button>
            }
            columns={[
              { key: 'veh', header: 'Kendaraan', exportValue: (r) => vehMap.get(r.vehicle_id) || r.vehicle_id, render: (r) => <strong>{vehMap.get(r.vehicle_id) || r.vehicle_id}</strong> },
              { key: 'date', header: 'Tanggal', exportValue: (r) => formatDateID(r.inspection_date), render: (r) => formatDateID(r.inspection_date) },
              { key: 'type', header: 'Jenis', exportValue: (r) => r.inspection_type, render: (r) => r.inspection_type },
              { key: 'res', header: 'Hasil', exportValue: (r) => r.result, render: (r) => <StatusText status={r.result} /> },
              { key: 'find', header: 'Temuan', exportValue: (r) => r.findings, render: (r) => r.findings },
              { key: 'fol', header: 'Tindak Lanjut', exportValue: (r) => r.followup_status, render: (r) => <StatusText status={r.followup_status} /> },
            ]}
          />

          <DataTable
            title="Monitoring Perbaikan & Maintenance Kendaraan"
            subtitle="Untuk kendaraan mitra, pencatatan berfokus pada monitoring kelayakan dan tindak lanjut mitra."
            data={data?.maintenance || []}
            rowKey={(r) => r.maintenance_id}
            loading={loading}
            onRefresh={load}
            canExport
            exportFilename="STAR_Maintenance_Kendaraan"
            primaryAction={
              <button
                type="button"
                onClick={() => {
                  setForm({ reported_at: todayJakartaISO(), priority: 'Sedang', status: 'Dilaporkan', cost: '0' });
                  setModalType('maintenance');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Lapor Perbaikan</span>
              </button>
            }
            columns={[
              { key: 'veh', header: 'Kendaraan', exportValue: (r) => vehMap.get(r.vehicle_id) || r.vehicle_id, render: (r) => <strong>{vehMap.get(r.vehicle_id) || r.vehicle_id}</strong> },
              { key: 'issue', header: 'Jenis Kerusakan', exportValue: (r) => r.issue_type, render: (r) => r.issue_type },
              { key: 'prio', header: 'Urgensi', exportValue: (r) => r.priority, render: (r) => <StatusText status={r.priority} /> },
              { key: 'vendor', header: 'Bengkel / Pihak', exportValue: (r) => r.vendor_name, render: (r) => r.vendor_name || '-' },
              { key: 'cost', header: 'Estimasi Biaya', align: 'right', exportValue: (r) => r.cost, render: (r) => formatIDR(r.cost) },
              { key: 'st', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
            ]}
          />
        </div>
      )}

      {subRoute === 'incidents' && (
        <DataTable
          title="Laporan Insiden & Kendala Perjalanan"
          data={data?.incidents || []}
          rowKey={(r) => r.incident_id}
          loading={loading}
          onRefresh={load}
          canExport
          exportModule="incidents"
          exportFilename="STAR_Insiden_Kendala"
          printedBy={user.full_name}
          primaryAction={
            <button
              type="button"
              onClick={() => {
                setForm({ incident_date: todayJakartaISO(), category: 'Kemacetan', priority: 'Sedang', status: 'Dilaporkan' });
                setModalType('incident');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#DC2626] text-white rounded-lg"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Catat Kendala</span>
            </button>
          }
          columns={[
            { key: 'date', header: 'Tanggal', exportValue: (r) => formatDateID(r.incident_date), render: (r) => <span className="tabular-nums">{formatDateID(r.incident_date)} {r.incident_time}</span> },
            { key: 'veh', header: 'Mobil', exportValue: (r) => vehMap.get(r.vehicle_id) || '-', render: (r) => <span className="font-mono font-semibold">{vehMap.get(r.vehicle_id) || '-'}</span> },
            { key: 'cat', header: 'Kategori', exportValue: (r) => r.category, render: (r) => <strong>{r.category}</strong> },
            { key: 'prio', header: 'Urgensi', exportValue: (r) => r.priority, render: (r) => <StatusText status={r.priority} /> },
            { key: 'desc', header: 'Deskripsi', exportValue: (r) => r.description, render: (r) => <span className="line-clamp-2 max-w-xs">{r.description}</span> },
            { key: 'st', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
            {
              key: 'act',
              header: 'Tindak Lanjut',
              align: 'right',
              render: (r) =>
                r.status !== 'Selesai' ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/care/incidents/${r.incident_id}`, {
                        method: 'PUT',
                        body: JSON.stringify({ status: 'Selesai' }),
                      });
                      showToast('Insiden ditandai Selesai.', 'success');
                      load();
                    }}
                    className="text-xs font-medium text-[#16A34A] hover:underline"
                  >
                    Tandai Selesai
                  </button>
                ) : (
                  <span className="text-xs text-slate-400">Terselesaikan</span>
                ),
            },
          ]}
        />
      )}

      {subRoute === 'emergency' && (
        <DataTable
          title="Kontak Darurat & Eskalasi Operasional"
          subtitle="Aplikasi mendukung informasi kontak cepat dan tidak menggantikan komunikasi telepon langsung pada kondisi darurat."
          data={data?.emergencyContacts || []}
          rowKey={(r) => r.contact_id}
          loading={loading}
          onRefresh={load}
          primaryAction={
            <button
              type="button"
              onClick={() => {
                setForm({ status: 'Aktif' });
                setModalType('emergency');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#1755CE] text-white rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Kontak</span>
            </button>
          }
          columns={[
            { key: 'name', header: 'Nama / Unit', exportValue: (r) => r.contact_name, render: (r) => <strong>{r.contact_name}</strong> },
            { key: 'role', header: 'Peran', exportValue: (r) => r.role, render: (r) => r.role },
            { key: 'phone', header: 'Telepon', exportValue: (r) => r.phone, render: (r) => <span className="font-mono">{r.phone}</span> },
            {
              key: 'call',
              header: 'Aksi Cepat',
              render: (r) => (
                <div className="flex items-center gap-2">
                  <a href={`tel:${r.phone}`} className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626] hover:underline">
                    <Phone className="w-3.5 h-3.5" /> Panggil
                  </a>
                  {r.whatsapp && (
                    <a href={buildWhatsAppLink(r.whatsapp)} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[#16A34A] hover:underline">
                      WhatsApp
                    </a>
                  )}
                </div>
              ),
            },
            { key: 'st', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
          ]}
        />
      )}

      <Modal open={Boolean(modalType)} onClose={() => setModalType(null)} title="Formulir STAR Care" size="md">
        <form onSubmit={handleSubmitModal} className="space-y-3 text-xs">
          {modalType === 'incident' && (
            <>
              <SelectField label="Kendaraan" value={form.vehicle_id || ''} options={[{ value: '', label: '-- Pilih --' }, ...bootstrap.lookups.vehicles.map((v) => ({ value: v.vehicle_id, label: v.vehicle_code }))]} onChange={(v) => setForm({ ...form, vehicle_id: v })} />
              <SelectField label="Kategori" value={form.category || 'Kemacetan'} options={['Kendaraan rusak', 'Keterlambatan', 'Kemacetan', 'Pengemudi berhalangan', 'Perubahan lokasi penjemputan', 'Siswa tidak berada di lokasi', 'Kendala serah terima', 'Kendala komunikasi', 'Kondisi darurat', 'Insiden keselamatan', 'Lainnya']} onChange={(v) => setForm({ ...form, category: v })} />
              <SelectField label="Urgensi" value={form.priority || 'Sedang'} options={['Rendah', 'Sedang', 'Tinggi', 'Kritis']} onChange={(v) => setForm({ ...form, priority: v })} />
              <InputField label="Deskripsi Kendala" required value={form.description || ''} onChange={(v) => setForm({ ...form, description: v })} />
              <InputField label="Tindakan Awal" value={form.initial_action || ''} onChange={(v) => setForm({ ...form, initial_action: v })} />
            </>
          )}
          {modalType === 'inspection' && (
            <>
              <SelectField label="Kendaraan" value={form.vehicle_id || ''} options={[{ value: '', label: '-- Pilih --' }, ...bootstrap.lookups.vehicles.map((v) => ({ value: v.vehicle_id, label: v.vehicle_code }))]} onChange={(v) => setForm({ ...form, vehicle_id: v })} />
              <InputField label="Tanggal" type="date" value={form.inspection_date || ''} onChange={(v) => setForm({ ...form, inspection_date: v })} />
              <SelectField label="Jenis Pemeriksaan" value={form.inspection_type || 'Pemeriksaan berkala'} options={['Pemeriksaan harian', 'Pemeriksaan berkala', 'Pemeriksaan khusus', 'Pemeriksaan setelah insiden']} onChange={(v) => setForm({ ...form, inspection_type: v })} />
              <SelectField label="Hasil" value={form.result || 'Layak'} options={['Layak', 'Layak dengan catatan', 'Tidak layak']} onChange={(v) => setForm({ ...form, result: v })} />
              <InputField label="Temuan" value={form.findings || ''} onChange={(v) => setForm({ ...form, findings: v })} />
              <InputField label="Rekomendasi" value={form.recommendation || ''} onChange={(v) => setForm({ ...form, recommendation: v })} />
            </>
          )}
          {modalType === 'maintenance' && (
            <>
              <SelectField label="Kendaraan" value={form.vehicle_id || ''} options={[{ value: '', label: '-- Pilih --' }, ...bootstrap.lookups.vehicles.map((v) => ({ value: v.vehicle_id, label: v.vehicle_code }))]} onChange={(v) => setForm({ ...form, vehicle_id: v })} />
              <InputField label="Jenis Kerusakan" required value={form.issue_type || ''} onChange={(v) => setForm({ ...form, issue_type: v })} />
              <InputField label="Deskripsi" value={form.description || ''} onChange={(v) => setForm({ ...form, description: v })} />
              <InputField label="Bengkel / Mitra" value={form.vendor_name || ''} onChange={(v) => setForm({ ...form, vendor_name: v })} />
              <InputField label="Biaya (IDR)" type="number" value={form.cost || '0'} onChange={(v) => setForm({ ...form, cost: v })} />
            </>
          )}
          {modalType === 'emergency' && (
            <>
              <InputField label="Nama Kontak / Pos" required value={form.contact_name || ''} onChange={(v) => setForm({ ...form, contact_name: v })} />
              <InputField label="Peran / Jabatan" required value={form.role || ''} onChange={(v) => setForm({ ...form, role: v })} />
              <InputField label="Nomor Telepon" required value={form.phone || ''} onChange={(v) => setForm({ ...form, phone: v })} />
              <InputField label="Nomor WhatsApp" value={form.whatsapp || ''} onChange={(v) => setForm({ ...form, whatsapp: v })} />
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalType(null)} className="px-4 py-2 border border-slate-200 rounded-lg">Batal</button>
            <button type="submit" className="px-4 py-2 bg-[#1755CE] text-white font-semibold rounded-lg">Simpan</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
