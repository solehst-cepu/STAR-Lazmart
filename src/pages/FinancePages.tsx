import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calculator, Lock, Plus, Play } from 'lucide-react';
import { DataTable, DataColumn } from '../components/ui/DataTable';
import { ConfirmDialog, Modal } from '../components/ui/Modal';
import { StatusText } from '../components/ui/StatusText';
import { useToast } from '../components/ui/Toast';
import { apiFetch } from '../lib/api';
import { formatDateID, formatIDR, todayJakartaISO } from '../lib/format';
import { UserProfile } from '../types';
import { InputField, SelectField } from './MasterDataPages';

interface FinanceOverview {
  period: string;
  billingRules: Record<string, string>[];
  invoices: Record<string, string>[];
  invoiceItems: Record<string, string>[];
  feeRules: Record<string, string>[];
  fees: Record<string, string>[];
  payments: Record<string, string>[];
  students: Record<string, string>[];
  drivers: Record<string, string>[];
  vehicles: Record<string, string>[];
  serviceTypes: Record<string, string>[];
  settings: Record<string, string>;
}

export const FinancePages: React.FC<{ subRoute: string; user: UserProfile }> = ({ subRoute, user }) => {
  const { showToast } = useToast();
  const [period, setPeriod] = useState(todayJakartaISO().slice(0, 7));
  const [data, setData] = useState<FinanceOverview | null>(null);
  const [loading, setLoading] = useState(true);

  const [simResult, setSimResult] = useState<{
    operationalDays: number;
    completenessWarning: string | null;
    simulation: Array<{
      student_id: string;
      full_name: string;
      school_unit: string;
      service_code: string;
      assignment_id: string;
      base_amount: number;
      total_b: number;
      total_p: number;
      total_trips: number;
      applied_pct: number;
      computed_amount: number;
      applied_rule: string;
      tariff_snapshot: string;
    }>;
  } | null>(null);

  const [ruleModal, setRuleModal] = useState(false);
  const [ruleForm, setRuleForm] = useState<Record<string, string>>({
    calculation_method: 'Tarif bertingkat',
    percentage: '75',
    minimum_value: '1',
    maximum_value: '15',
    priority: '5',
    status: 'Draft',
  });

  const [feeRuleModal, setFeeRuleModal] = useState(false);
  const [feeForm, setFeeForm] = useState<Record<string, string>>({
    calculation_base: 'Total tagihan',
    fee_type: 'Persentase',
    fee_value: '20',
    status: 'Draft',
  });

  const [editInvoice, setEditInvoice] = useState<Record<string, string> | null>(null);
  const [invAdj, setInvAdj] = useState('0');
  const [invDisc, setInvDisc] = useState('0');
  const [invReason, setInvReason] = useState('');
  const [finalizeTarget, setFinalizeTarget] = useState<Record<string, string> | null>(null);

  const [payModal, setPayModal] = useState(false);
  const [payForm, setPayForm] = useState<Record<string, string>>({
    payment_date: todayJakartaISO(),
    payment_method: 'Transfer Bank',
    payment_recipient: 'Sekolah',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<FinanceOverview>(`/api/finance/overview?period=${encodeURIComponent(period)}`);
      setData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data keuangan.', 'error');
    } finally {
      setLoading(false);
    }
  }, [period, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const stuMap = useMemo(() => new Map((data?.students || []).map((s) => [s.student_id, s])), [data]);
  const drvMap = useMemo(() => new Map((data?.drivers || []).map((d) => [d.driver_id, d])), [data]);
  const vehMap = useMemo(() => new Map((data?.vehicles || []).map((v) => [v.vehicle_id, v])), [data]);

  const runSimulation = async () => {
    try {
      const res = await apiFetch<typeof simResult>('/api/finance/simulate', {
        method: 'POST',
        body: JSON.stringify({ period }),
      });
      setSimResult(res);
      showToast('Simulasi tagihan berhasil dihitung.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menjalankan simulasi.', 'error');
    }
  };

  const generateDraftInvoices = async () => {
    if (!simResult) return;
    try {
      const res = await apiFetch<{ created: number; skipped: number }>('/api/finance/invoices/generate', {
        method: 'POST',
        body: JSON.stringify({
          period,
          items: simResult.simulation,
          idempotencyKey: `GEN-INV-${period}-${Date.now()}`,
        }),
      });
      showToast(`Generate selesai: ${res.created} draft dibuat, ${res.skipped} dilewati (sudah ada).`, 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal generate tagihan.', 'error');
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/finance/billing-rules', { method: 'POST', body: JSON.stringify(ruleForm) });
      showToast('Aturan billing berhasil disimpan.', 'success');
      setRuleModal(false);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan aturan.', 'error');
    }
  };

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editInvoice) return;
    try {
      await apiFetch(`/api/finance/invoices/${editInvoice.invoice_id}`, {
        method: 'PUT',
        body: JSON.stringify({
          adjustment_amount: invAdj,
          discount_amount: invDisc,
          status: 'Perlu koreksi',
          reason: invReason,
        }),
      });
      showToast('Koreksi tagihan disimpan.', 'success');
      setEditInvoice(null);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan koreksi.', 'error');
    }
  };

  const handleFinalizeInvoice = async () => {
    if (!finalizeTarget) return;
    try {
      await apiFetch(`/api/finance/invoices/${finalizeTarget.invoice_id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'Final', reason: 'Finalisasi & kunci snapshot invoice oleh Finance' }),
      });
      showToast('Invoice difinalisasi & dikunci permanen.', 'success');
      setFinalizeTarget(null);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal finalisasi invoice.', 'error');
    }
  };

  const handleGenerateFees = async () => {
    try {
      const res = await apiFetch<{ created: number }>('/api/finance/fees/generate', {
        method: 'POST',
        body: JSON.stringify({ period }),
      });
      showToast(`${res.created} rekaman Fee Lazuardi dihitung.`, 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghitung Fee Lazuardi.', 'error');
    }
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/finance/payments', { method: 'POST', body: JSON.stringify(payForm) });
      showToast('Pembayaran berhasil dicatat.', 'success');
      setPayModal(false);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mencatat pembayaran.', 'error');
    }
  };

  const periodInvoices = useMemo(
    () => (data?.invoices || []).filter((i) => i.billing_period === period),
    [data, period]
  );

  const driverRecapRows = useMemo(() => {
    if (!data) return [];
    return (data.drivers || []).map((d) => {
      const dFees = (data.fees || []).filter((f) => f.driver_id === d.driver_id && f.billing_period === period);
      const totalGross = dFees.reduce((s, f) => s + (Number(f.calculation_base) || 0), 0);
      const totalFee = dFees.reduce((s, f) => s + (Number(f.fee_amount) || 0), 0);
      const totalNet = dFees.reduce((s, f) => s + (Number(f.net_amount) || 0), 0);
      return {
        driver_id: d.driver_id,
        driver_name: d.full_name,
        vehicle_code: vehMap.get(d.primary_vehicle_id)?.vehicle_code || '-',
        invoice_count: dFees.length,
        total_gross: totalGross,
        total_fee: totalFee,
        total_net: totalNet,
        settlement_model: data.settings.settlement_model || 'Pembayaran melalui sekolah',
      };
    });
  }, [data, period, vehMap]);

  return (
    <div className="space-y-5">
      {/* Period Selector Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-lg font-bold text-[#142B4A]">
            Billing, Tagihan &amp; Fee Lazuardi
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Aturan tarif &amp; fee harus dikonfirmasi sebelum finalisasi. Invoice Final menyimpan snapshot permanen.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white" />
          <button type="button" onClick={runSimulation} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-slate-800">
            <Calculator className="w-3.5 h-3.5" />
            <span>Simulasi Tagihan</span>
          </button>
        </div>
      </div>

      {simResult && (
        <div className="bg-white border border-blue-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-[#142B4A]">
                Pratinjau Simulasi Tagihan Periode {period} ({simResult.operationalDays} hari operasional)
              </h3>
              {simResult.completenessWarning && (
                <p className="text-xs text-[#D97706] mt-0.5">{simResult.completenessWarning}</p>
              )}
            </div>
            <button
              type="button"
              onClick={generateDraftInvoices}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#1755CE] text-white rounded-lg"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Generate Draft Invoice (Anti-Duplikat)</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F5F7FA]">
                  <th className="px-3 py-2">Siswa</th>
                  <th className="px-3 py-2">Layanan</th>
                  <th className="px-3 py-2 text-right">Perjalanan (B/P)</th>
                  <th className="px-3 py-2 text-right">Tarif Dasar</th>
                  <th className="px-3 py-2">Aturan Diterapkan</th>
                  <th className="px-3 py-2 text-right">Estimasi Tagihan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {simResult.simulation.map((s) => (
                  <tr key={s.student_id}>
                    <td className="px-3 py-2 font-medium">{s.full_name}</td>
                    <td className="px-3 py-2 font-mono">{s.service_code}</td>
                    <td className="px-3 py-2 text-right">{s.total_trips} ({s.total_b}/{s.total_p})</td>
                    <td className="px-3 py-2 text-right">{formatIDR(s.base_amount)}</td>
                    <td className="px-3 py-2 text-slate-600">{s.applied_rule}</td>
                    <td className="px-3 py-2 text-right font-bold text-[#1755CE]">{formatIDR(s.computed_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subRoute === 'rules' && (
        <div className="space-y-4">
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-950">
            <strong>Konfirmasi Formula Excel Sumber:</strong> Pada file sumber terdeteksi pola persentase <code>75%</code> serta contoh tingkatan <code>100% / 60% / 30%</code>. Aturan bertingkat disimpan dalam status <strong>Draft</strong> hingga Finance mengaktifkan aturan yang sesuai kebijakan sekolah.
          </div>
          <DataTable
            title="Master Aturan Billing (Billing Rule Builder)"
            data={data?.billingRules || []}
            rowKey={(r) => r.rule_id}
            loading={loading}
            onRefresh={load}
            primaryAction={
              <button type="button" onClick={() => setRuleModal(true)} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#1755CE] text-white rounded-lg">
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Aturan Billing</span>
              </button>
            }
            columns={[
              { key: 'name', header: 'Nama Aturan', exportValue: (r) => r.rule_name, render: (r) => <strong>{r.rule_name}</strong> },
              { key: 'mtd', header: 'Metode', exportValue: (r) => r.calculation_method, render: (r) => r.calculation_method },
              { key: 'range', header: 'Rentang Perjalanan', exportValue: (r) => `${r.minimum_value}-${r.maximum_value}`, render: (r) => `${r.minimum_value} – ${r.maximum_value}` },
              { key: 'pct', header: 'Persentase', align: 'right', exportValue: (r) => `${r.percentage}%`, render: (r) => `${r.percentage}%` },
              { key: 'st', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
              {
                key: 'act',
                header: 'Aktivasi',
                align: 'right',
                render: (r) => (
                  <button
                    type="button"
                    onClick={async () => {
                      const next = r.status === 'Aktif' ? 'Draft' : 'Aktif';
                      await apiFetch(`/api/finance/billing-rules/${r.rule_id}`, {
                        method: 'PUT',
                        body: JSON.stringify({ status: next }),
                      });
                      showToast(`Aturan diubah menjadi ${next}.`, 'success');
                      load();
                    }}
                    className="text-xs font-medium text-[#1755CE] hover:underline"
                  >
                    {r.status === 'Aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                ),
              },
            ]}
          />
        </div>
      )}

      {subRoute === 'invoices' && (
        <DataTable
          title={`Tagihan Bulanan Siswa — Periode ${period}`}
          data={periodInvoices}
          rowKey={(r) => r.invoice_id}
          loading={loading}
          onRefresh={load}
          canExport
          exportModule="invoices"
          exportFilename={`STAR_Tagihan_${period}`}
          printedBy={user.full_name}
          columns={[
            { key: 'num', header: 'No. Invoice', exportValue: (r) => r.invoice_number, render: (r) => <span className="font-mono font-semibold">{r.invoice_number}</span> },
            { key: 'stu', header: 'Siswa', sortable: true, sortValue: (r) => stuMap.get(r.student_id)?.full_name || r.student_id, exportValue: (r) => stuMap.get(r.student_id)?.full_name || r.student_id, render: (r) => <strong>{stuMap.get(r.student_id)?.full_name || r.student_id}</strong> },
            { key: 'base', header: 'Tarif Dasar', align: 'right', exportValue: (r) => Number(r.base_amount), render: (r) => formatIDR(r.base_amount) },
            { key: 'adj', header: 'Penyesuaian', align: 'right', exportValue: (r) => Number(r.adjustment_amount), render: (r) => formatIDR(r.adjustment_amount) },
            { key: 'tot', header: 'Total Tagihan', align: 'right', sortable: true, sortValue: (r) => Number(r.total_amount), exportValue: (r) => Number(r.total_amount), render: (r) => <strong className="text-[#142B4A]">{formatIDR(r.total_amount)}</strong> },
            { key: 'st', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
            {
              key: 'act',
              header: 'Aksi',
              align: 'right',
              render: (r) =>
                r.status === 'Final' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                    <Lock className="w-3 h-3" /> Terkunci
                  </span>
                ) : (
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditInvoice(r);
                        setInvAdj(r.adjustment_amount || '0');
                        setInvDisc(r.discount_amount || '0');
                        setInvReason('');
                      }}
                      className="text-xs text-[#1755CE] hover:underline"
                    >
                      Koreksi
                    </button>
                    <button
                      type="button"
                      onClick={() => setFinalizeTarget(r)}
                      className="text-xs font-semibold text-[#16A34A] hover:underline"
                    >
                      Finalisasi
                    </button>
                  </div>
                ),
            },
          ]}
        />
      )}

      {subRoute === 'fees' && (
        <div className="space-y-5">
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-950">
            <strong>Verifikasi Fee Lazuardi:</strong> Persentase atau nominal Fee Lazuardi dapat dikonfigurasi per pengemudi, mitra, atau jenis layanan. Jangan mengasumsikan nilai 30% dari file Excel tanpa konfirmasi Finance.
          </div>
          <DataTable
            title="Aturan Fee Lazuardi"
            data={data?.feeRules || []}
            rowKey={(r) => r.fee_rule_id}
            loading={loading}
            onRefresh={load}
            primaryAction={
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setFeeRuleModal(true)} className="px-3 py-1.5 text-xs font-medium border border-slate-200 bg-white rounded-lg">
                  + Aturan Fee
                </button>
                <button type="button" onClick={handleGenerateFees} className="px-3.5 py-1.5 text-xs font-semibold bg-[#1755CE] text-white rounded-lg">
                  Hitung Fee Periode {period}
                </button>
              </div>
            }
            columns={[
              { key: 'name', header: 'Nama Aturan', exportValue: (r) => r.rule_name, render: (r) => <strong>{r.rule_name}</strong> },
              { key: 'base', header: 'Dasar Hitung', exportValue: (r) => r.calculation_base, render: (r) => r.calculation_base },
              { key: 'val', header: 'Nilai Fee', exportValue: (r) => `${r.fee_value} (${r.fee_type})`, render: (r) => `${r.fee_value}${r.fee_type === 'Persentase' ? '%' : ' IDR'}` },
              { key: 'st', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
            ]}
          />

          <DataTable
            title={`Perhitungan Fee Lazuardi — Periode ${period}`}
            data={(data?.fees || []).filter((f) => f.billing_period === period)}
            rowKey={(r) => r.fee_id}
            loading={loading}
            canExport
            exportModule="fees"
            exportFilename={`STAR_Fee_Lazuardi_${period}`}
            printedBy={user.full_name}
            columns={[
              { key: 'inv', header: 'Invoice ID', exportValue: (r) => r.invoice_id, render: (r) => <span className="font-mono">{r.invoice_id}</span> },
              { key: 'drv', header: 'Pengemudi', exportValue: (r) => drvMap.get(r.driver_id)?.full_name || '-', render: (r) => drvMap.get(r.driver_id)?.full_name || '-' },
              { key: 'base', header: 'Dasar Nilai', align: 'right', exportValue: (r) => Number(r.calculation_base), render: (r) => formatIDR(r.calculation_base) },
              { key: 'fee', header: 'Fee Lazuardi', align: 'right', exportValue: (r) => Number(r.fee_amount), render: (r) => <strong className="text-[#1755CE]">{formatIDR(r.fee_amount)}</strong> },
              { key: 'net', header: 'Nilai Pengemudi/Mitra', align: 'right', exportValue: (r) => Number(r.net_amount), render: (r) => formatIDR(r.net_amount) },
              { key: 'st', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
            ]}
          />
        </div>
      )}

      {subRoute === 'driver-recap' && (
        <DataTable
          title={`Rekap Keuangan Pengemudi & Mitra — ${period}`}
          subtitle={`Model Penyelesaian Aktif: ${data?.settings.settlement_model || 'Pembayaran melalui sekolah'}`}
          data={driverRecapRows}
          rowKey={(r) => r.driver_id}
          loading={loading}
          onRefresh={load}
          canExport
          exportModule="driver_recap"
          exportFilename={`STAR_Rekap_Mitra_${period}`}
          printedBy={user.full_name}
          columns={[
            { key: 'drv', header: 'Pengemudi / Mitra', exportValue: (r) => r.driver_name, render: (r) => <strong>{r.driver_name}</strong> },
            { key: 'veh', header: 'Kode Mobil', exportValue: (r) => r.vehicle_code, render: (r) => <span className="font-mono">{r.vehicle_code}</span> },
            { key: 'cnt', header: 'Siswa Ditagih', align: 'right', exportValue: (r) => r.invoice_count, render: (r) => r.invoice_count },
            { key: 'gross', header: 'Total Tagihan', align: 'right', exportValue: (r) => r.total_gross, render: (r) => formatIDR(r.total_gross) },
            { key: 'fee', header: 'Total Fee Lazuardi', align: 'right', exportValue: (r) => r.total_fee, render: (r) => formatIDR(r.total_fee) },
            { key: 'net', header: 'Nilai Bersih Mitra', align: 'right', exportValue: (r) => r.total_net, render: (r) => <strong className="text-[#16A34A]">{formatIDR(r.total_net)}</strong> },
          ]}
        />
      )}

      {subRoute === 'payments' && (
        <DataTable
          title="Pencatatan Pembayaran & Rekap Piutang"
          data={data?.payments || []}
          rowKey={(r) => r.payment_id}
          loading={loading}
          onRefresh={load}
          canExport
          exportModule="payments"
          exportFilename={`STAR_Pembayaran_${period}`}
          printedBy={user.full_name}
          primaryAction={
            <button type="button" onClick={() => setPayModal(true)} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#1755CE] text-white rounded-lg">
              <Plus className="w-3.5 h-3.5" />
              <span>Catat Pembayaran</span>
            </button>
          }
          columns={[
            { key: 'inv', header: 'Invoice ID', exportValue: (r) => r.invoice_id, render: (r) => <span className="font-mono">{r.invoice_id}</span> },
            { key: 'date', header: 'Tanggal', exportValue: (r) => formatDateID(r.payment_date), render: (r) => formatDateID(r.payment_date) },
            { key: 'amt', header: 'Nominal', align: 'right', exportValue: (r) => Number(r.amount), render: (r) => <strong>{formatIDR(r.amount)}</strong> },
            { key: 'mtd', header: 'Metode', exportValue: (r) => r.payment_method, render: (r) => r.payment_method },
            { key: 'rec', header: 'Penerima', exportValue: (r) => r.payment_recipient, render: (r) => r.payment_recipient },
            { key: 'ref', header: 'Referensi', exportValue: (r) => r.reference_number, render: (r) => <span className="font-mono">{r.reference_number || '-'}</span> },
            { key: 'st', header: 'Status', exportValue: (r) => r.status, render: (r) => <StatusText status={r.status} /> },
          ]}
        />
      )}

      {/* Modals */}
      <Modal open={ruleModal} onClose={() => setRuleModal(false)} title="Tambah Aturan Billing" size="md">
        <form onSubmit={handleCreateRule} className="space-y-3 text-xs">
          <InputField label="Nama Aturan" required value={ruleForm.rule_name || ''} onChange={(v) => setRuleForm({ ...ruleForm, rule_name: v })} />
          <SelectField label="Metode Perhitungan" value={ruleForm.calculation_method} options={['Tarif tetap', 'Persentase tarif dasar', 'Tarif bertingkat', 'Prorata', 'Berdasarkan hari layanan']} onChange={(v) => setRuleForm({ ...ruleForm, calculation_method: v })} />
          <div className="grid grid-cols-3 gap-2">
            <InputField label="Min Perjalanan" type="number" value={ruleForm.minimum_value} onChange={(v) => setRuleForm({ ...ruleForm, minimum_value: v })} />
            <InputField label="Maks Perjalanan" type="number" value={ruleForm.maximum_value} onChange={(v) => setRuleForm({ ...ruleForm, maximum_value: v })} />
            <InputField label="Persentase (%)" type="number" value={ruleForm.percentage} onChange={(v) => setRuleForm({ ...ruleForm, percentage: v })} />
          </div>
          <SelectField label="Status Awal" value={ruleForm.status} options={['Draft', 'Aktif']} onChange={(v) => setRuleForm({ ...ruleForm, status: v })} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRuleModal(false)} className="px-4 py-2 border border-slate-200 rounded-lg">Batal</button>
            <button type="submit" className="px-4 py-2 bg-[#1755CE] text-white font-semibold rounded-lg">Simpan Aturan</button>
          </div>
        </form>
      </Modal>

      <Modal open={feeRuleModal} onClose={() => setFeeRuleModal(false)} title="Tambah Aturan Fee Lazuardi" size="md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiFetch('/api/finance/fee-rules', { method: 'POST', body: JSON.stringify(feeForm) });
            showToast('Aturan Fee Lazuardi disimpan.', 'success');
            setFeeRuleModal(false);
            load();
          }}
          className="space-y-3 text-xs"
        >
          <InputField label="Nama Aturan Fee" required value={feeForm.rule_name || ''} onChange={(v) => setFeeForm({ ...feeForm, rule_name: v })} />
          <SelectField label="Dasar Hitung" value={feeForm.calculation_base} options={['Total tagihan', 'Tarif dasar', 'Nilai bersih']} onChange={(v) => setFeeForm({ ...feeForm, calculation_base: v })} />
          <SelectField label="Jenis Fee" value={feeForm.fee_type} options={['Persentase', 'Nominal tetap']} onChange={(v) => setFeeForm({ ...feeForm, fee_type: v })} />
          <InputField label="Nilai Fee (% atau IDR)" type="number" required value={feeForm.fee_value} onChange={(v) => setFeeForm({ ...feeForm, fee_value: v })} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setFeeRuleModal(false)} className="px-4 py-2 border border-slate-200 rounded-lg">Batal</button>
            <button type="submit" className="px-4 py-2 bg-[#1755CE] text-white font-semibold rounded-lg">Simpan</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(editInvoice)} onClose={() => setEditInvoice(null)} title={`Koreksi Invoice ${editInvoice?.invoice_number || ''}`} size="md">
        <form onSubmit={handleSaveCorrection} className="space-y-3 text-xs">
          <InputField label="Penyesuaian (+/- IDR)" type="number" value={invAdj} onChange={setInvAdj} />
          <InputField label="Diskon (IDR)" type="number" value={invDisc} onChange={setInvDisc} />
          <InputField label="Alasan Koreksi (Audit Log)" required value={invReason} onChange={setInvReason} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditInvoice(null)} className="px-4 py-2 border border-slate-200 rounded-lg">Batal</button>
            <button type="submit" className="px-4 py-2 bg-[#1755CE] text-white font-semibold rounded-lg">Simpan Koreksi</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(finalizeTarget)}
        onClose={() => setFinalizeTarget(null)}
        onConfirm={handleFinalizeInvoice}
        title="Finalisasi & Kunci Invoice"
        message={`Invoice ${finalizeTarget?.invoice_number} senilai ${formatIDR(finalizeTarget?.total_amount)} akan difinalisasi dan dikunci secara permanen. Perubahan tarif di masa depan tidak akan mengubah invoice ini.`}
        confirmLabel="Finalisasi Sekarang"
      />

      <Modal open={payModal} onClose={() => setPayModal(false)} title="Catat Pembayaran" size="md">
        <form onSubmit={handleSavePayment} className="space-y-3 text-xs">
          <SelectField
            label="Pilih Invoice"
            value={payForm.invoice_id || ''}
            options={[{ value: '', label: '-- Pilih Invoice --' }, ...(data?.invoices || []).map((i) => ({ value: i.invoice_id, label: `${i.invoice_number} (${formatIDR(i.total_amount)})` }))]}
            onChange={(v) => setPayForm({ ...payForm, invoice_id: v })}
          />
          <InputField label="Nominal Pembayaran (IDR)" type="number" required value={payForm.amount || ''} onChange={(v) => setPayForm({ ...payForm, amount: v })} />
          <InputField label="Tanggal Pembayaran" type="date" value={payForm.payment_date || ''} onChange={(v) => setPayForm({ ...payForm, payment_date: v })} />
          <SelectField label="Metode" value={payForm.payment_method} options={['Transfer Bank', 'Virtual Account', 'Tunai', 'Langsung ke Mitra']} onChange={(v) => setPayForm({ ...payForm, payment_method: v })} />
          <SelectField label="Penerima" value={payForm.payment_recipient} options={['Sekolah', 'Pengemudi/Mitra']} onChange={(v) => setPayForm({ ...payForm, payment_recipient: v })} />
          <InputField label="Nomor Referensi" value={payForm.reference_number || ''} onChange={(v) => setPayForm({ ...payForm, reference_number: v })} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayModal(false)} className="px-4 py-2 border border-slate-200 rounded-lg">Batal</button>
            <button type="submit" className="px-4 py-2 bg-[#1755CE] text-white font-semibold rounded-lg">Simpan Pembayaran</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
