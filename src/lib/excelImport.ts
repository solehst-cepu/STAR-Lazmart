import * as XLSX from 'xlsx';
import { getDaysInMonth } from './format';

export interface ParsedExcelRow {
  rowIndex: number;
  classification: 'student' | 'subtotal' | 'group_header' | 'blank';
  schoolStudentId: string;
  fullName: string;
  schoolUnit: 'TK' | 'SD' | 'SMP';
  className: string;
  nickname: string;
  address: string;
  phone: string;
  startDate: string;
  serviceCode: string;
  driverName: string;
  vehicleCode: string;
  tariffRaw: string;
  formulaWarnings: string[];
  anomalies: string[];
  attendanceEntries: Array<{
    date: string;
    direction: 'B' | 'P';
    status: string;
  }>;
  totalBExcel: string;
  totalPExcel: string;
  totalTripsExcel: string;
  conditionExcel: string;
  totalBillExcel: string;
  feeExcel: string;
  notes: string;
}

export interface ExcelWorkbookAnalysis {
  fileName: string;
  sheetNames: string[];
  selectedSheet: string;
  headerRowIndex: number;
  detectedHeaders: string[];
  mergedCellCount: number;
  columnMapping: Record<string, number>;
  rows: ParsedExcelRow[];
  formulaPatternsDetected: string[];
  anomaliesSummary: {
    subtotalRows: number;
    groupHeaders: number;
    blankRows: number;
    missingOrNewIds: number;
    formulaErrors: number;
    offVehicles: number;
    specialServiceCodes: number;
    duplicateNames: string[];
  };
}

function normalizePhone(val: unknown): string {
  if (val === null || val === undefined) return '';
  let s = String(val).trim();
  if (!s) return '';
  // Recover leading zero if Excel stored numeric Indonesian phone like 812...
  if (/^8\d{8,12}$/.test(s)) s = `0${s}`;
  return s.replace(/[^\d+]/g, '');
}

function parseExcelDate(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && val > 20000 && val < 70000) {
    const dt = XLSX.SSF.parse_date_code(val);
    if (dt) {
      return `${dt.y}-${String(dt.m).padStart(2, '0')}-${String(dt.d).padStart(2, '0')}`;
    }
  }
  const s = String(val).trim();
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmy) {
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yr}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  return '';
}

function inferSchoolUnit(classStr: string): 'TK' | 'SD' | 'SMP' {
  const up = classStr.toUpperCase();
  if (up.includes('TK') || up.includes('KB') || up.includes('PLAYGROUP')) return 'TK';
  if (up.includes('SMP') || /^[789]\b/.test(up) || /\b(7|8|9)[A-Z]?\b/.test(up)) return 'SMP';
  return 'SD';
}

function mapAttendanceSymbol(val: unknown): string {
  const s = String(val ?? '').trim().toUpperCase();
  if (!s) return 'Kosong';
  if (s === '1' || s === 'H' || s === 'Y' || s === 'YA' || s === 'V' || s === '✓') {
    return 'Menggunakan layanan';
  }
  if (s === '0' || s === 'T' || s === 'TIDAK' || s === 'X') {
    return 'Tidak menggunakan layanan';
  }
  if (s === 'I' || s === 'IZIN') return 'Izin';
  if (s === 'S' || s === 'SAKIT') return 'Sakit';
  if (s === '-') return 'Tidak dijadwalkan';
  return 'Menggunakan layanan';
}

export function analyzeExcelSheet(
  workbook: XLSX.WorkBook,
  fileName: string,
  sheetName: string,
  targetYear: number,
  targetMonth: number,
  customMapping?: Record<string, number>
): ExcelWorkbookAnalysis {
  const sheet = workbook.Sheets[sheetName];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: '',
  });
  const mergedCellCount = sheet['!merges']?.length || 0;

  // Detect header row dynamically by searching for "Nama" / "ID" / "Pengemudi" keywords
  let headerRowIndex = 0;
  for (let i = 0; i < Math.min(12, aoa.length); i++) {
    const rowText = (aoa[i] || []).map((c) => String(c || '').toLowerCase()).join(' ');
    if (rowText.includes('nama') && (rowText.includes('id') || rowText.includes('pengemudi') || rowText.includes('mobil'))) {
      headerRowIndex = i;
      break;
    }
  }

  const headerRow = (aoa[headerRowIndex] || []).map((c) => String(c ?? '').trim());
  const subHeaderRow = (aoa[headerRowIndex + 1] || []).map((c) => String(c ?? '').trim());

  // Default column mapping based on header text or standard A..CJ reference
  const findCol = (keywords: string[], fallbackIdx: number): number => {
    const idx = headerRow.findIndex((h) => keywords.some((k) => h.toLowerCase().includes(k)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const columnMapping: Record<string, number> = customMapping || {
    no: findCol(['no'], 0),
    schoolStudentId: findCol(['id siswa', 'nis', 'id'], 1),
    fullName: findCol(['nama siswa', 'nama lengkap', 'nama'], 2),
    classInfo: findCol(['kelas', 'jenjang'], 3),
    classDetail: 4,
    nickname: findCol(['panggilan'], 5),
    address: findCol(['alamat'], 6),
    phone: findCol(['telp', 'telepon', 'hp', 'wa'], 7),
    startDate: findCol(['mulai', 'tgl mulai'], 8),
    serviceCode: findCol(['layanan', 'bp'], 9),
    driverName: findCol(['pengemudi', 'driver', 'supir'], 10),
    vehicleCode: findCol(['mobil', 'kendaraan', 'kode'], 11),
    tariff: findCol(['tarif'], 12),
    attendanceStart: 13, // Column N (index 13) onwards for 1..31 B/P pairs
    totalB: findCol(['total b'], 75),
    totalP: findCol(['total p'], 76),
    totalTrips: findCol(['total perjalanan'], 77),
    condition: findCol(['kondisi'], 78),
    totalBill: findCol(['tagihan'], 79),
    feeLazuardi: findCol(['fee'], 81),
    notes: findCol(['keterangan'], 82),
  };

  const daysInTargetMonth = getDaysInMonth(targetYear, targetMonth);
  const periodPrefix = `${targetYear}-${String(targetMonth).padStart(2, '0')}`;

  // Inspect formulas on sheet for billing/fee confirmation warnings
  const formulaPatternsDetected = new Set<string>();
  for (const [addr, cell] of Object.entries(sheet)) {
    if (addr.startsWith('!') || !cell || typeof cell !== 'object') continue;
    const formula = (cell as XLSX.CellObject).f;
    if (formula) {
      if (formula.includes('0.75') || formula.includes('75%')) formulaPatternsDetected.add('Formula persentase 75% terdeteksi');
      if (formula.includes('0.6') || formula.includes('60%')) formulaPatternsDetected.add('Formula bertingkat 60% terdeteksi');
      if (formula.includes('0.3') || formula.includes('30%')) formulaPatternsDetected.add('Formula 30% (perlu konfirmasi apakah tarif bertingkat atau Fee Lazuardi)');
      if (formula.includes('#REF!')) formulaPatternsDetected.add('Terdapat referensi formula #REF!');
    }
  }

  // Start reading data rows after header + optional B/P subheader row
  const hasSubHeaderBP = subHeaderRow.some((s) => s.toUpperCase() === 'B' || s.toUpperCase() === 'P');
  const dataStartIdx = headerRowIndex + (hasSubHeaderBP ? 2 : 1);

  const parsedRows: ParsedExcelRow[] = [];
  const nameCounts = new Map<string, number>();
  let subtotalRows = 0, groupHeaders = 0, blankRows = 0, missingOrNewIds = 0, formulaErrors = 0, offVehicles = 0, specialServiceCodes = 0;

  for (let rIdx = dataStartIdx; rIdx < aoa.length; rIdx++) {
    const raw = aoa[rIdx] || [];
    const nonEmpty = raw.some((c) => String(c ?? '').trim() !== '');
    if (!nonEmpty) {
      blankRows++;
      continue;
    }

    const fullName = String(raw[columnMapping.fullName] ?? '').trim();
    const firstCol = String(raw[columnMapping.no] ?? '').trim();
    const rowTextLower = `${firstCol} ${fullName}`.toLowerCase();

    let classification: ParsedExcelRow['classification'] = 'student';
    if (
      rowTextLower.includes('total') ||
      rowTextLower.includes('jumlah') ||
      rowTextLower.includes('subtotal')
    ) {
      classification = 'subtotal';
      subtotalRows++;
    } else if (!fullName && firstCol) {
      classification = 'group_header';
      groupHeaders++;
    } else if (!fullName) {
      classification = 'blank';
      blankRows++;
    }

    if (classification === 'blank') continue;

    const schoolStudentId = String(raw[columnMapping.schoolStudentId] ?? '').trim();
    const c1 = String(raw[columnMapping.classInfo] ?? '').trim();
    const c2 = String(raw[columnMapping.classDetail] ?? '').trim();
    const className = [c1, c2].filter(Boolean).join(' ');
    const vehicleRaw = String(raw[columnMapping.vehicleCode] ?? '').trim();
    const serviceCode = String(raw[columnMapping.serviceCode] ?? '').trim().toUpperCase();

    const formulaWarnings: string[] = [];
    const anomalies: string[] = [];

    for (const cellVal of raw) {
      const str = String(cellVal ?? '');
      if (/#REF!|#VALUE!|#NAME\?|#DIV\/0!|#N\/A/i.test(str)) {
        formulaWarnings.push(`Error formula (${str.trim()})`);
      }
    }
    if (formulaWarnings.length > 0) formulaErrors++;

    if (classification === 'student') {
      if (!schoolStudentId || schoolStudentId.toLowerCase() === 'new') {
        missingOrNewIds++;
        anomalies.push('ID siswa kosong/New (akan dibuat Temporary ID)');
      }
      if (/\boff\b/i.test(vehicleRaw)) {
        offVehicles++;
        anomalies.push('Kode kendaraan mengandung status OFF');
      }
      if (serviceCode === 'B+' || serviceCode === 'P+') {
        specialServiceCodes++;
        anomalies.push(`Layanan khusus ${serviceCode} perlu konfirmasi aturan`);
      }
      const key = fullName.toLowerCase();
      nameCounts.set(key, (nameCounts.get(key) || 0) + 1);
    }

    const attendanceEntries: ParsedExcelRow['attendanceEntries'] = [];
    if (classification === 'student') {
      for (let d = 1; d <= daysInTargetMonth; d++) {
        const colB = columnMapping.attendanceStart + (d - 1) * 2;
        const colP = colB + 1;
        const statusB = mapAttendanceSymbol(raw[colB]);
        const statusP = mapAttendanceSymbol(raw[colP]);
        const dateStr = `${periodPrefix}-${String(d).padStart(2, '0')}`;
        if (statusB !== 'Kosong') {
          attendanceEntries.push({ date: dateStr, direction: 'B', status: statusB });
        }
        if (statusP !== 'Kosong') {
          attendanceEntries.push({ date: dateStr, direction: 'P', status: statusP });
        }
      }
    }

    parsedRows.push({
      rowIndex: rIdx + 1,
      classification,
      schoolStudentId,
      fullName: fullName || firstCol,
      schoolUnit: inferSchoolUnit(className),
      className,
      nickname: String(raw[columnMapping.nickname] ?? '').trim() || (fullName ? fullName.split(' ')[0] : ''),
      address: String(raw[columnMapping.address] ?? '').trim(),
      phone: normalizePhone(raw[columnMapping.phone]),
      startDate: parseExcelDate(raw[columnMapping.startDate]),
      serviceCode: serviceCode || 'BP',
      driverName: String(raw[columnMapping.driverName] ?? '').trim(),
      vehicleCode: vehicleRaw.replace(/\s+/g, ' ').trim(),
      tariffRaw: String(raw[columnMapping.tariff] ?? '').trim(),
      formulaWarnings,
      anomalies,
      attendanceEntries,
      totalBExcel: String(raw[columnMapping.totalB] ?? ''),
      totalPExcel: String(raw[columnMapping.totalP] ?? ''),
      totalTripsExcel: String(raw[columnMapping.totalTrips] ?? ''),
      conditionExcel: String(raw[columnMapping.condition] ?? ''),
      totalBillExcel: String(raw[columnMapping.totalBill] ?? ''),
      feeExcel: String(raw[columnMapping.feeLazuardi] ?? ''),
      notes: String(raw[columnMapping.notes] ?? '').trim(),
    });
  }

  const duplicateNames = Array.from(nameCounts.entries())
    .filter(([, count]) => count > 1)
    .map(([name]) => name);

  return {
    fileName,
    sheetNames: workbook.SheetNames,
    selectedSheet: sheetName,
    headerRowIndex: headerRowIndex + 1,
    detectedHeaders: headerRow,
    mergedCellCount,
    columnMapping,
    rows: parsedRows,
    formulaPatternsDetected: Array.from(formulaPatternsDetected),
    anomaliesSummary: {
      subtotalRows,
      groupHeaders,
      blankRows,
      missingOrNewIds,
      formulaErrors,
      offVehicles,
      specialServiceCodes,
      duplicateNames,
    },
  };
}

/**
 * Generates a fictional sample Excel file matching the RESOURCES DATA ANTARA JEMPUT.xlsx structure
 * so administrators can inspect or test the 12-step Import Wizard safely.
 */
export function downloadSampleOperationalExcel() {
  const row1 = [
    'No', 'ID Siswa', 'Nama Siswa', 'Jenjang', 'Kelas', 'Nama Panggilan', 'Alamat', 'Telepon/HP',
    'Tanggal Mulai', 'Layanan', 'Pengemudi', 'Kode Mobil', 'Tarif',
    ...Array.from({ length: 31 }, (_, i) => [`Tgl ${i + 1}`, '']).flat(),
    'Total B', 'Total P', 'Total Perjalanan', 'Kondisi BP/B/P', 'Total Tagihan Siswa', 'Check', 'Fee Lazuardi', 'Keterangan',
  ];
  const row2 = [
    '', '', '', '', '', '', '', '', '', '', '', '', '',
    ...Array.from({ length: 31 }, () => ['B', 'P']).flat(),
    '', '', '', '', '', '', '', '',
  ];
  const sampleStudent1 = [
    1, '2026-SD-901', 'Zayd Pratama (Contoh Fiktif)', 'SD', '4 Ibnu Khaldun', 'Zayd',
    'Jl. Contoh Cinere No. 10', '081200009901', '2026-07-14', 'BP', 'Pak Budi', 'L1', 950000,
    ...Array.from({ length: 31 }, (_, i) => (i < 20 ? [1, 1] : ['', ''])).flat(),
    20, 20, 40, 'BP', 950000, 'OK', '', 'Contoh baris normal',
  ];
  const sampleStudent2 = [
    2, 'New', 'Nadia Salsabila (Contoh Fiktif)', 'TK', 'TK B', 'Nadia',
    'Jl. Contoh Depok No. 22', '081300009902', '2026-11-02', 'B+', 'Pak Slamet', 'K1 OFF', 1150000,
    ...Array.from({ length: 31 }, (_, i) => (i < 10 ? [1, ''] : ['', ''])).flat(),
    10, 0, 10, 'B+', 862500, '75%', '', 'Contoh ID New + Mobil OFF + Layanan B+',
  ];
  const subtotalRow = [
    '', 'TOTAL', 'Subtotal Contoh', '', '', '', '', '', '', '', '', '', '',
    ...Array(62).fill(''),
    30, 20, 50, '', 1812500, '', '', 'Baris subtotal otomatis dilewati saat import',
  ];

  const ws = XLSX.utils.aoa_to_sheet([row1, row2, sampleStudent1, sampleStudent2, subtotalRow]);
  ws['!merges'] = Array.from({ length: 31 }, (_, i) => ({
    s: { r: 0, c: 13 + i * 2 },
    e: { r: 0, c: 14 + i * 2 },
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'November 2026');
  XLSX.writeFile(wb, 'CONTOH_STRUKTUR_ANTAR_JEMPUT_STAR.xlsx');
}
