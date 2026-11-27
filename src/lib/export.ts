import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { apiFetch } from './api';
import { formatDateTimeID } from './format';

export interface ExportColumn<T> {
  header: string;
  accessor: (row: T) => string | number;
}

function logExport(module: string, format: string, description: string) {
  apiFetch('/api/audit/export', {
    method: 'POST',
    body: JSON.stringify({ module, format, description }),
  }).catch(() => {});
}

export function exportToExcel<T>(params: {
  filename: string;
  sheetName: string;
  columns: ExportColumn<T>[];
  rows: T[];
  module: string;
}) {
  const data = [
    params.columns.map((c) => c.header),
    ...params.rows.map((r) => params.columns.map((c) => c.accessor(r))),
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, params.sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${params.filename}.xlsx`);
  logExport(params.module, 'EXCEL', `Export ${params.rows.length} baris (${params.filename})`);
}

export function exportToPDF<T>(params: {
  filename: string;
  title: string;
  period?: string;
  printedBy: string;
  columns: ExportColumn<T>[];
  rows: T[];
  orientation?: 'portrait' | 'landscape';
  summaryLine?: string;
  module: string;
}) {
  const orientation = params.orientation || (params.columns.length > 7 ? 'landscape' : 'portrait');
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });

  const pageWidth = doc.internal.pageSize.getWidth();

  // Header brand bar
  doc.setFillColor(20, 43, 74); // #142B4A Dark Navy
  doc.rect(0, 0, pageWidth, 22, 'F');
  doc.setFillColor(231, 190, 85); // #E7BE55 Gold accent thin bar
  doc.rect(0, 22, pageWidth, 1.2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('STAR — Student Transportation & Assisted Rides', 14, 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Lazuardi General Affairs · Safe Rides, Brighter Futures', 14, 16);

  doc.setTextColor(20, 43, 74);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(params.title, 14, 31);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(80, 95, 115);
  const metaParts = [
    params.period ? `Periode: ${params.period}` : null,
    `Dicetak: ${formatDateTimeID(new Date().toISOString())}`,
    `Pencetak: ${params.printedBy}`,
  ].filter(Boolean);
  doc.text(metaParts.join('  ·  '), 14, 36.5);

  let startY = 41;
  if (params.summaryLine) {
    doc.setFontSize(8.5);
    doc.setTextColor(23, 85, 206);
    doc.text(params.summaryLine, 14, 41.5);
    startY = 46;
  }

  autoTable(doc, {
    startY,
    head: [params.columns.map((c) => c.header)],
    body: params.rows.map((r) => params.columns.map((c) => String(c.accessor(r) ?? ''))),
    styles: { fontSize: 7.5, cellPadding: 2, textColor: [20, 43, 74] },
    headStyles: { fillColor: [23, 85, 206], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 247, 250] },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(7.5);
      doc.setTextColor(120, 130, 145);
      doc.text(
        `Halaman ${data.pageNumber} dari ${pageCount}`,
        pageWidth - 35,
        doc.internal.pageSize.getHeight() - 8
      );
      doc.text(
        'Dokumen Internal General Affairs Lazuardi — Rahasia Operasional',
        14,
        doc.internal.pageSize.getHeight() - 8
      );
    },
  });

  doc.save(`${params.filename}.pdf`);
  logExport(params.module, 'PDF', `Export PDF ${params.rows.length} baris (${params.filename})`);
}

/**
 * Exports monthly attendance matrix resembling the operational Excel format.
 */
export function exportMonthlyMatrixExcel(params: {
  period: string;
  daysInMonth: number;
  rows: Array<{
    no: number;
    school_student_id: string;
    full_name: string;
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
  }>;
  includeTariff: boolean;
}) {
  const headerTop: string[] = [
    'No', 'ID Siswa', 'Nama Siswa', 'Kelas', 'Panggilan', 'Layanan', 'Pengemudi', 'Kode Mobil',
  ];
  if (params.includeTariff) headerTop.push('Tarif');
  for (let d = 1; d <= params.daysInMonth; d++) {
    headerTop.push(`${d} (B)`, `${d} (P)`);
  }
  headerTop.push('Total B', 'Total P', 'Total Perjalanan', 'Kondisi', 'Catatan');

  const body = params.rows.map((r) => {
    const line: (string | number)[] = [
      r.no, r.school_student_id, r.full_name, r.class_name, r.nickname,
      r.service_code, r.driver_label, r.vehicle_label,
    ];
    if (params.includeTariff) line.push(r.tariff_amount ?? 0);
    for (let d = 1; d <= params.daysInMonth; d++) {
      line.push(r.days[d]?.B ?? '', r.days[d]?.P ?? '');
    }
    line.push(r.total_b, r.total_p, r.total_trips, r.condition, r.notes || '');
    return line;
  });

  const ws = XLSX.utils.aoa_to_sheet([headerTop, ...body]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `Rekap ${params.period}`);
  XLSX.writeFile(wb, `STAR_Rekap_Absensi_${params.period}.xlsx`);
  logExport('monthly_attendance', 'EXCEL', `Export rekap absensi bulanan ${params.period}`);
}
