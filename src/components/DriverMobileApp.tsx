import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bus,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  History,
  LogOut,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { StarLogo } from '../components/StarLogo';
import { ConfirmDialog } from '../components/ui/Modal';
import { StatusText } from '../components/ui/StatusText';
import { useToast } from '../components/ui/Toast';
import { apiFetch } from '../lib/api';
import {
  buildMapsLink,
  buildWhatsAppLink,
  formatDateTimeID,
  todayJakartaISO,
} from '../lib/format';
import { BootstrapResponse, ROLE_LABELS, UserProfile } from '../types';

interface DriverMobileAppProps {
  user: UserProfile;
  bootstrap: BootstrapResponse;
  onLogout: () => void;
}

type MobileTab = 'today' | 'B' | 'P' | 'care' | 'incident' | 'history';

export const DriverMobileApp: React.FC<DriverMobileAppProps> = ({
  user,
  bootstrap,
  onLogout,
}) => {
  const [tab, setTab] = useState<MobileTab>('today');
  const [date, setDate] = useState(todayJakartaISO());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string>('');
  const [data, setData] = useState<{
    trips: Record<string, string>[];
    vehicles: Record<string, string>[];
    routes: Record<string, string>[];
    assignments: Record<string, string>[];
    students: Record<string, string>[];
    guardians: Record<string, string>[];
    attendance: Record<string, string>[];
    checklistTemplates: Record<string, string>[];
    checklistResults: Record<string, string>[];
    rideEvents: Record<string, string>[];
    handovers: Record<string, string>[];
  } | null>(null);

  const [draftStatuses, setDraftStatuses] = useState<Record<string, string>>({});
  const [markAllModal, setMarkAllModal] = useState<'B' | 'P' | null>(null);
  const [markAllConfirmed, setMarkAllConfirmed] = useState(false);
  const [submitConfirmDir, setSubmitConfirmDir] = useState<'B' | 'P' | null>(null);
  const [finalSweepConfirmTrip, setFinalSweepConfirmTrip] = useState<string | null>(null);
  const [checklistDraft, setChecklistDraft] = useState<Record<string, string>>({});
  const [emergencyContacts, setEmergencyContacts] = useState<Record<string, string>[]>([]);

  // Incident form
  const [incCategory, setIncCategory] = useState('Kemacetan');
  const [incPriority, setIncPriority] = useState('Sedang');
  const [incDesc, setIncDesc] = useState('');
  const [incAction, setIncAction] = useState('');

  const { showToast } = useToast();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tripsRes, careRes] = await Promise.all([
        apiFetch<typeof data>(`/api/trips?date=${encodeURIComponent(date)}`),
        apiFetch<{ emergencyContacts: Record<string, string>[] }>(`/api/care/overview?date=${encodeURIComponent(date)}`),
      ]);
      setData(tripsRes);
      setEmergencyContacts(careRes.emergencyContacts || []);

      // Seed draft statuses from saved attendance
      const map: Record<string, string> = {};
      for (const a of tripsRes?.attendance || []) {
        map[`${a.student_id}::${a.direction}`] = a.attendance_status;
      }
      setDraftStatuses(map);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat jadwal.', 'error');
    } finally {
      setLoading(false);
    }
  }, [date, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const primaryVehicle = data?.vehicles[0];
  const studentMap = useMemo(
    () => new Map((data?.students || []).map((s) => [s.student_id, s])),
    [data]
  );

  const getStudentsForDir = (dir: 'B' | 'P') => {
    if (!data) return [];
    return data.assignments
      .filter((a) => a.direction === dir && a.status !== 'Nonaktif')
      .sort((a, b) => Number(a.pickup_order || 99) - Number(b.pickup_order || 99))
      .map((a) => {
        const stu = studentMap.get(a.student_id);
        const guardian = data.guardians.find((g) => g.student_id === a.student_id && g.is_primary === 'true') ||
          data.guardians.find((g) => g.student_id === a.student_id);
        const savedAtt = data.attendance.find((att) => att.student_id === a.student_id && att.direction === dir);
        return { assignment: a, student: stu, guardian, savedAtt };
      })
      .filter((x) => Boolean(x.student));
  };

  const saveAttendanceBatch = async (dir: 'B' | 'P', mode: 'draft' | 'submit') => {
    const list = getStudentsForDir(dir);
    if (list.length === 0) return;
    setSaving(true);
    const trip = data?.trips.find((t) => t.direction === dir);
    try {
      const entries = list.map((item) => ({
        trip_id: trip?.trip_id || '',
        student_id: item.student!.student_id,
        assignment_id: item.assignment.assignment_id,
        date,
        direction: dir,
        vehicle_id: item.assignment.vehicle_id,
        driver_id: item.assignment.driver_id,
        assistant_id: item.assignment.assistant_id,
        attendance_status:
          draftStatuses[`${item.student!.student_id}::${dir}`] ||
          item.savedAtt?.attendance_status ||
          'Belum diisi',
      }));

      const res = await apiFetch<{ savedAt: string }>('/api/attendance/batch', {
        method: 'POST',
        body: JSON.stringify({
          entries,
          mode,
          idempotencyKey: mode === 'submit' ? `ATT-SUB-${date}-${dir}-${user.user_id}-${Date.now()}` : undefined,
        }),
      });
      setLastSavedAt(res.savedAt);
      showToast(
        mode === 'submit' ? `Absensi ${dir === 'B' ? 'Berangkat' : 'Pulang'} berhasil disubmit.` : 'Draft absensi tersimpan.',
        'success'
      );
      setSubmitConfirmDir(null);
      await loadData();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Data belum berhasil disimpan. Periksa koneksi internet.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleMarkAllConfirm = () => {
    if (!markAllModal || !markAllConfirmed) return;
    const list = getStudentsForDir(markAllModal);
    const next = { ...draftStatuses };
    for (const item of list) {
      if (item.savedAtt?.verification_status !== 'Disubmit') {
        next[`${item.student!.student_id}::${markAllModal}`] = 'Menggunakan layanan';
      }
    }
    setDraftStatuses(next);
    setMarkAllModal(null);
    setMarkAllConfirmed(false);
    showToast('Semua siswa ditandai Menggunakan Layanan. Jangan lupa simpan atau submit.', 'info');
  };

  const handleChecklistSubmit = async (tripId: string, vehicleId: string) => {
    if (!data) return;
    setSaving(true);
    try {
      const items = data.checklistTemplates
        .filter((t) => t.status === 'Aktif')
        .map((t) => ({
          template_id: t.template_id,
          result: checklistDraft[t.template_id] || 'Baik',
        }));
      const res = await apiFetch<{ hasCriticalFailure: boolean }>('/api/care/checklist', {
        method: 'POST',
        body: JSON.stringify({ trip_id: tripId, vehicle_id: vehicleId, items }),
      });
      if (res.hasCriticalFailure) {
        showToast('Ada item kritis Tidak Baik! Status perjalanan ditahan sesuai SOP.', 'error');
      } else {
        showToast('Checklist pra-perjalanan tersimpan.', 'success');
      }
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan checklist.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRideEvent = async (tripId: string, studentId: string, eventType: 'Naik' | 'Turun') => {
    try {
      await apiFetch('/api/care/ride-event', {
        method: 'POST',
        body: JSON.stringify({ trip_id: tripId, student_id: studentId, event_type: eventType }),
      });
      showToast(`Konfirmasi siswa ${eventType} tercatat.`, 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mencatat status naik/turun.', 'error');
    }
  };

  const handleHandover = async (tripId: string, studentId: string, receiverType: string, receiverName: string) => {
    try {
      await apiFetch('/api/care/handover', {
        method: 'POST',
        body: JSON.stringify({
          trip_id: tripId,
          student_id: studentId,
          receiver_type: receiverType,
          receiver_name: receiverName,
        }),
      });
      showToast('Serah terima siswa tercatat.', 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mencatat serah terima.', 'error');
    }
  };

  const handleTripStatus = async (tripId: string, status: string, finalCheckConfirmed = false) => {
    setSaving(true);
    try {
      await apiFetch(`/api/trips/${tripId}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status, finalCheckConfirmed }),
      });
      showToast(`Status perjalanan diperbarui: ${status}`, 'success');
      setFinalSweepConfirmTrip(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui status perjalanan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incDesc.trim()) return;
    setSaving(true);
    try {
      await apiFetch('/api/care/incidents', {
        method: 'POST',
        body: JSON.stringify({
          vehicle_id: primaryVehicle?.vehicle_id || '',
          trip_id: data?.trips[0]?.trip_id || '',
          category: incCategory,
          priority: incPriority,
          description: incDesc,
          initial_action: incAction,
        }),
      });
      showToast('Laporan kendala dikirim ke Admin General Affairs.', 'success');
      setIncDesc('');
      setIncAction('');
      setTab('today');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengirim laporan kendala.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const renderAttendanceView = (dir: 'B' | 'P') => {
    const list = getStudentsForDir(dir);
    const filledCount = list.filter((i) => {
      const st = draftStatuses[`${i.student!.student_id}::${dir}`] || i.savedAtt?.attendance_status;
      return st && st !== 'Belum diisi';
    }).length;
    const progressPct = list.length > 0 ? Math.round((filledCount / list.length) * 100) : 0;
    const allLocked = list.length > 0 && list.every((i) => i.savedAtt?.verification_status === 'Disubmit');

    return (
      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-base text-[#142B4A]">
                Absensi {dir === 'B' ? 'Berangkat (Pagi)' : 'Pulang (Siang/Sore)'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {filledCount} dari {list.length} siswa terisi
                {lastSavedAt ? ` · Tersimpan ${formatDateTimeID(lastSavedAt)}` : ''}
              </p>
            </div>
            {!allLocked && list.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMarkAllConfirmed(false);
                  setMarkAllModal(dir);
                }}
                className="min-h-[44px] px-3 py-2 text-xs font-semibold text-[#1755CE] bg-blue-50 rounded-xl whitespace-nowrap"
              >
                Tandai Semua Ya
              </button>
            )}
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mt-3">
            <div
              className="h-full bg-[#1755CE] transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {list.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500">
            Tidak ada siswa terjadwal pada arah {dir === 'B' ? 'Berangkat' : 'Pulang'}.
          </div>
        ) : (
          <div className="space-y-3">
            {list.map(({ assignment, student, guardian, savedAtt }) => {
              const s = student!;
              const key = `${s.student_id}::${dir}`;
              const currentStatus = draftStatuses[key] || savedAtt?.attendance_status || 'Belum diisi';
              const isLocked = savedAtt?.verification_status === 'Disubmit';

              return (
                <div key={assignment.assignment_id} className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500">
                        Urutan #{assignment.pickup_order || '-'} · {s.school_unit} {s.class_name}
                      </p>
                      <h3 className="font-display text-lg font-bold text-[#142B4A] mt-0.5">
                        {s.nickname}
                      </h3>
                      <p className="text-xs text-slate-600">{s.full_name}</p>
                    </div>
                    <StatusText status={currentStatus} />
                  </div>

                  <div className="flex flex-wrap gap-2 mt-3">
                    {guardian?.phone && (
                      <a
                        href={`tel:${guardian.phone}`}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-medium bg-slate-100 text-[#142B4A] rounded-xl"
                      >
                        <Phone className="w-4 h-4 text-[#1755CE]" />
                        <span>Telepon Wali</span>
                      </a>
                    )}
                    {(guardian?.whatsapp || guardian?.phone) && (
                      <a
                        href={buildWhatsAppLink(
                          guardian.whatsapp || guardian.phone,
                          `Assalamu'alaikum Bapak/Ibu, info jemputan STAR untuk ${s.nickname}.`
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-medium bg-emerald-50 text-[#16A34A] rounded-xl"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                    {s.pickup_address && (
                      <a
                        href={buildMapsLink(s.pickup_address)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-medium bg-slate-100 text-[#142B4A] rounded-xl"
                      >
                        <MapPin className="w-4 h-4 text-[#DC2626]" />
                        <span>Peta Alamat</span>
                      </a>
                    )}
                  </div>

                  {/* Big Touch Buttons */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 pt-3 border-t border-slate-100">
                    {[
                      { val: 'Menggunakan layanan', label: 'Ya (Naik)' },
                      { val: 'Tidak menggunakan layanan', label: 'Tidak' },
                      { val: 'Izin', label: 'Izin' },
                      { val: 'Sakit', label: 'Sakit' },
                    ].map((opt) => {
                      const active = currentStatus === opt.val;
                      return (
                        <button
                          key={opt.val}
                          type="button"
                          disabled={isLocked}
                          onClick={() => setDraftStatuses((prev) => ({ ...prev, [key]: opt.val }))}
                          className={`min-h-[48px] px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                            active
                              ? opt.val === 'Menggunakan layanan'
                                ? 'bg-[#16A34A] text-white border-[#16A34A]'
                                : opt.val === 'Tidak menggunakan layanan'
                                  ? 'bg-[#DC2626] text-white border-[#DC2626]'
                                  : 'bg-[#F59E0B] text-white border-[#F59E0B]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          } disabled:opacity-60`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {list.length > 0 && !allLocked && (
          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => saveAttendanceBatch(dir, 'draft')}
              className="min-h-[48px] px-4 py-3 text-sm font-semibold bg-white border border-slate-300 text-[#142B4A] rounded-xl"
            >
              Simpan Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setSubmitConfirmDir(dir)}
              className="min-h-[48px] px-4 py-3 text-sm font-semibold bg-[#1755CE] text-white rounded-xl"
            >
              Submit Absensi
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] pb-24">
      {/* Compact Top Header */}
      <header className="sticky top-0 z-30 h-14 bg-[#142B4A] text-white px-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <StarLogo customLogoUrl={bootstrap.settings.app_logo_url} size={30} />
          <div className="min-w-0">
            <p className="font-display font-bold text-sm truncate">{user.full_name}</p>
            <p className="text-[11px] text-[#E7BE55] truncate">
              {ROLE_LABELS[user.role]} · {primaryVehicle?.vehicle_code || 'Armada'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-white/10"
            aria-label="Muat Ulang"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] px-3 flex items-center gap-1.5 text-xs font-medium bg-white/10 rounded-lg"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar</span>
          </button>
        </div>
      </header>

      {/* Safety Disclaimer Banner */}
      <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
        <span>
          Keselamatan Utama: Dilarang mengoperasikan aplikasi saat kendaraan sedang berjalan.
        </span>
      </div>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto p-4 space-y-4">
        {tab === 'today' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500">Armada &amp; Rute Tugas</p>
                <h2 className="font-display text-lg font-bold text-[#142B4A]">
                  {primaryVehicle ? `${primaryVehicle.vehicle_code} · ${primaryVehicle.plate_number}` : 'Penugasan Aktif'}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {data?.assignments.length || 0} penugasan siswa aktif · Tanggal {date.split('-').reverse().join('/')}
                </p>
              </div>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="min-h-[44px] px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
              />
            </div>

            {/* Quick Action Grid */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setTab('B')}
                className="min-h-[84px] bg-white border border-slate-200 rounded-2xl p-4 text-left hover:border-[#1755CE]"
              >
                <ClipboardCheck className="w-6 h-6 text-[#1755CE] mb-2" />
                <p className="font-display font-bold text-sm text-[#142B4A]">Absensi Berangkat</p>
                <p className="text-xs text-slate-500 mt-0.5">{getStudentsForDir('B').length} siswa</p>
              </button>
              <button
                type="button"
                onClick={() => setTab('P')}
                className="min-h-[84px] bg-white border border-slate-200 rounded-2xl p-4 text-left hover:border-[#1755CE]"
              >
                <ClipboardCheck className="w-6 h-6 text-[#16A34A] mb-2" />
                <p className="font-display font-bold text-sm text-[#142B4A]">Absensi Pulang</p>
                <p className="text-xs text-slate-500 mt-0.5">{getStudentsForDir('P').length} siswa</p>
              </button>
              <button
                type="button"
                onClick={() => setTab('care')}
                className="min-h-[84px] bg-white border border-slate-200 rounded-2xl p-4 text-left hover:border-[#1755CE]"
              >
                <ShieldCheck className="w-6 h-6 text-[#E7BE55] mb-2" />
                <p className="font-display font-bold text-sm text-[#142B4A]">STAR Care</p>
                <p className="text-xs text-slate-500 mt-0.5">Checklist, Naik/Turun &amp; Serah Terima</p>
              </button>
              <button
                type="button"
                onClick={() => setTab('incident')}
                className="min-h-[84px] bg-white border border-slate-200 rounded-2xl p-4 text-left hover:border-[#DC2626]"
              >
                <ShieldAlert className="w-6 h-6 text-[#DC2626] mb-2" />
                <p className="font-display font-bold text-sm text-[#142B4A]">Lapor Kendala</p>
                <p className="text-xs text-slate-500 mt-0.5">Keterlambatan &amp; Kontak Darurat</p>
              </button>
            </div>

            {/* Today's Trips */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <h3 className="font-display font-bold text-sm text-[#142B4A]">Perjalanan Hari Ini</h3>
              {(data?.trips || []).length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada perjalanan terjadwal untuk tanggal ini.</p>
              ) : (
                data!.trips.map((tr) => (
                  <div key={tr.trip_id} className="p-3 border border-slate-200 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-sm text-[#142B4A]">
                          {tr.direction === 'B' ? 'Berangkat (B)' : 'Pulang (P)'} · Jam {tr.scheduled_start}
                        </p>
                        <p className="text-xs text-slate-500">{tr.trip_id}</p>
                      </div>
                      <StatusText status={tr.status} />
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {tr.status !== 'Dalam perjalanan' && tr.status !== 'Selesai' && (
                        <button
                          type="button"
                          onClick={() => handleTripStatus(tr.trip_id, 'Dalam perjalanan')}
                          className="min-h-[44px] px-4 py-2 text-xs font-semibold bg-[#1755CE] text-white rounded-xl"
                        >
                          Mulai Perjalanan
                        </button>
                      )}
                      {tr.status === 'Dalam perjalanan' && (
                        <button
                          type="button"
                          onClick={() => setFinalSweepConfirmTrip(tr.trip_id)}
                          className="min-h-[44px] px-4 py-2 text-xs font-semibold bg-[#16A34A] text-white rounded-xl"
                        >
                          Pemeriksaan Akhir &amp; Selesai
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === 'B' && renderAttendanceView('B')}
        {tab === 'P' && renderAttendanceView('P')}

        {tab === 'care' && data && (
          <div className="space-y-4">
            {/* Pre-trip Checklist */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <div>
                <h2 className="font-display font-bold text-base text-[#142B4A]">
                  Checklist Keselamatan Pra-Perjalanan
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Checklist digital tidak menggantikan pemeriksaan fisik langsung sebelum kendaraan berjalan.
                </p>
              </div>
              <div className="space-y-2">
                {data.checklistTemplates
                  .filter((t) => t.status === 'Aktif')
                  .map((item) => {
                    const val = checklistDraft[item.template_id] || 'Baik';
                    return (
                      <div key={item.template_id} className="p-3 border border-slate-100 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="text-xs">
                          <p className="font-semibold text-[#142B4A]">
                            {item.item_name}
                            {item.is_critical === 'true' && (
                              <span className="ml-2 text-[#DC2626] font-bold">(Kritis)</span>
                            )}
                          </p>
                        </div>
                        <div className="flex gap-1.5">
                          {(['Baik', 'Tidak baik', 'Tidak berlaku'] as const).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setChecklistDraft((p) => ({ ...p, [item.template_id]: opt }))}
                              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium border ${
                                val === opt
                                  ? opt === 'Tidak baik'
                                    ? 'bg-[#DC2626] text-white border-[#DC2626]'
                                    : 'bg-[#1755CE] text-white border-[#1755CE]'
                                  : 'bg-white text-slate-700 border-slate-200'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
              </div>
              {data.trips[0] && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleChecklistSubmit(data.trips[0].trip_id, data.trips[0].vehicle_id)}
                  className="w-full min-h-[48px] bg-[#142B4A] text-white text-sm font-semibold rounded-xl"
                >
                  Simpan Checklist Keselamatan
                </button>
              )}
            </div>

            {/* Boarding / Alighting & Handover */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <h3 className="font-display font-bold text-base text-[#142B4A]">
                Konfirmasi Naik, Turun &amp; Serah Terima
              </h3>
              {data.students.map((s) => {
                const tripId = data.trips[0]?.trip_id || `TRP-${date}-ACTIVE`;
                const evs = data.rideEvents.filter((e) => e.student_id === s.student_id && e.trip_id === tripId);
                const hnd = data.handovers.find((h) => h.student_id === s.student_id && h.trip_id === tripId);
                return (
                  <div key={s.student_id} className="p-3 border border-slate-200 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-bold text-sm text-[#142B4A]">{s.nickname} ({s.class_name})</p>
                        <p className="text-xs text-slate-500">{s.full_name}</p>
                      </div>
                      <span className="text-xs font-medium text-slate-600">
                        {hnd ? hnd.handover_status : evs.length > 0 ? evs[0].event_type : 'Menunggu'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => handleRideEvent(tripId, s.student_id, 'Naik')}
                        className="min-h-[44px] px-3 py-2 text-xs font-semibold bg-blue-50 text-[#1755CE] rounded-xl"
                      >
                        Siswa Naik
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRideEvent(tripId, s.student_id, 'Turun')}
                        className="min-h-[44px] px-3 py-2 text-xs font-semibold bg-emerald-50 text-[#16A34A] rounded-xl"
                      >
                        Siswa Turun
                      </button>
                      <button
                        type="button"
                        onClick={() => handleHandover(tripId, s.student_id, 'Diterima pihak sekolah', 'Guru Piket')}
                        className="min-h-[44px] px-3 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-xl col-span-2 sm:col-span-1"
                      >
                        Serah Terima Sekolah
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'incident' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <h2 className="font-display font-bold text-base text-[#142B4A] mb-3">
                Laporkan Kendala / Insiden
              </h2>
              <form onSubmit={handleSubmitIncident} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Kategori</label>
                    <select
                      value={incCategory}
                      onChange={(e) => setIncCategory(e.target.value)}
                      className="w-full min-h-[44px] px-3 text-xs border border-slate-200 rounded-xl bg-white"
                    >
                      <option>Kemacetan</option>
                      <option>Keterlambatan</option>
                      <option>Kendaraan rusak</option>
                      <option>Siswa tidak berada di lokasi</option>
                      <option>Kendala serah terima</option>
                      <option>Kondisi darurat</option>
                      <option>Lainnya</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Urgensi</label>
                    <select
                      value={incPriority}
                      onChange={(e) => setIncPriority(e.target.value)}
                      className="w-full min-h-[44px] px-3 text-xs border border-slate-200 rounded-xl bg-white"
                    >
                      <option>Rendah</option>
                      <option>Sedang</option>
                      <option>Tinggi</option>
                      <option>Kritis</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Deskripsi Singkat</label>
                  <textarea
                    required
                    rows={3}
                    value={incDesc}
                    onChange={(e) => setIncDesc(e.target.value)}
                    placeholder="Jelaskan lokasi & kondisi singkat..."
                    className="w-full p-3 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tindakan Awal</label>
                  <input
                    type="text"
                    value={incAction}
                    onChange={(e) => setIncAction(e.target.value)}
                    placeholder="Contoh: Menghubungi orang tua & berhenti di tempat aman"
                    className="w-full min-h-[44px] px-3 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full min-h-[48px] bg-[#DC2626] text-white text-sm font-semibold rounded-xl"
                >
                  Kirim Laporan Kendala
                </button>
              </form>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <h3 className="font-display font-bold text-sm text-[#142B4A]">Kontak Darurat Sekolah</h3>
              <p className="text-xs text-slate-500">
                Pada kondisi darurat, segera hubungi kontak di bawah ini secara langsung.
              </p>
              {emergencyContacts.map((c) => (
                <div key={c.contact_id} className="flex items-center justify-between py-2 border-b border-slate-100 last:border-0">
                  <div>
                    <p className="text-xs font-semibold text-[#142B4A]">{c.contact_name}</p>
                    <p className="text-[11px] text-slate-500">{c.role}</p>
                  </div>
                  <div className="flex gap-2">
                    <a
                      href={`tel:${c.phone}`}
                      className="min-h-[44px] px-3 flex items-center gap-1 text-xs font-semibold bg-red-50 text-[#DC2626] rounded-xl"
                    >
                      <Phone className="w-4 h-4" />
                      <span>Panggil</span>
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'history' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <h2 className="font-display font-bold text-base text-[#142B4A]">Riwayat Perjalanan Tugas</h2>
            {(data?.trips || []).length === 0 ? (
              <p className="text-xs text-slate-500">Belum ada riwayat perjalanan pada tanggal ini.</p>
            ) : (
              data!.trips.map((tr) => (
                <div key={tr.trip_id} className="p-3 border border-slate-100 rounded-xl flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#142B4A]">
                      {tr.date.split('-').reverse().join('/')} · {tr.direction === 'B' ? 'Berangkat' : 'Pulang'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Mulai: {tr.started_at ? formatDateTimeID(tr.started_at) : '-'} · Selesai: {tr.completed_at ? formatDateTimeID(tr.completed_at) : '-'}
                    </p>
                  </div>
                  <StatusText status={tr.status} />
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {/* Fixed Bottom Thumb Tab Bar (<15% viewport height) */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 items-center">
        {[
          { id: 'today', label: 'Hari Ini', icon: <Bus className="w-5 h-5" /> },
          { id: 'B', label: 'Berangkat', icon: <UserCheck className="w-5 h-5" /> },
          { id: 'P', label: 'Pulang', icon: <Clock className="w-5 h-5" /> },
          { id: 'care', label: 'STAR Care', icon: <ShieldCheck className="w-5 h-5" /> },
          { id: 'incident', label: 'Kendala', icon: <ShieldAlert className="w-5 h-5" /> },
        ].map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as MobileTab)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-[#1755CE]' : 'text-slate-500'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mark All Confirmation */}
      <ConfirmDialog
        open={Boolean(markAllModal)}
        onClose={() => setMarkAllModal(null)}
        onConfirm={handleMarkAllConfirm}
        title="Konfirmasi Tandai Semua Menggunakan Layanan"
        message="Pastikan Anda telah melakukan pemeriksaan aktual terhadap seluruh siswa di dalam kendaraan sebelum menandai semua hadir."
        confirmLabel="Terapkan"
      />
      {markAllModal && (
        <div className="fixed bottom-20 left-4 right-4 z-[60] max-w-md mx-auto bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs text-amber-950">
          <label className="flex items-center gap-2 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={markAllConfirmed}
              onChange={(e) => setMarkAllConfirmed(e.target.checked)}
              className="rounded border-amber-400"
            />
            <span>Saya menyatakan telah memeriksa seluruh siswa secara aktual di kendaraan.</span>
          </label>
        </div>
      )}

      {/* Submit Attendance Confirmation */}
      <ConfirmDialog
        open={Boolean(submitConfirmDir)}
        onClose={() => setSubmitConfirmDir(null)}
        onConfirm={() => submitConfirmDir && saveAttendanceBatch(submitConfirmDir, 'submit')}
        loading={saving}
        title="Submit Absensi Harian"
        message="Setelah disubmit, absensi akan dikunci dan perubahan hanya dapat dilakukan melalui koreksi Admin General Affairs. Lanjutkan?"
        confirmLabel="Ya, Submit Absensi"
      />

      {/* Final Vehicle Sweep Confirmation */}
      <ConfirmDialog
        open={Boolean(finalSweepConfirmTrip)}
        onClose={() => setFinalSweepConfirmTrip(null)}
        onConfirm={() => finalSweepConfirmTrip && handleTripStatus(finalSweepConfirmTrip, 'Selesai', true)}
        loading={saving}
        title="Pemeriksaan Akhir Kendaraan (SOP Keselamatan)"
        message="Konfirmasikan bahwa seluruh siswa telah turun, tidak ada siswa maupun barang tertinggal di dalam kendaraan, dan kondisi akhir kendaraan aman."
        confirmLabel="Selesaikan Perjalanan"
      />
    </div>
  );
};
