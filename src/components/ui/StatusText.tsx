import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, MinusCircle, XCircle } from 'lucide-react';

interface StatusTextProps {
  status: string;
}

/**
 * Unboxed semantic status indicator following zero-pill discipline
 * and pairing explicit text labels with color + icon (never hue alone).
 */
export const StatusText: React.FC<StatusTextProps> = ({ status }) => {
  const s = (status || '-').trim();
  const lower = s.toLowerCase();

  if (
    ['aktif', 'selesai', 'lunas', 'final', 'lengkap', 'layak', 'terkonfirmasi', 'terverifikasi', 'berhasil', 'baik', 'disubmit', 'diterapkan', 'operasional'].includes(lower)
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#16A34A] whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{s}</span>
      </span>
    );
  }

  if (
    ['terkendala', 'kritis', 'gagal', 'gagal kritis', 'tidak layak', 'tidak baik', 'eskalasi', 'belum dibayar', 'dibatalkan', 'ditolak', 'berhenti', 'nonaktif', 'off'].includes(lower)
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#DC2626] whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{s}</span>
      </span>
    );
  }

  if (
    ['maintenance', 'cuti', 'pengganti', 'draft', 'perlu verifikasi', 'perlu koreksi', 'dalam perjalanan', 'dalam penanganan', 'dalam perbaikan', 'menunggu penanganan', 'dibayar sebagian', 'sebagian', 'sedang', 'tinggi', 'izin', 'sakit', 'koreksi'].includes(lower)
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D97706] whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>{s}</span>
      </span>
    );
  }

  if (['belum dimulai', 'menunggu', 'diajukan', 'belum diisi'].includes(lower)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{s}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
      <MinusCircle className="w-3.5 h-3.5 shrink-0" />
      <span>{s}</span>
    </span>
  );
};
