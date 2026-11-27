import { Router, Response } from 'express';
import {
  generateId,
  nowIsoJakarta,
  todayJakartaDate,
} from '../auth/crypto';
import {
  AuthenticatedRequest,
  getUserScope,
  requireAuth,
  requirePermission,
} from '../auth/middleware';
import { db } from '../sheets/store';

export const apiRouter = Router();

apiRouter.use(requireAuth);

function daysUntil(dateStr: string, refDateStr: string): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`).getTime();
  const ref = new Date(`${refDateStr.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(target) || Number.isNaN(ref)) return null;
  return Math.ceil((target - ref) / 86_400_000);
}

// ============================================================================
// BOOTSTRAP CONTEXT (Single batch read for UI state)
// ============================================================================
apiRouter.get('/bootstrap', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const tables = await db.readTables([
      'SETTINGS',
      'NOTIFICATIONS',
      'ROLE_PERMISSIONS',
      'SERVICE_TYPES',
      'AREAS',
      'VEHICLES',
      'DRIVERS',
      'ASSISTANTS',
      'ROUTES',
    ]);
    const settings: Record<string, string> = {};
    for (const s of tables.SETTINGS || []) settings[s.setting_key] = s.setting_value;

    const notifications = (tables.NOTIFICATIONS || []).filter(
      (n) =>
        n.recipient_user_id === user.user_id ||
        (n.recipient_user_id === 'ALL_ADMIN' &&
          (user.role === 'super_admin' || user.role === 'admin_ga' || user.role === 'finance'))
    );

    const perms: Record<string, Record<string, boolean>> = {};
    for (const p of tables.ROLE_PERMISSIONS || []) {
      if (p.role === user.role && p.status === 'Aktif') {
        perms[p.module] = {
          read: user.role === 'super_admin' || p.can_read === 'true',
          create: user.role === 'super_admin' || p.can_create === 'true',
          update: user.role === 'super_admin' || p.can_update === 'true',
          delete: user.role === 'super_admin' || p.can_delete === 'true',
          export: user.role === 'super_admin' || p.can_export === 'true',
        };
      }
    }

    const scope = await getUserScope(user);
    const vehicles = scope.restricted
      ? (tables.VEHICLES || []).filter((v) => scope.vehicleIds.has(v.vehicle_id))
      : tables.VEHICLES || [];
    const routes = scope.restricted
      ? (tables.ROUTES || []).filter(
          (r) =>
            (user.driver_id && r.driver_id === user.driver_id) ||
            (user.assistant_id && r.assistant_id === user.assistant_id)
        )
      : tables.ROUTES || [];

    return res.json({
      mode: db.getMode(),
      settings,
      notifications,
      permissions: perms,
      lookups: {
        serviceTypes: tables.SERVICE_TYPES || [],
        areas: tables.AREAS || [],
        vehicles,
        drivers: scope.restricted
          ? (tables.DRIVERS || []).filter((d) => scope.driverIds.has(d.driver_id))
          : tables.DRIVERS || [],
        assistants: tables.ASSISTANTS || [],
        routes,
      },
    });
  } catch {
    return res.status(500).json({ error: 'Gagal memuat data awal portal STAR.' });
  }
});

// ============================================================================
// DASHBOARD OVERVIEW & EXECUTIVE KPIs
// ============================================================================
apiRouter.get('/dashboard', requirePermission('dashboard', 'can_read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const today = todayJakartaDate();
    const { schoolUnit, areaId, vehicleId, driverId, month, year } = req.query as Record<string, string>;
    const activePeriod = year && month ? `${year}-${month.padStart(2, '0')}` : today.slice(0, 7);

    const tables = await db.readTables([
      'STUDENTS', 'VEHICLES', 'DRIVERS', 'ASSISTANTS', 'ASSIGNMENTS',
      'SERVICE_TYPES', 'AREAS', 'DAILY_TRIPS', 'DAILY_ATTENDANCE',
      'SAFETY_CHECKLIST_RESULTS', 'SAFETY_CHECKLIST_TEMPLATES', 'STUDENT_HANDOVERS',
      'INCIDENTS', 'INVOICES', 'PAYMENTS', 'LAZUARDI_FEES', 'SETTINGS', 'ROLE_PERMISSIONS'
    ]);

    const scope = await getUserScope(user);
    const serviceCodeById = new Map((tables.SERVICE_TYPES || []).map((s) => [s.service_id, s.service_code]));
    const areaNameById = new Map((tables.AREAS || []).map((a) => [a.area_id, a.area_name]));

    let students = tables.STUDENTS || [];
    if (scope.restricted) {
      students = students.filter((s) => scope.studentIds.has(s.student_id));
    }
    if (schoolUnit && schoolUnit !== 'Semua') students = students.filter((s) => s.school_unit === schoolUnit);
    if (areaId && areaId !== 'Semua') students = students.filter((s) => s.area_id === areaId);

    const studentSet = new Set(students.map((s) => s.student_id));
    let assignments = (tables.ASSIGNMENTS || []).filter((a) => a.status !== 'Nonaktif' && studentSet.has(a.student_id));
    if (vehicleId && vehicleId !== 'Semua') {
      assignments = assignments.filter((a) => a.vehicle_id === vehicleId);
      const vStudents = new Set(assignments.map((a) => a.student_id));
      students = students.filter((s) => vStudents.has(s.student_id));
    }
    if (driverId && driverId !== 'Semua') {
      assignments = assignments.filter((a) => a.driver_id === driverId);
      const dStudents = new Set(assignments.map((a) => a.student_id));
      students = students.filter((s) => dStudents.has(s.student_id));
    }

    const activeStudents = students.filter((s) => s.status === 'Aktif');
    const newThisMonth = students.filter((s) => s.start_date && s.start_date.startsWith(activePeriod)).length;
    const stoppedThisMonth = students.filter((s) => s.end_date && s.end_date.startsWith(activePeriod)).length;

    const studentServiceMap = new Map<string, Set<string>>();
    for (const a of assignments) {
      const code = serviceCodeById.get(a.service_id) || 'BP';
      if (!studentServiceMap.has(a.student_id)) studentServiceMap.set(a.student_id, new Set());
      studentServiceMap.get(a.student_id)!.add(code);
    }

    let bpCount = 0, bCount = 0, pCount = 0, specialCount = 0;
    for (const s of activeStudents) {
      const codes = studentServiceMap.get(s.student_id);
      if (!codes || codes.size === 0) continue;
      if (codes.has('B+') || codes.has('P+')) specialCount++;
      else if (codes.has('BP') || (codes.has('B') && codes.has('P'))) bpCount++;
      else if (codes.has('B')) bCount++;
      else if (codes.has('P')) pCount++;
    }

    const vehicles = scope.restricted
      ? (tables.VEHICLES || []).filter((v) => scope.vehicleIds.has(v.vehicle_id))
      : tables.VEHICLES || [];
    const activeVehicles = vehicles.filter((v) => v.status === 'Aktif');
    const totalCapacity = activeVehicles.reduce((acc, v) => acc + (Number(v.capacity) || 0), 0);
    const assignedUniqueToActiveVehicles = new Set(
      assignments
        .filter((a) => activeVehicles.some((v) => v.vehicle_id === a.vehicle_id))
        .map((a) => a.student_id)
    ).size;

    const todayTrips = (tables.DAILY_TRIPS || []).filter(
      (t) => t.date === today && (!scope.restricted || scope.vehicleIds.has(t.vehicle_id))
    );
    const todayAttendance = (tables.DAILY_ATTENDANCE || []).filter(
      (a) => a.date === today && (!scope.restricted || scope.studentIds.has(a.student_id))
    );

    const activeTemplates = (tables.SAFETY_CHECKLIST_TEMPLATES || []).filter((t) => t.status === 'Aktif');
    const criticalIds = new Set(activeTemplates.filter((t) => t.is_critical === 'true').map((t) => t.template_id));
    const todayTripIds = new Set(todayTrips.map((t) => t.trip_id));
    const todayChecklistResults = (tables.SAFETY_CHECKLIST_RESULTS || []).filter((r) => todayTripIds.has(r.trip_id));
    const tripsWithChecklist = new Set(todayChecklistResults.map((r) => r.trip_id));
    const checklistMissing = todayTrips.filter((t) => !tripsWithChecklist.has(t.trip_id)).length;
    const checklistFailed = todayChecklistResults.filter(
      (r) => criticalIds.has(r.template_id) && r.result === 'Tidak baik'
    ).length;

    const alertDays = Number((tables.SETTINGS || []).find((s) => s.setting_key === 'driver_license_alert_days')?.setting_value || 30);
    const expiringDocs = vehicles.filter((v) => {
      const stnkDays = daysUntil(v.registration_expiry, today);
      const kirDays = daysUntil(v.inspection_expiry, today);
      return (stnkDays !== null && stnkDays <= alertDays) || (kirDays !== null && kirDays <= alertDays);
    }).length;
    const expiringLicenses = (tables.DRIVERS || []).filter((d) => {
      if (scope.restricted && !scope.driverIds.has(d.driver_id)) return false;
      const dDays = daysUntil(d.license_expiry, today);
      return dDays !== null && dDays <= alertDays;
    }).length;

    const activeIncidents = (tables.INCIDENTS || []).filter(
      (i) => i.status !== 'Selesai' && (!scope.restricted || scope.vehicleIds.has(i.vehicle_id))
    );

    // Check whether user can view financial summary
    const canViewFinance =
      user.role === 'super_admin' ||
      user.role === 'finance' ||
      user.role === 'manajemen' ||
      (tables.ROLE_PERMISSIONS || []).some(
        (p) => p.role === user.role && p.module === 'invoices' && p.can_read === 'true'
      );

    let financeSummary: Record<string, number> | null = null;
    if (canViewFinance) {
      const periodInvoices = (tables.INVOICES || []).filter((inv) => inv.billing_period === activePeriod && inv.status !== 'Dibatalkan');
      const invoiceIds = new Set(periodInvoices.map((i) => i.invoice_id));
      const periodPayments = (tables.PAYMENTS || []).filter((p) => invoiceIds.has(p.invoice_id));
      const periodFees = (tables.LAZUARDI_FEES || []).filter((f) => f.billing_period === activePeriod);

      const totalBilled = periodInvoices.reduce((s, i) => s + (Number(i.total_amount) || 0), 0);
      const totalPaid = periodPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const totalAdjustment = periodInvoices.reduce((s, i) => s + (Number(i.adjustment_amount) || 0), 0);
      const totalFee = periodFees.reduce((s, f) => s + (Number(f.fee_amount) || 0), 0);
      const totalPartnerNet = periodFees.reduce((s, f) => s + (Number(f.net_amount) || 0), 0);

      financeSummary = {
        totalBilled,
        totalPaid,
        totalUnpaid: Math.max(0, totalBilled - totalPaid),
        totalFee,
        totalAdjustment,
        totalPartnerNet,
      };
    }

    // Charts data derived strictly from database records
    const byUnit = ['TK', 'SD', 'SMP'].map((unit) => ({
      name: unit,
      value: activeStudents.filter((s) => s.school_unit === unit).length,
    }));

    const byService = [
      { name: 'BP', value: bpCount },
      { name: 'B', value: bCount },
      { name: 'P', value: pCount },
      { name: 'B+/P+', value: specialCount },
    ];

    const byVehicle = vehicles.map((v) => {
      const assignedB = new Set(assignments.filter((a) => a.vehicle_id === v.vehicle_id && a.direction === 'B').map((a) => a.student_id)).size;
      const assignedP = new Set(assignments.filter((a) => a.vehicle_id === v.vehicle_id && a.direction === 'P').map((a) => a.student_id)).size;
      const cap = Number(v.capacity) || 1;
      return {
        code: v.vehicle_code,
        berangkat: assignedB,
        pulang: assignedP,
        kapasitas: cap,
        okupansiPct: Math.round((Math.max(assignedB, assignedP) / cap) * 100),
      };
    });

    const areaCounts = new Map<string, number>();
    for (const s of activeStudents) {
      const label = areaNameById.get(s.area_id) || 'Lainnya';
      areaCounts.set(label, (areaCounts.get(label) || 0) + 1);
    }
    const byArea = Array.from(areaCounts.entries()).map(([name, value]) => ({ name, value }));

    // Monthly attendance trend (last 7 operational days with data or calendar dates)
    const attendanceDates = Array.from(new Set((tables.DAILY_ATTENDANCE || []).map((a) => a.date))).sort().slice(-7);
    const attendanceTrend = attendanceDates.map((dt) => {
      const rows = (tables.DAILY_ATTENDANCE || []).filter((a) => a.date === dt);
      return {
        date: dt.slice(5).split('-').reverse().join('/'),
        hadir: rows.filter((r) => r.attendance_status === 'Menggunakan layanan').length,
        tidakHadir: rows.filter((r) => ['Tidak menggunakan layanan', 'Izin', 'Sakit'].includes(r.attendance_status)).length,
      };
    });

    return res.json({
      period: activePeriod,
      participants: {
        totalActive: activeStudents.length,
        tk: activeStudents.filter((s) => s.school_unit === 'TK').length,
        sd: activeStudents.filter((s) => s.school_unit === 'SD').length,
        smp: activeStudents.filter((s) => s.school_unit === 'SMP').length,
        newThisMonth,
        stoppedThisMonth,
        bp: bpCount,
        b: bCount,
        p: pCount,
        special: specialCount,
      },
      fleet: {
        totalVehicles: vehicles.length,
        activeVehicles: activeVehicles.length,
        offVehicles: vehicles.filter((v) => v.status === 'Off').length,
        maintenanceVehicles: vehicles.filter((v) => v.status === 'Maintenance').length,
        replacementVehicles: vehicles.filter((v) => v.status === 'Pengganti').length,
        totalCapacity,
        occupancyPct: totalCapacity > 0 ? Math.round((assignedUniqueToActiveVehicles / totalCapacity) * 100) : null,
        activeDrivers: (tables.DRIVERS || []).filter((d) => d.status === 'Aktif').length,
        activeAssistants: (tables.ASSISTANTS || []).filter((a) => a.status === 'Aktif').length,
      },
      operations: {
        tripsToday: todayTrips.length,
        notStarted: todayTrips.filter((t) => t.status === 'Belum dimulai').length,
        inProgress: todayTrips.filter((t) => t.status === 'Dalam perjalanan').length,
        completed: todayTrips.filter((t) => t.status === 'Selesai').length,
        constrained: todayTrips.filter((t) => t.status === 'Terkendala').length,
        attendanceB: todayAttendance.filter((a) => a.direction === 'B' && a.attendance_status !== 'Belum diisi').length,
        attendanceP: todayAttendance.filter((a) => a.direction === 'P' && a.attendance_status !== 'Belum diisi').length,
        attendanceIncomplete: Math.max(0, assignments.length - todayAttendance.filter((a) => a.attendance_status !== 'Belum diisi').length),
      },
      safety: {
        checklistMissing,
        checklistFailed,
        handoverUnconfirmed: (tables.STUDENT_HANDOVERS || []).filter((h) => h.handover_status !== 'Terkonfirmasi').length,
        activeIncidents: activeIncidents.length,
        criticalIncidents: activeIncidents.filter((i) => i.priority === 'Kritis').length,
        expiringVehicleDocs: expiringDocs,
        expiringDriverLicenses: expiringLicenses,
      },
      finance: financeSummary,
      charts: {
        byUnit,
        byService,
        byVehicle,
        byArea,
        attendanceTrend,
      },
    });
  } catch {
    return res.status(500).json({ error: 'Gagal memuat ringkasan dashboard.' });
  }
});

// ============================================================================
// DAILY MONITORING
// ============================================================================
apiRouter.get('/monitoring', requirePermission('monitoring', 'can_read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const date = (req.query.date as string) || todayJakartaDate();
    const tables = await db.readTables([
      'VEHICLES', 'DRIVERS', 'ASSISTANTS', 'ROUTES', 'ASSIGNMENTS',
      'DAILY_TRIPS', 'DAILY_ATTENDANCE', 'STUDENT_RIDE_EVENTS',
      'SAFETY_CHECKLIST_RESULTS', 'SAFETY_CHECKLIST_TEMPLATES', 'INCIDENTS'
    ]);

    const driverMap = new Map((tables.DRIVERS || []).map((d) => [d.driver_id, d]));
    const astMap = new Map((tables.ASSISTANTS || []).map((a) => [a.assistant_id, a]));
    const routeMap = new Map((tables.ROUTES || []).map((r) => [r.route_id, r]));
    const criticalIds = new Set((tables.SAFETY_CHECKLIST_TEMPLATES || []).filter((t) => t.is_critical === 'true').map((t) => t.template_id));

    const items = (tables.VEHICLES || []).map((v) => {
      const vTrips = (tables.DAILY_TRIPS || []).filter((t) => t.date === date && t.vehicle_id === v.vehicle_id);
      const vAssignments = (tables.ASSIGNMENTS || []).filter((a) => a.vehicle_id === v.vehicle_id && a.status !== 'Nonaktif');
      const vAttendance = (tables.DAILY_ATTENDANCE || []).filter((a) => a.date === date && a.vehicle_id === v.vehicle_id);
      const tripIds = new Set(vTrips.map((t) => t.trip_id));
      const events = (tables.STUDENT_RIDE_EVENTS || []).filter((e) => tripIds.has(e.trip_id));
      const checks = (tables.SAFETY_CHECKLIST_RESULTS || []).filter((c) => tripIds.has(c.trip_id));
      const vIncidents = (tables.INCIDENTS || []).filter((i) => i.incident_date === date && i.vehicle_id === v.vehicle_id && i.status !== 'Selesai');

      const latestTrip = vTrips[0];
      const driver = driverMap.get(latestTrip?.driver_id || v.primary_driver_id || '');
      const assistant = astMap.get(latestTrip?.assistant_id || v.assistant_id || '');
      const route = routeMap.get(latestTrip?.route_id || '');

      let checklistStatus: 'Belum dilakukan' | 'Lengkap' | 'Gagal Kritis' = 'Belum dilakukan';
      if (checks.length > 0) {
        checklistStatus = checks.some((c) => criticalIds.has(c.template_id) && c.result === 'Tidak baik')
          ? 'Gagal Kritis'
          : 'Lengkap';
      }

      const lastUpdate =
        vAttendance.map((a) => a.recorded_at).sort().pop() ||
        latestTrip?.completed_at ||
        latestTrip?.started_at ||
        '';

      return {
        vehicle_id: v.vehicle_id,
        vehicle_code: v.vehicle_code,
        plate_number: v.plate_number,
        vehicle_status: v.status,
        capacity: Number(v.capacity) || 0,
        driver_name: driver?.full_name || '-',
        assistant_name: assistant?.full_name || '-',
        route_name: route?.route_name || '-',
        trips: vTrips,
        scheduledCount: vAssignments.length,
        usingServiceCount: vAttendance.filter((a) => a.attendance_status === 'Menggunakan layanan').length,
        notUsingCount: vAttendance.filter((a) => ['Tidak menggunakan layanan', 'Izin', 'Sakit'].includes(a.attendance_status)).length,
        unfilledCount: Math.max(0, vAssignments.length - vAttendance.filter((a) => a.attendance_status !== 'Belum diisi').length),
        boardedCount: events.filter((e) => e.event_type === 'Naik').length,
        alightedCount: events.filter((e) => e.event_type === 'Turun').length,
        checklistStatus,
        tripStatus: latestTrip?.status || 'Belum dijadwalkan',
        lastUpdate,
        activeIncidents: vIncidents.length,
        incidentNotes: vIncidents.map((i) => i.category).join(', '),
      };
    });

    return res.json({ date, items });
  } catch {
    return res.status(500).json({ error: 'Gagal memuat data monitoring harian.' });
  }
});

// ============================================================================
// EXECUTIVE DASHBOARD
// ============================================================================
apiRouter.get('/executive', requirePermission('executive', 'can_read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const today = todayJakartaDate();
    const period = (req.query.period as string) || today.slice(0, 7);
    const tables = await db.readTables([
      'STUDENTS', 'VEHICLES', 'ASSIGNMENTS', 'DAILY_TRIPS', 'DAILY_ATTENDANCE',
      'SAFETY_CHECKLIST_RESULTS', 'STUDENT_HANDOVERS', 'INCIDENTS', 'INVOICES', 'LAZUARDI_FEES'
    ]);

    const activeStudents = (tables.STUDENTS || []).filter((s) => s.status === 'Aktif');
    const activeVehicles = (tables.VEHICLES || []).filter((v) => v.status === 'Aktif');
    const totalCap = activeVehicles.reduce((s, v) => s + (Number(v.capacity) || 0), 0);
    const assignedCount = new Set((tables.ASSIGNMENTS || []).filter((a) => a.status === 'Aktif').map((a) => a.student_id)).size;

    const periodAtt = (tables.DAILY_ATTENDANCE || []).filter((a) => a.date.startsWith(period));
    const filledAtt = periodAtt.filter((a) => a.attendance_status !== 'Belum diisi');
    const periodTrips = (tables.DAILY_TRIPS || []).filter((t) => t.date.startsWith(period));
    const completedTrips = periodTrips.filter((t) => t.status === 'Selesai');
    const checkedTrips = new Set((tables.SAFETY_CHECKLIST_RESULTS || []).map((r) => r.trip_id));
    const periodCheckedTrips = periodTrips.filter((t) => checkedTrips.has(t.trip_id));

    const periodTripIds = new Set(periodTrips.map((t) => t.trip_id));
    const periodHandovers = (tables.STUDENT_HANDOVERS || []).filter((h) => periodTripIds.has(h.trip_id));
    const confirmedHandovers = periodHandovers.filter((h) => h.handover_status === 'Terkonfirmasi');

    const periodIncidents = (tables.INCIDENTS || []).filter((i) => i.incident_date.startsWith(period));
    const periodInvoices = (tables.INVOICES || []).filter((i) => i.billing_period === period && i.status !== 'Dibatalkan');
    const periodFees = (tables.LAZUARDI_FEES || []).filter((f) => f.billing_period === period);

    const pct = (num: number, den: number) => (den > 0 ? Number(((num / den) * 100).toFixed(1)) : null);

    return res.json({
      period,
      kpis: {
        activeStudents: activeStudents.length,
        activeVehicles: activeVehicles.length,
        vehicleOccupancyPct: pct(assignedCount, totalCap),
        attendanceCompletenessPct: pct(filledAtt.length, periodAtt.length),
        tripCompletionPct: pct(completedTrips.length, periodTrips.length),
        safetyChecklistPct: pct(periodCheckedTrips.length, periodTrips.length),
        handoverCompletenessPct: pct(confirmedHandovers.length, periodHandovers.length),
        incidentCount: periodIncidents.length,
        unresolvedFollowups: periodIncidents.filter((i) => i.status !== 'Selesai').length,
        totalBilled: periodInvoices.reduce((s, i) => s + (Number(i.total_amount) || 0), 0),
        totalLazuardiFee: periodFees.reduce((s, f) => s + (Number(f.fee_amount) || 0), 0),
      },
      definitions: {
        vehicleOccupancyPct: 'Jumlah siswa unik yang ditempatkan dibagi total kapasitas kursi kendaraan aktif.',
        attendanceCompletenessPct: 'Jumlah entri absensi yang terisi dibagi total jadwal absensi pada periode terpilih.',
        tripCompletionPct: 'Jumlah perjalanan berstatus Selesai dibagi total perjalanan terjadwal.',
        safetyChecklistPct: 'Jumlah perjalanan dengan checklist keselamatan terisi dibagi total perjalanan terjadwal.',
        handoverCompletenessPct: 'Jumlah serah terima terkonfirmasi dibagi total catatan serah terima siswa.',
      },
    });
  } catch {
    return res.status(500).json({ error: 'Gagal menghitung KPI Eksekutif.' });
  }
});

// ============================================================================
// MASTER DATA: STUDENTS (UUID PK, Temp ID for empty/New, record scoping)
// ============================================================================
apiRouter.get('/students', requirePermission('students', 'can_read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await getUserScope(req.user!);
    const tables = await db.readTables(['STUDENTS', 'GUARDIANS', 'ASSIGNMENTS']);
    let students = tables.STUDENTS || [];
    if (scope.restricted) {
      students = students.filter((s) => scope.studentIds.has(s.student_id));
    }
    return res.json({
      students,
      guardians: (tables.GUARDIANS || []).filter((g) => !scope.restricted || scope.studentIds.has(g.student_id)),
      assignments: (tables.ASSIGNMENTS || []).filter((a) => !scope.restricted || scope.studentIds.has(a.student_id)),
    });
  } catch {
    return res.status(500).json({ error: 'Gagal memuat data siswa.' });
  }
});

apiRouter.post('/students', requirePermission('students', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    const fullName = String(body.full_name || '').trim();
    if (!fullName) return res.status(400).json({ error: 'Nama lengkap siswa wajib diisi.' });

    let schoolStudentId = String(body.school_student_id || '').trim();
    let needsVerification = 'false';
    if (!schoolStudentId || schoolStudentId.toLowerCase() === 'new') {
      schoolStudentId = `TMP-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      needsVerification = 'true';
    }

    const now = nowIsoJakarta();
    const record = {
      student_id: `STD-${generateId().slice(0, 8).toUpperCase()}`,
      school_student_id: schoolStudentId,
      full_name: fullName,
      nickname: String(body.nickname || fullName.split(' ')[0]).trim(),
      school_unit: (body.school_unit || 'SD') as 'TK' | 'SD' | 'SMP',
      grade: String(body.grade || '').trim(),
      class_name: String(body.class_name || '').trim(),
      academic_year: String(body.academic_year || '2026/2027').trim(),
      pickup_address: String(body.pickup_address || '').trim(),
      dropoff_address: String(body.dropoff_address || 'Kampus Lazuardi').trim(),
      area_id: String(body.area_id || ''),
      start_date: String(body.start_date || todayJakartaDate()),
      end_date: String(body.end_date || ''),
      status: body.status || 'Aktif',
      notes: String(body.notes || ''),
      assistance_notes: String(body.assistance_notes || ''),
      needs_id_verification: needsVerification,
      version: '1',
      created_at: now,
      updated_at: now,
    };

    await db.withSerializedWrite(['STUDENTS'], 'CREATE_STUDENT', undefined, async (tables) => ({
      updated: { STUDENTS: [record, ...(tables.STUDENTS || [])] },
      result: record,
      recordId: record.student_id,
    }));

    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'CREATE_STUDENT',
      module: 'students',
      recordId: record.student_id,
      newValue: { full_name: record.full_name, school_student_id: record.school_student_id },
      reason: 'Penambahan data siswa baru',
    });

    return res.status(201).json({ student: record });
  } catch {
    return res.status(500).json({ error: 'Gagal menyimpan data siswa.' });
  }
});

apiRouter.put('/students/:id', requirePermission('students', 'can_update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id;
    const body = req.body || {};
    const updated = await db.withSerializedWrite(['STUDENTS'], 'UPDATE_STUDENT', undefined, async (tables) => {
      const list = tables.STUDENTS || [];
      const idx = list.findIndex((s) => s.student_id === id);
      if (idx === -1) throw new Error('NOT_FOUND');
      const existing = list[idx];
      if (body.version && existing.version && String(body.version) !== String(existing.version)) {
        throw new Error('VERSION_CONFLICT');
      }
      const next = {
        ...existing,
        ...body,
        student_id: existing.student_id,
        needs_id_verification:
          !body.school_student_id || String(body.school_student_id).toLowerCase() === 'new' || String(body.school_student_id).startsWith('TMP-')
            ? 'true'
            : 'false',
        version: String((Number(existing.version) || 1) + 1),
        updated_at: nowIsoJakarta(),
      };
      const nextList = [...list];
      nextList[idx] = next;
      return { updated: { STUDENTS: nextList }, result: { old: existing, next }, recordId: id };
    });

    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'UPDATE_STUDENT',
      module: 'students',
      recordId: id,
      oldValue: { status: updated.old.status, class_name: updated.old.class_name },
      newValue: { status: updated.next.status, class_name: updated.next.class_name },
      reason: String(body.reason || 'Pembaruan profil siswa'),
    });

    return res.json({ student: updated.next });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'NOT_FOUND') return res.status(404).json({ error: 'Siswa tidak ditemukan.' });
    if (msg === 'VERSION_CONFLICT') return res.status(409).json({ error: 'Data siswa baru saja diubah pengguna lain. Silakan Muat Ulang.' });
    return res.status(500).json({ error: 'Gagal memperbarui data siswa.' });
  }
});

// ============================================================================
// GENERIC SAFE MASTER CRUD HELPERS (Guardians, Drivers, Assistants, Vehicles, Areas, Routes, Service Types, Tariffs, Calendar)
// ============================================================================
function registerSimpleMasterRoutes(
  path: string,
  worksheet: Parameters<typeof db.readTable>[0],
  idField: string,
  prefix: string,
  moduleName: Parameters<typeof requirePermission>[0],
  transformBeforeSave?: (body: Record<string, string>) => Record<string, string>
) {
  apiRouter.get(`/${path}`, requirePermission(moduleName, 'can_read'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const scope = await getUserScope(req.user!);
      let rows = await db.readTable(worksheet);
      if (scope.restricted) {
        if (worksheet === 'GUARDIANS') rows = rows.filter((r) => scope.studentIds.has(r.student_id));
        if (worksheet === 'DRIVERS') rows = rows.filter((r) => scope.driverIds.has(r.driver_id));
        if (worksheet === 'VEHICLES') rows = rows.filter((r) => scope.vehicleIds.has(r.vehicle_id));
        if (worksheet === 'ROUTES') {
          rows = rows.filter(
            (r) =>
              (req.user!.driver_id && r.driver_id === req.user!.driver_id) ||
              (req.user!.assistant_id && r.assistant_id === req.user!.assistant_id)
          );
        }
      }
      return res.json({ items: rows });
    } catch {
      return res.status(500).json({ error: `Gagal memuat data ${path}.` });
    }
  });

  apiRouter.post(`/${path}`, requirePermission(moduleName, 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      let payload = { ...(req.body || {}) } as Record<string, string>;
      if (transformBeforeSave) payload = transformBeforeSave(payload);
      const id = `${prefix}-${generateId().slice(0, 8).toUpperCase()}`;
      const record = { ...payload, [idField]: id };

      await db.withSerializedWrite([worksheet], `CREATE_${worksheet}`, undefined, async (tables) => ({
        updated: { [worksheet]: [record, ...(tables[worksheet] || [])] },
        result: record,
        recordId: id,
      }));

      await db.appendAudit({
        userId: req.user!.user_id,
        action: `CREATE_${worksheet}`,
        module: moduleName,
        recordId: id,
        newValue: record,
      });

      return res.status(201).json({ item: record });
    } catch {
      return res.status(500).json({ error: `Gagal menyimpan ${path}.` });
    }
  });

  apiRouter.put(`/${path}/:id`, requirePermission(moduleName, 'can_update'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const id = req.params.id;
      let payload = { ...(req.body || {}) } as Record<string, string>;
      if (transformBeforeSave) payload = transformBeforeSave(payload);

      const resData = await db.withSerializedWrite([worksheet], `UPDATE_${worksheet}`, undefined, async (tables) => {
        const list = tables[worksheet] || [];
        const idx = list.findIndex((r) => r[idField] === id);
        if (idx === -1) throw new Error('NOT_FOUND');
        const old = list[idx];
        const next = { ...old, ...payload, [idField]: id };
        const copy = [...list];
        copy[idx] = next;
        return { updated: { [worksheet]: copy }, result: { old, next }, recordId: id };
      });

      await db.appendAudit({
        userId: req.user!.user_id,
        action: `UPDATE_${worksheet}`,
        module: moduleName,
        recordId: id,
        oldValue: resData.old,
        newValue: resData.next,
      });

      return res.json({ item: resData.next });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        return res.status(404).json({ error: 'Data tidak ditemukan.' });
      }
      return res.status(500).json({ error: `Gagal memperbarui ${path}.` });
    }
  });
}

registerSimpleMasterRoutes('guardians', 'GUARDIANS', 'guardian_id', 'GRD', 'guardians');
registerSimpleMasterRoutes('drivers', 'DRIVERS', 'driver_id', 'DRV', 'drivers');
registerSimpleMasterRoutes('assistants', 'ASSISTANTS', 'assistant_id', 'AST', 'assistants');
registerSimpleMasterRoutes('vehicles', 'VEHICLES', 'vehicle_id', 'VEH', 'vehicles', (b) => ({
  ...b,
  // Normalize vehicle code spacing and casing
  vehicle_code: String(b.vehicle_code || '').trim().toUpperCase().replace(/\s+/g, ' '),
}));
registerSimpleMasterRoutes('areas', 'AREAS', 'area_id', 'AREA', 'areas');
registerSimpleMasterRoutes('routes', 'ROUTES', 'route_id', 'RTE', 'routes');
registerSimpleMasterRoutes('service-types', 'SERVICE_TYPES', 'service_id', 'SRV', 'service_types');
registerSimpleMasterRoutes('tariffs', 'TARIFFS', 'tariff_id', 'TRF', 'tariffs');
registerSimpleMasterRoutes('calendar', 'OPERATIONAL_CALENDAR', 'calendar_id', 'CAL', 'calendar');
registerSimpleMasterRoutes('service-changes', 'SERVICE_CHANGES', 'change_id', 'CHG', 'service_changes');
registerSimpleMasterRoutes('replacements', 'VEHICLE_REPLACEMENTS', 'replacement_id', 'REP', 'replacements');
registerSimpleMasterRoutes('inspections', 'VEHICLE_INSPECTIONS', 'inspection_id', 'INS', 'inspections');
registerSimpleMasterRoutes('maintenance', 'MAINTENANCE', 'maintenance_id', 'MNT', 'maintenance');
registerSimpleMasterRoutes('emergency-contacts', 'EMERGENCY_CONTACTS', 'contact_id', 'EMG', 'emergency_contacts');

// ============================================================================
// STUDENT ASSIGNMENTS (Supports split B/P, blocks Off/Maintenance vehicles, checks capacity)
// ============================================================================
apiRouter.get('/assignments', requirePermission('assignments', 'can_read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await getUserScope(req.user!);
    const tables = await db.readTables(['ASSIGNMENTS', 'STUDENTS', 'VEHICLES', 'DRIVERS', 'ROUTES', 'SERVICE_TYPES', 'TARIFFS']);
    let items = tables.ASSIGNMENTS || [];
    if (scope.restricted) {
      items = items.filter((a) => scope.studentIds.has(a.student_id));
    }
    return res.json({
      items,
      students: (tables.STUDENTS || []).filter((s) => !scope.restricted || scope.studentIds.has(s.student_id)),
      vehicles: tables.VEHICLES || [],
      drivers: tables.DRIVERS || [],
      routes: tables.ROUTES || [],
      serviceTypes: tables.SERVICE_TYPES || [],
      tariffs: tables.TARIFFS || [],
    });
  } catch {
    return res.status(500).json({ error: 'Gagal memuat penempatan siswa.' });
  }
});

apiRouter.post('/assignments', requirePermission('assignments', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    const { student_id, vehicle_id, direction, effective_from } = body;
    if (!student_id || !vehicle_id || !direction) {
      return res.status(400).json({ error: 'Siswa, kendaraan, dan arah perjalanan (B/P) wajib dipilih.' });
    }

    const result = await db.withSerializedWrite(['ASSIGNMENTS', 'VEHICLES'], 'CREATE_ASSIGNMENT', undefined, async (tables) => {
      const vehicles = tables.VEHICLES || [];
      const vehicle = vehicles.find((v) => v.vehicle_id === vehicle_id);
      if (!vehicle) throw new Error('VEHICLE_NOT_FOUND');
      if (vehicle.status === 'Off' || vehicle.status === 'Maintenance' || vehicle.status === 'Nonaktif') {
        throw new Error(`VEHICLE_UNAVAILABLE:${vehicle.status}`);
      }

      const assignments = tables.ASSIGNMENTS || [];
      // Prevent duplicate active assignment for same student + direction + effective_from
      const duplicate = assignments.find(
        (a) =>
          a.student_id === student_id &&
          a.direction === direction &&
          a.status === 'Aktif' &&
          (!a.effective_until || a.effective_until >= (effective_from || todayJakartaDate()))
      );
      if (duplicate) {
        throw new Error('DUPLICATE_ASSIGNMENT');
      }

      const currentLoad = assignments.filter(
        (a) => a.vehicle_id === vehicle_id && a.direction === direction && a.status === 'Aktif'
      ).length;
      const cap = Number(vehicle.capacity) || 0;
      const overCapacity = cap > 0 && currentLoad + 1 > cap;

      const record = {
        assignment_id: `ASG-${generateId().slice(0, 8).toUpperCase()}`,
        student_id: String(student_id),
        service_id: String(body.service_id || 'SRV-BP'),
        vehicle_id: String(vehicle_id),
        driver_id: String(body.driver_id || vehicle.primary_driver_id || ''),
        assistant_id: String(body.assistant_id || vehicle.assistant_id || ''),
        route_id: String(body.route_id || ''),
        tariff_id: String(body.tariff_id || ''),
        direction: direction as 'B' | 'P',
        pickup_order: String(body.pickup_order || currentLoad + 1),
        effective_from: String(effective_from || todayJakartaDate()),
        effective_until: String(body.effective_until || ''),
        status: 'Aktif',
      };

      return {
        updated: { ASSIGNMENTS: [record, ...assignments] },
        result: { record, overCapacity, currentLoad: currentLoad + 1, capacity: cap },
        recordId: record.assignment_id,
      };
    });

    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'CREATE_ASSIGNMENT',
      module: 'assignments',
      recordId: result.record.assignment_id,
      newValue: result.record,
    });

    return res.status(201).json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'VEHICLE_NOT_FOUND') return res.status(404).json({ error: 'Kendaraan tidak ditemukan.' });
    if (msg.startsWith('VEHICLE_UNAVAILABLE:')) {
      return res.status(400).json({
        error: `Kendaraan berstatus ${msg.split(':')[1]} tidak dapat dimasukkan ke penempatan aktif.`,
      });
    }
    if (msg === 'DUPLICATE_ASSIGNMENT') {
      return res.status(409).json({
        error: 'Siswa sudah memiliki penempatan aktif pada arah perjalanan tersebut. Nonaktifkan penempatan lama terlebih dahulu.',
      });
    }
    return res.status(500).json({ error: 'Gagal menyimpan penempatan siswa.' });
  }
});

apiRouter.put('/assignments/:id', requirePermission('assignments', 'can_update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id;
    const body = req.body || {};
    const out = await db.withSerializedWrite(['ASSIGNMENTS'], 'UPDATE_ASSIGNMENT', undefined, async (tables) => {
      const list = tables.ASSIGNMENTS || [];
      const idx = list.findIndex((a) => a.assignment_id === id);
      if (idx === -1) throw new Error('NOT_FOUND');
      const old = list[idx];
      const next = { ...old, ...body, assignment_id: id };
      const copy = [...list];
      copy[idx] = next;
      return { updated: { ASSIGNMENTS: copy }, result: { old, next }, recordId: id };
    });

    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'UPDATE_ASSIGNMENT',
      module: 'assignments',
      recordId: id,
      oldValue: out.old,
      newValue: out.next,
    });

    return res.json({ item: out.next });
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_FOUND') return res.status(404).json({ error: 'Penempatan tidak ditemukan.' });
    return res.status(500).json({ error: 'Gagal memperbarui penempatan siswa.' });
  }
});

// ============================================================================
// DAILY TRIPS & ATTENDANCE (Draft, Submit, Reopen/Correction, Monthly Matrix)
// ============================================================================
apiRouter.get('/trips', requirePermission('trips', 'can_read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const date = (req.query.date as string) || todayJakartaDate();
    const scope = await getUserScope(req.user!);
    const tables = await db.readTables([
      'DAILY_TRIPS', 'ROUTES', 'VEHICLES', 'DRIVERS', 'ASSISTANTS',
      'ASSIGNMENTS', 'STUDENTS', 'GUARDIANS', 'DAILY_ATTENDANCE',
      'SAFETY_CHECKLIST_TEMPLATES', 'SAFETY_CHECKLIST_RESULTS',
      'STUDENT_RIDE_EVENTS', 'STUDENT_HANDOVERS'
    ]);

    let trips = (tables.DAILY_TRIPS || []).filter((t) => t.date === date);
    if (scope.restricted) {
      trips = trips.filter(
        (t) =>
          scope.vehicleIds.has(t.vehicle_id) ||
          (req.user!.driver_id && t.driver_id === req.user!.driver_id) ||
          (req.user!.assistant_id && t.assistant_id === req.user!.assistant_id)
      );
    }

    return res.json({
      date,
      trips,
      routes: tables.ROUTES || [],
      vehicles: (tables.VEHICLES || []).filter((v) => !scope.restricted || scope.vehicleIds.has(v.vehicle_id)),
      drivers: tables.DRIVERS || [],
      assistants: tables.ASSISTANTS || [],
      assignments: (tables.ASSIGNMENTS || []).filter((a) => !scope.restricted || scope.studentIds.has(a.student_id)),
      students: (tables.STUDENTS || []).filter((s) => !scope.restricted || scope.studentIds.has(s.student_id)),
      guardians: (tables.GUARDIANS || []).filter((g) => !scope.restricted || scope.studentIds.has(g.student_id)),
      attendance: (tables.DAILY_ATTENDANCE || []).filter((a) => a.date === date && (!scope.restricted || scope.studentIds.has(a.student_id))),
      checklistTemplates: tables.SAFETY_CHECKLIST_TEMPLATES || [],
      checklistResults: tables.SAFETY_CHECKLIST_RESULTS || [],
      rideEvents: tables.STUDENT_RIDE_EVENTS || [],
      handovers: tables.STUDENT_HANDOVERS || [],
    });
  } catch {
    return res.status(500).json({ error: 'Gagal memuat jadwal perjalanan harian.' });
  }
});

apiRouter.post('/trips', requirePermission('trips', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    const date = body.date || todayJakartaDate();
    const record = {
      trip_id: `TRP-${date}-${generateId().slice(0, 5).toUpperCase()}`,
      date,
      route_id: String(body.route_id || ''),
      vehicle_id: String(body.vehicle_id || ''),
      driver_id: String(body.driver_id || req.user!.driver_id || ''),
      assistant_id: String(body.assistant_id || req.user!.assistant_id || ''),
      direction: (body.direction || 'B') as 'B' | 'P',
      scheduled_start: String(body.scheduled_start || '06:00'),
      started_at: '',
      completed_at: '',
      status: 'Belum dimulai',
      notes: String(body.notes || ''),
    };

    await db.withSerializedWrite(['DAILY_TRIPS'], 'CREATE_TRIP', undefined, async (tables) => ({
      updated: { DAILY_TRIPS: [record, ...(tables.DAILY_TRIPS || [])] },
      result: record,
      recordId: record.trip_id,
    }));

    return res.status(201).json({ trip: record });
  } catch {
    return res.status(500).json({ error: 'Gagal membuat perjalanan harian.' });
  }
});

apiRouter.put('/trips/:id/status', requirePermission('trips', 'can_update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tripId = req.params.id;
    const { status, notes, finalCheckConfirmed } = req.body || {};

    const updatedTrip = await db.withSerializedWrite(
      ['DAILY_TRIPS', 'SAFETY_CHECKLIST_TEMPLATES', 'SAFETY_CHECKLIST_RESULTS', 'STUDENT_RIDE_EVENTS'],
      'UPDATE_TRIP_STATUS',
      undefined,
      async (tables) => {
        const trips = tables.DAILY_TRIPS || [];
        const idx = trips.findIndex((t) => t.trip_id === tripId);
        if (idx === -1) throw new Error('NOT_FOUND');
        const trip = trips[idx];

        // Block starting/ready if critical safety checklist failed
        if (status === 'Siap berangkat' || status === 'Dalam perjalanan') {
          const criticalIds = new Set(
            (tables.SAFETY_CHECKLIST_TEMPLATES || [])
              .filter((t) => t.status === 'Aktif' && t.is_critical === 'true')
              .map((t) => t.template_id)
          );
          const tripChecks = (tables.SAFETY_CHECKLIST_RESULTS || []).filter((r) => r.trip_id === tripId);
          const failedCritical = tripChecks.some((r) => criticalIds.has(r.template_id) && r.result === 'Tidak baik');
          if (failedCritical) {
            throw new Error('CRITICAL_CHECKLIST_FAILED');
          }
        }

        // Block completing trip if any boarded student has not alighted!
        if (status === 'Selesai') {
          const events = (tables.STUDENT_RIDE_EVENTS || []).filter((e) => e.trip_id === tripId);
          const boarded = new Set(events.filter((e) => e.event_type === 'Naik').map((e) => e.student_id));
          const alighted = new Set(events.filter((e) => e.event_type === 'Turun').map((e) => e.student_id));
          const stillOnBoard = [...boarded].filter((sid) => !alighted.has(sid));
          if (stillOnBoard.length > 0) {
            throw new Error(`STUDENTS_STILL_ONBOARD:${stillOnBoard.length}`);
          }
          if (!finalCheckConfirmed) {
            throw new Error('FINAL_CHECK_REQUIRED');
          }
        }

        const now = nowIsoJakarta();
        const next = {
          ...trip,
          status,
          notes: notes !== undefined ? String(notes) : trip.notes,
          started_at: status === 'Dalam perjalanan' && !trip.started_at ? now : trip.started_at,
          completed_at: status === 'Selesai' ? now : trip.completed_at,
        };
        const copy = [...trips];
        copy[idx] = next;
        return { updated: { DAILY_TRIPS: copy }, result: next, recordId: tripId };
      }
    );

    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'UPDATE_TRIP_STATUS',
      module: 'trips',
      recordId: tripId,
      newValue: { status: updatedTrip.status },
    });

    return res.json({ trip: updatedTrip });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'NOT_FOUND') return res.status(404).json({ error: 'Perjalanan tidak ditemukan.' });
    if (msg === 'CRITICAL_CHECKLIST_FAILED') {
      return res.status(400).json({
        error: 'Item keselamatan kritis tidak memenuhi syarat. Status Siap Berangkat diblokir sesuai SOP.',
      });
    }
    if (msg.startsWith('STUDENTS_STILL_ONBOARD:')) {
      return res.status(400).json({
        error: `PERINGATAN KRITIS: Masih ada ${msg.split(':')[1]} siswa tercatat NAIK tetapi belum dikonfirmasi TURUN. Perjalanan tidak dapat diselesaikan.`,
      });
    }
    if (msg === 'FINAL_CHECK_REQUIRED') {
      return res.status(400).json({
        error: 'Harap konfirmasi Pemeriksaan Akhir Kendaraan sebelum menyelesaikan perjalanan.',
      });
    }
    return res.status(500).json({ error: 'Gagal memperbarui status perjalanan.' });
  }
});

// Batch Save Draft / Submit Daily Attendance with Idempotency
apiRouter.post('/attendance/batch', requirePermission('attendance', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { entries, mode, idempotencyKey, reason } = req.body || {};
    if (!Array.isArray(entries) || entries.length === 0) {
      return res.status(400).json({ error: 'Daftar absensi tidak boleh kosong.' });
    }
    const targetVerification = mode === 'submit' ? 'Disubmit' : 'Draft';
    const isAdmin = req.user!.role === 'super_admin' || req.user!.role === 'admin_ga';

    const saved = await db.withSerializedWrite(
      ['DAILY_ATTENDANCE'],
      mode === 'submit' ? 'SUBMIT_ATTENDANCE' : 'SAVE_ATTENDANCE_DRAFT',
      idempotencyKey,
      async (tables) => {
        const list = [...(tables.DAILY_ATTENDANCE || [])];
        const now = nowIsoJakarta();
        const processed: Record<string, string>[] = [];

        for (const item of entries) {
          const existingIdx = list.findIndex(
            (r) => r.student_id === item.student_id && r.date === item.date && r.direction === item.direction
          );
          if (existingIdx >= 0) {
            const existing = list[existingIdx];
            if ((existing.verification_status === 'Disubmit' || existing.verification_status === 'Terverifikasi') && !isAdmin) {
              throw new Error('ATTENDANCE_LOCKED');
            }
            const updatedRow = {
              ...existing,
              trip_id: String(item.trip_id || existing.trip_id || ''),
              assignment_id: String(item.assignment_id || existing.assignment_id || ''),
              vehicle_id: String(item.vehicle_id || existing.vehicle_id || ''),
              driver_id: String(item.driver_id || existing.driver_id || ''),
              assistant_id: String(item.assistant_id || existing.assistant_id || ''),
              attendance_status: String(item.attendance_status || existing.attendance_status),
              notes: String(item.notes ?? existing.notes ?? ''),
              recorded_at: now,
              recorded_by: req.user!.user_id,
              verification_status: isAdmin && existing.verification_status === 'Disubmit' ? 'Koreksi' : targetVerification,
              verified_by: isAdmin ? req.user!.user_id : existing.verified_by,
            };
            list[existingIdx] = updatedRow;
            processed.push(updatedRow);
          } else {
            const newRow = {
              attendance_id: `ATT-${item.date}-${item.student_id}-${item.direction}`,
              trip_id: String(item.trip_id || ''),
              student_id: String(item.student_id),
              assignment_id: String(item.assignment_id || ''),
              date: String(item.date),
              direction: String(item.direction),
              vehicle_id: String(item.vehicle_id || ''),
              driver_id: String(item.driver_id || ''),
              assistant_id: String(item.assistant_id || ''),
              attendance_status: String(item.attendance_status || 'Belum diisi'),
              recorded_at: now,
              recorded_by: req.user!.user_id,
              verification_status: targetVerification,
              verified_by: '',
              notes: String(item.notes || ''),
            };
            list.push(newRow);
            processed.push(newRow);
          }
        }

        return {
          updated: { DAILY_ATTENDANCE: list },
          result: { savedCount: processed.length, savedAt: now, items: processed },
          recordId: `${entries[0]?.date || ''}-${entries[0]?.direction || ''}`,
        };
      }
    );

    await db.appendAudit({
      userId: req.user!.user_id,
      action: mode === 'submit' ? 'SUBMIT_ATTENDANCE' : 'SAVE_ATTENDANCE',
      module: 'attendance',
      recordId: `${entries[0]?.date}-${entries[0]?.direction}`,
      newValue: { count: saved.savedCount, mode },
      reason: String(reason || ''),
    });

    return res.json(saved);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.startsWith('DUPLICATE_OPERATION:')) {
      return res.status(409).json({ error: 'Absensi ini sudah dikirim sebelumnya (idempotency check).' });
    }
    if (msg === 'ATTENDANCE_LOCKED') {
      return res.status(403).json({
        error: 'Absensi sudah disubmit dan dikunci. Perubahan memerlukan prosedur koreksi oleh Admin GA.',
      });
    }
    return res.status(500).json({ error: 'Data absensi belum berhasil disimpan. Silakan periksa koneksi dan coba kembali.' });
  }
});

// Monthly Attendance Matrix Endpoint (respects actual days in month: Feb 28/29, 30, 31)
apiRouter.get('/attendance/monthly', requirePermission('monthly_attendance', 'can_read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const today = todayJakartaDate();
    const periodParam = typeof req.query.period === 'string' && /^\d{4}-\d{2}$/.test(req.query.period) ? req.query.period : '';
    const year = Number(req.query.year) || (periodParam ? Number(periodParam.slice(0, 4)) : Number(today.slice(0, 4)));
    const month = Number(req.query.month) || (periodParam ? Number(periodParam.slice(5, 7)) : Number(today.slice(5, 7)));
    const daysInMonth = new Date(year, month, 0).getDate();
    const period = `${year}-${String(month).padStart(2, '0')}`;

    const tables = await db.readTables([
      'STUDENTS', 'ASSIGNMENTS', 'DRIVERS', 'VEHICLES', 'SERVICE_TYPES',
      'TARIFFS', 'DAILY_ATTENDANCE', 'OPERATIONAL_CALENDAR', 'ROLE_PERMISSIONS'
    ]);

    const user = req.user!;
    const canViewTariff =
      user.role === 'super_admin' ||
      user.role === 'finance' ||
      (tables.ROLE_PERMISSIONS || []).some(
        (p) => p.role === user.role && p.module === 'tariffs' && p.can_read === 'true'
      );

    const driverMap = new Map((tables.DRIVERS || []).map((d) => [d.driver_id, d]));
    const vehicleMap = new Map((tables.VEHICLES || []).map((v) => [v.vehicle_id, v]));
    const serviceMap = new Map((tables.SERVICE_TYPES || []).map((s) => [s.service_id, s]));
    const tariffMap = new Map((tables.TARIFFS || []).map((t) => [t.tariff_id, t]));
    const calMap = new Map((tables.OPERATIONAL_CALENDAR || []).map((c) => [c.date, c]));

    const monthAtt = (tables.DAILY_ATTENDANCE || []).filter((a) => a.date.startsWith(period));
    const attIndex = new Map<string, Record<string, string>>();
    for (const a of monthAtt) {
      attIndex.set(`${a.student_id}::${a.date}::${a.direction}`, a);
    }

    const rows = (tables.STUDENTS || []).map((s, idx) => {
      const stuAsg = (tables.ASSIGNMENTS || []).filter((a) => a.student_id === s.student_id && a.status !== 'Nonaktif');
      const asgB = stuAsg.find((a) => a.direction === 'B');
      const asgP = stuAsg.find((a) => a.direction === 'P');
      const primaryAsg = asgB || asgP;

      const serviceCode = primaryAsg ? serviceMap.get(primaryAsg.service_id)?.service_code || 'BP' : '-';
      const driverNameB = asgB ? driverMap.get(asgB.driver_id)?.nickname || driverMap.get(asgB.driver_id)?.full_name || '-' : '';
      const driverNameP = asgP ? driverMap.get(asgP.driver_id)?.nickname || driverMap.get(asgP.driver_id)?.full_name || '-' : '';
      const driverLabel = driverNameB && driverNameP && driverNameB !== driverNameP ? `${driverNameB} / ${driverNameP}` : driverNameB || driverNameP || '-';

      const vehB = asgB ? vehicleMap.get(asgB.vehicle_id)?.vehicle_code || '-' : '';
      const vehP = asgP ? vehicleMap.get(asgP.vehicle_id)?.vehicle_code || '-' : '';
      const vehicleLabel = vehB && vehP && vehB !== vehP ? `${vehB} / ${vehP}` : vehB || vehP || '-';

      const tariffAmount = canViewTariff && primaryAsg ? Number(tariffMap.get(primaryAsg.tariff_id)?.base_amount || 0) : null;

      let totalB = 0;
      let totalP = 0;
      const days: Record<number, { B: string; P: string; statusB: string; statusP: string }> = {};

      for (let d = 1; d <= daysInMonth; d++) {
        const isoDate = `${period}-${String(d).padStart(2, '0')}`;
        const cal = calMap.get(isoDate);
        const isHoliday = cal?.operational_status === 'Libur';

        const attB = attIndex.get(`${s.student_id}::${isoDate}::B`);
        const attP = attIndex.get(`${s.student_id}::${isoDate}::P`);

        const stB = !asgB ? 'Tidak dijadwalkan' : attB ? attB.attendance_status : isHoliday ? 'Tidak dijadwalkan' : 'Belum diisi';
        const stP = !asgP ? 'Tidak dijadwalkan' : attP ? attP.attendance_status : isHoliday ? 'Tidak dijadwalkan' : 'Belum diisi';

        if (stB === 'Menggunakan layanan') totalB++;
        if (stP === 'Menggunakan layanan') totalP++;

        days[d] = {
          B: stB === 'Menggunakan layanan' ? '1' : stB === 'Tidak menggunakan layanan' ? '0' : stB === 'Izin' ? 'I' : stB === 'Sakit' ? 'S' : stB === 'Tidak dijadwalkan' ? '-' : '',
          P: stP === 'Menggunakan layanan' ? '1' : stP === 'Tidak menggunakan layanan' ? '0' : stP === 'Izin' ? 'I' : stP === 'Sakit' ? 'S' : stP === 'Tidak dijadwalkan' ? '-' : '',
          statusB: stB,
          statusP: stP,
        };
      }

      const conditionCode =
        totalB > 0 && totalP > 0 ? 'BP' : totalB > 0 ? 'B' : totalP > 0 ? 'P' : serviceCode;

      return {
        no: idx + 1,
        student_id: s.student_id,
        school_student_id: s.school_student_id,
        full_name: s.full_name,
        nickname: s.nickname,
        school_unit: s.school_unit,
        class_name: s.class_name,
        area_id: s.area_id,
        service_code: serviceCode,
        driver_label: driverLabel,
        vehicle_label: vehicleLabel,
        tariff_amount: tariffAmount,
        days,
        total_b: totalB,
        total_p: totalP,
        total_trips: totalB + totalP,
        condition: conditionCode,
        notes: s.notes,
      };
    });

    return res.json({ year, month, daysInMonth, period, canViewTariff, rows });
  } catch {
    return res.status(500).json({ error: 'Gagal menyusun rekap absensi bulanan.' });
  }
});

// ============================================================================
// STAR CARE: CHECKLISTS, RIDE EVENTS, HANDOVERS, INCIDENTS
// ============================================================================
apiRouter.get('/care/overview', requirePermission('star_care', 'can_read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const date = (req.query.date as string) || todayJakartaDate();
    const scope = await getUserScope(req.user!);
    const tables = await db.readTables([
      'SAFETY_CHECKLIST_TEMPLATES', 'SAFETY_CHECKLIST_RESULTS',
      'STUDENT_RIDE_EVENTS', 'STUDENT_HANDOVERS',
      'VEHICLE_INSPECTIONS', 'MAINTENANCE', 'INCIDENTS', 'EMERGENCY_CONTACTS',
      'DAILY_TRIPS', 'STUDENTS', 'VEHICLES', 'DRIVERS'
    ]);

    return res.json({
      date,
      templates: tables.SAFETY_CHECKLIST_TEMPLATES || [],
      results: tables.SAFETY_CHECKLIST_RESULTS || [],
      rideEvents: tables.STUDENT_RIDE_EVENTS || [],
      handovers: tables.STUDENT_HANDOVERS || [],
      inspections: tables.VEHICLE_INSPECTIONS || [],
      maintenance: tables.MAINTENANCE || [],
      incidents: (tables.INCIDENTS || []).filter((i) => !scope.restricted || scope.vehicleIds.has(i.vehicle_id)),
      emergencyContacts: tables.EMERGENCY_CONTACTS || [],
      trips: (tables.DAILY_TRIPS || []).filter((t) => t.date === date && (!scope.restricted || scope.vehicleIds.has(t.vehicle_id))),
      students: (tables.STUDENTS || []).filter((s) => !scope.restricted || scope.studentIds.has(s.student_id)),
      vehicles: (tables.VEHICLES || []).filter((v) => !scope.restricted || scope.vehicleIds.has(v.vehicle_id)),
      drivers: tables.DRIVERS || [],
    });
  } catch {
    return res.status(500).json({ error: 'Gagal memuat modul STAR Care.' });
  }
});

apiRouter.post('/care/checklist', requirePermission('star_care', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { trip_id, vehicle_id, items } = req.body || {};
    if (!trip_id || !vehicle_id || !Array.isArray(items)) {
      return res.status(400).json({ error: 'Data checklist tidak lengkap.' });
    }

    const resData = await db.withSerializedWrite(
      ['SAFETY_CHECKLIST_RESULTS', 'SAFETY_CHECKLIST_TEMPLATES', 'DAILY_TRIPS'],
      'SAVE_SAFETY_CHECKLIST',
      undefined,
      async (tables) => {
        const now = nowIsoJakarta();
        const existing = (tables.SAFETY_CHECKLIST_RESULTS || []).filter((r) => r.trip_id !== trip_id);
        const newResults = items.map((it: { template_id: string; result: string; notes?: string }) => ({
          result_id: `RES-${generateId().slice(0, 8).toUpperCase()}`,
          trip_id: String(trip_id),
          vehicle_id: String(vehicle_id),
          template_id: String(it.template_id),
          result: String(it.result || 'Baik'),
          recorded_by: req.user!.user_id,
          recorded_at: now,
          notes: String(it.notes || ''),
        }));

        const criticalIds = new Set(
          (tables.SAFETY_CHECKLIST_TEMPLATES || [])
            .filter((t) => t.is_critical === 'true')
            .map((t) => t.template_id)
        );
        const hasCriticalFailure = newResults.some(
          (r) => criticalIds.has(r.template_id) && r.result === 'Tidak baik'
        );

        const trips = (tables.DAILY_TRIPS || []).map((t) =>
          t.trip_id === trip_id && t.status === 'Belum dimulai'
            ? { ...t, status: hasCriticalFailure ? 'Terkendala' : 'Siap berangkat' }
            : t
        );

        return {
          updated: {
            SAFETY_CHECKLIST_RESULTS: [...existing, ...newResults],
            DAILY_TRIPS: trips,
          },
          result: { hasCriticalFailure, count: newResults.length },
          recordId: trip_id,
        };
      }
    );

    if (resData.hasCriticalFailure) {
      await db.createNotification({
        recipientUserId: 'ALL_ADMIN',
        category: 'Checklist kritis gagal',
        title: 'Temuan Kritis Checklist Kendaraan',
        message: `Perjalanan ${trip_id} ditahan karena ada item keselamatan kritis berstatus Tidak Baik.`,
        relatedRecordId: trip_id,
      });
    }

    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'SUBMIT_SAFETY_CHECKLIST',
      module: 'star_care',
      recordId: trip_id,
      newValue: resData,
    });

    return res.json(resData);
  } catch {
    return res.status(500).json({ error: 'Gagal menyimpan checklist keselamatan.' });
  }
});

apiRouter.post('/care/ride-event', requirePermission('star_care', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { trip_id, student_id, event_type, notes } = req.body || {};
    if (!trip_id || !student_id || !['Naik', 'Turun'].includes(event_type)) {
      return res.status(400).json({ error: 'Data naik/turun siswa tidak valid.' });
    }
    const record = {
      event_id: `EVT-${generateId().slice(0, 8).toUpperCase()}`,
      trip_id: String(trip_id),
      student_id: String(student_id),
      event_type: event_type as 'Naik' | 'Turun',
      event_time: nowIsoJakarta(),
      recorded_by: req.user!.user_id,
      notes: String(notes || ''),
    };

    await db.withSerializedWrite(['STUDENT_RIDE_EVENTS'], 'RECORD_RIDE_EVENT', undefined, async (tables) => ({
      updated: { STUDENT_RIDE_EVENTS: [record, ...(tables.STUDENT_RIDE_EVENTS || [])] },
      result: record,
      recordId: record.event_id,
    }));

    return res.status(201).json({ event: record });
  } catch {
    return res.status(500).json({ error: 'Gagal mencatat konfirmasi naik/turun.' });
  }
});

apiRouter.post('/care/handover', requirePermission('star_care', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { trip_id, student_id, receiver_type, receiver_name, notes } = req.body || {};
    if (!trip_id || !student_id || !receiver_type) {
      return res.status(400).json({ error: 'Data serah terima wajib dilengkapi.' });
    }
    const isFailed = receiver_type === 'Belum berhasil diserahterimakan';
    const record = {
      handover_id: `HND-${generateId().slice(0, 8).toUpperCase()}`,
      trip_id: String(trip_id),
      student_id: String(student_id),
      receiver_type: String(receiver_type),
      receiver_name: String(receiver_name || ''),
      handover_time: nowIsoJakarta(),
      handover_status: isFailed ? 'Eskalasi' : 'Terkonfirmasi',
      recorded_by: req.user!.user_id,
      notes: String(notes || ''),
    };

    await db.withSerializedWrite(['STUDENT_HANDOVERS'], 'RECORD_HANDOVER', undefined, async (tables) => ({
      updated: { STUDENT_HANDOVERS: [record, ...(tables.STUDENT_HANDOVERS || [])] },
      result: record,
      recordId: record.handover_id,
    }));

    if (isFailed) {
      await db.createNotification({
        recipientUserId: 'ALL_ADMIN',
        category: 'Serah terima belum lengkap',
        title: 'Eskalasi Serah Terima Siswa',
        message: `Siswa ${student_id} belum berhasil diserahterimakan pada perjalanan ${trip_id}.`,
        relatedRecordId: record.handover_id,
      });
    }

    return res.status(201).json({ handover: record });
  } catch {
    return res.status(500).json({ error: 'Gagal mencatat serah terima siswa.' });
  }
});

apiRouter.post('/care/incidents', requirePermission('incidents', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    const record = {
      incident_id: `INC-${generateId().slice(0, 8).toUpperCase()}`,
      trip_id: String(body.trip_id || ''),
      incident_date: String(body.incident_date || todayJakartaDate()),
      incident_time: String(body.incident_time || new Date().toTimeString().slice(0, 5)),
      vehicle_id: String(body.vehicle_id || ''),
      driver_id: String(body.driver_id || req.user!.driver_id || ''),
      assistant_id: String(body.assistant_id || req.user!.assistant_id || ''),
      route_id: String(body.route_id || ''),
      category: String(body.category || 'Lainnya'),
      priority: String(body.priority || 'Sedang'),
      description: String(body.description || ''),
      initial_action: String(body.initial_action || ''),
      assigned_to: String(body.assigned_to || 'Admin General Affairs'),
      followup_action: String(body.followup_action || ''),
      status: String(body.status || 'Dilaporkan'),
      resolved_at: '',
    };

    await db.withSerializedWrite(['INCIDENTS'], 'CREATE_INCIDENT', undefined, async (tables) => ({
      updated: { INCIDENTS: [record, ...(tables.INCIDENTS || [])] },
      result: record,
      recordId: record.incident_id,
    }));

    await db.createNotification({
      recipientUserId: 'ALL_ADMIN',
      category: 'Insiden baru',
      title: `Laporan Kendala (${record.priority}): ${record.category}`,
      message: record.description.slice(0, 140),
      relatedRecordId: record.incident_id,
    });

    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'CREATE_INCIDENT',
      module: 'incidents',
      recordId: record.incident_id,
      newValue: record,
    });

    return res.status(201).json({ incident: record });
  } catch {
    return res.status(500).json({ error: 'Gagal melaporkan kendala.' });
  }
});

apiRouter.put('/care/incidents/:id', requirePermission('incidents', 'can_update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id;
    const body = req.body || {};
    const updated = await db.withSerializedWrite(['INCIDENTS'], 'UPDATE_INCIDENT', undefined, async (tables) => {
      const list = tables.INCIDENTS || [];
      const idx = list.findIndex((i) => i.incident_id === id);
      if (idx === -1) throw new Error('NOT_FOUND');
      const next = {
        ...list[idx],
        ...body,
        incident_id: id,
        resolved_at: body.status === 'Selesai' && !list[idx].resolved_at ? nowIsoJakarta() : list[idx].resolved_at,
      };
      const copy = [...list];
      copy[idx] = next;
      return { updated: { INCIDENTS: copy }, result: next, recordId: id };
    });

    return res.json({ incident: updated });
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_FOUND') return res.status(404).json({ error: 'Insiden tidak ditemukan.' });
    return res.status(500).json({ error: 'Gagal memperbarui status insiden.' });
  }
});
