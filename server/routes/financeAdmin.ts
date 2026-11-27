import { Router, Response } from 'express';
import {
  generateId,
  hashPassword,
  nowIsoJakarta,
  todayJakartaDate,
} from '../auth/crypto';
import {
  AuthenticatedRequest,
  requireAuth,
  requirePermission,
  stripUserSecrets,
} from '../auth/middleware';
import { db } from '../sheets/store';

export const financeAdminRouter = Router();

financeAdminRouter.use(requireAuth);

// ============================================================================
// BILLING RULES & SIMULATION
// ============================================================================
financeAdminRouter.get('/finance/overview', requirePermission('invoices', 'can_read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const period = (req.query.period as string) || todayJakartaDate().slice(0, 7);
    const tables = await db.readTables([
      'BILLING_RULES', 'INVOICES', 'INVOICE_ITEMS', 'FEE_RULES',
      'LAZUARDI_FEES', 'PAYMENTS', 'STUDENTS', 'DRIVERS', 'VEHICLES',
      'TARIFFS', 'ASSIGNMENTS', 'SERVICE_TYPES', 'SETTINGS'
    ]);

    const settings: Record<string, string> = {};
    for (const s of tables.SETTINGS || []) settings[s.setting_key] = s.setting_value;

    return res.json({
      period,
      billingRules: tables.BILLING_RULES || [],
      invoices: tables.INVOICES || [],
      invoiceItems: tables.INVOICE_ITEMS || [],
      feeRules: tables.FEE_RULES || [],
      fees: tables.LAZUARDI_FEES || [],
      payments: tables.PAYMENTS || [],
      students: tables.STUDENTS || [],
      drivers: tables.DRIVERS || [],
      vehicles: tables.VEHICLES || [],
      tariffs: tables.TARIFFS || [],
      assignments: tables.ASSIGNMENTS || [],
      serviceTypes: tables.SERVICE_TYPES || [],
      settings,
    });
  } catch {
    return res.status(500).json({ error: 'Gagal memuat data keuangan.' });
  }
});

financeAdminRouter.post('/finance/billing-rules', requirePermission('billing_rules', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    const record = {
      rule_id: `BRL-${generateId().slice(0, 6).toUpperCase()}`,
      rule_name: String(body.rule_name || ''),
      service_id: String(body.service_id || ''),
      calculation_method: String(body.calculation_method || 'Tarif tetap'),
      condition_type: String(body.condition_type || 'Default reguler'),
      minimum_value: String(body.minimum_value || '0'),
      maximum_value: String(body.maximum_value || '999'),
      percentage: String(body.percentage || '100'),
      fixed_amount: String(body.fixed_amount || '0'),
      priority: String(body.priority || '10'),
      effective_from: String(body.effective_from || todayJakartaDate()),
      effective_until: String(body.effective_until || ''),
      status: String(body.status || 'Draft'),
    };
    await db.withSerializedWrite(['BILLING_RULES'], 'CREATE_BILLING_RULE', undefined, async (tables) => ({
      updated: { BILLING_RULES: [record, ...(tables.BILLING_RULES || [])] },
      result: record,
      recordId: record.rule_id,
    }));
    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'CREATE_BILLING_RULE',
      module: 'billing_rules',
      recordId: record.rule_id,
      newValue: record,
    });
    return res.status(201).json({ rule: record });
  } catch {
    return res.status(500).json({ error: 'Gagal menyimpan aturan billing.' });
  }
});

financeAdminRouter.put('/finance/billing-rules/:id', requirePermission('billing_rules', 'can_update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id;
    const body = req.body || {};
    const updated = await db.withSerializedWrite(['BILLING_RULES'], 'UPDATE_BILLING_RULE', undefined, async (tables) => {
      const list = tables.BILLING_RULES || [];
      const idx = list.findIndex((r) => r.rule_id === id);
      if (idx === -1) throw new Error('NOT_FOUND');
      const next = { ...list[idx], ...body, rule_id: id };
      const copy = [...list];
      copy[idx] = next;
      return { updated: { BILLING_RULES: copy }, result: next, recordId: id };
    });
    return res.json({ rule: updated });
  } catch {
    return res.status(500).json({ error: 'Gagal memperbarui aturan billing.' });
  }
});

financeAdminRouter.post('/finance/simulate', requirePermission('invoices', 'can_read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { period, ruleIds } = req.body || {};
    const targetPeriod = String(period || todayJakartaDate().slice(0, 7));
    const tables = await db.readTables([
      'STUDENTS', 'ASSIGNMENTS', 'TARIFFS', 'BILLING_RULES',
      'DAILY_ATTENDANCE', 'OPERATIONAL_CALENDAR', 'SERVICE_TYPES'
    ]);

    const tariffMap = new Map((tables.TARIFFS || []).map((t) => [t.tariff_id, t]));
    const serviceMap = new Map((tables.SERVICE_TYPES || []).map((s) => [s.service_id, s]));
    const rules = (tables.BILLING_RULES || []).filter((r) =>
      Array.isArray(ruleIds) && ruleIds.length > 0 ? ruleIds.includes(r.rule_id) : r.status === 'Aktif'
    );
    const opDaysCount = (tables.OPERATIONAL_CALENDAR || []).filter(
      (c) => c.date.startsWith(targetPeriod) && c.operational_status === 'Operasional'
    ).length || 20;

    const periodAtt = (tables.DAILY_ATTENDANCE || []).filter((a) => a.date.startsWith(targetPeriod));
    const activeStudents = (tables.STUDENTS || []).filter((s) => s.status === 'Aktif');

    const simulation = activeStudents.map((s) => {
      const stuAsg = (tables.ASSIGNMENTS || []).filter((a) => a.student_id === s.student_id && a.status === 'Aktif');
      const primary = stuAsg[0];
      const tariff = primary ? tariffMap.get(primary.tariff_id) : undefined;
      const baseAmount = Number(tariff?.base_amount || 0);
      const stuAtt = periodAtt.filter((a) => a.student_id === s.student_id);
      const totalB = stuAtt.filter((a) => a.direction === 'B' && a.attendance_status === 'Menggunakan layanan').length;
      const totalP = stuAtt.filter((a) => a.direction === 'P' && a.attendance_status === 'Menggunakan layanan').length;
      const totalTrips = totalB + totalP;

      let appliedRuleName = 'Tarif Dasar 100% (Default)';
      let computedAmount = baseAmount;
      let appliedPct = 100;

      const matchingRules = rules
        .filter((r) => !primary || !r.service_id || r.service_id === primary.service_id)
        .sort((a, b) => Number(a.priority) - Number(b.priority));

      for (const r of matchingRules) {
        const minV = Number(r.minimum_value || 0);
        const maxV = Number(r.maximum_value || 999);
        if (r.calculation_method === 'Tarif bertingkat' || r.calculation_method === 'Persentase tarif dasar') {
          if (totalTrips >= minV && totalTrips <= maxV) {
            appliedPct = Number(r.percentage || 100);
            computedAmount = Math.round((baseAmount * appliedPct) / 100);
            appliedRuleName = `${r.rule_name} (${appliedPct}%)`;
            break;
          }
        } else if (r.calculation_method === 'Prorata') {
          const activeRatio = Math.min(1, Math.max(0.1, opDaysCount > 0 ? totalTrips / (opDaysCount * 2) : 1));
          computedAmount = Math.round(baseAmount * activeRatio);
          appliedPct = Math.round(activeRatio * 100);
          appliedRuleName = `${r.rule_name} (Prorata)`;
          break;
        } else if (r.calculation_method === 'Tarif tetap') {
          appliedPct = Number(r.percentage || 100);
          computedAmount = Math.round((baseAmount * appliedPct) / 100);
          appliedRuleName = r.rule_name;
          break;
        }
      }

      return {
        student_id: s.student_id,
        full_name: s.full_name,
        school_unit: s.school_unit,
        service_code: primary ? serviceMap.get(primary.service_id)?.service_code || 'BP' : '-',
        assignment_id: primary?.assignment_id || '',
        base_amount: baseAmount,
        total_b: totalB,
        total_p: totalP,
        total_trips: totalTrips,
        applied_pct: appliedPct,
        computed_amount: computedAmount,
        applied_rule: appliedRuleName,
        tariff_snapshot: tariff ? `${tariff.tariff_id}: ${tariff.tariff_name} (${baseAmount})` : 'Tarif belum diset',
      };
    });

    const unfilledAttendance = periodAtt.filter((a) => a.attendance_status === 'Belum diisi').length;

    return res.json({
      period: targetPeriod,
      operationalDays: opDaysCount,
      completenessWarning: unfilledAttendance > 0 ? `${unfilledAttendance} entri absensi belum diisi pada periode ini.` : null,
      simulation,
    });
  } catch {
    return res.status(500).json({ error: 'Gagal menjalankan simulasi tagihan.' });
  }
});

// Generate Monthly Invoices (Prevents duplicate invoices per student + period!)
financeAdminRouter.post('/finance/invoices/generate', requirePermission('invoices', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { period, items, idempotencyKey } = req.body || {};
    const targetPeriod = String(period || todayJakartaDate().slice(0, 7));
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Tidak ada item simulasi tagihan untuk di-generate.' });
    }

    const result = await db.withSerializedWrite(
      ['INVOICES', 'INVOICE_ITEMS', 'SETTINGS'],
      'GENERATE_INVOICES',
      idempotencyKey,
      async (tables) => {
        const invoices = [...(tables.INVOICES || [])];
        const invItems = [...(tables.INVOICE_ITEMS || [])];
        const academicYear = (tables.SETTINGS || []).find((s) => s.setting_key === 'active_academic_year')?.setting_value || '2026/2027';

        let created = 0;
        let skipped = 0;
        const [yr, mo] = targetPeriod.split('-');

        for (const item of items) {
          const exists = invoices.find(
            (inv) =>
              inv.student_id === item.student_id &&
              inv.billing_period === targetPeriod &&
              inv.status !== 'Dibatalkan'
          );
          if (exists) {
            skipped++;
            continue;
          }
          const seq = String(invoices.length + 1).padStart(4, '0');
          const invoiceId = `INV-${targetPeriod}-${generateId().slice(0, 6).toUpperCase()}`;
          invoices.unshift({
            invoice_id: invoiceId,
            invoice_number: `STAR/${yr}/${mo}/${seq}`,
            student_id: String(item.student_id),
            billing_period: targetPeriod,
            academic_year: academicYear,
            base_amount: String(item.base_amount || 0),
            adjustment_amount: '0',
            discount_amount: '0',
            total_amount: String(item.computed_amount || 0),
            status: 'Draft',
            finalized_by: '',
            finalized_at: '',
            notes: `Generated dari aturan: ${item.applied_rule || 'Default'}`,
          });

          invItems.unshift({
            invoice_item_id: `IVI-${generateId().slice(0, 8).toUpperCase()}`,
            invoice_id: invoiceId,
            assignment_id: String(item.assignment_id || ''),
            tariff_snapshot: String(item.tariff_snapshot || ''),
            rule_snapshot: String(item.applied_rule || ''),
            quantity: '1',
            amount: String(item.computed_amount || 0),
            notes: `Perjalanan B:${item.total_b || 0} P:${item.total_p || 0}`,
          });
          created++;
        }

        return {
          updated: { INVOICES: invoices, INVOICE_ITEMS: invItems },
          result: { created, skipped, period: targetPeriod },
          recordId: targetPeriod,
        };
      }
    );

    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'GENERATE_INVOICES',
      module: 'invoices',
      recordId: targetPeriod,
      newValue: result,
    });

    return res.json(result);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('DUPLICATE_OPERATION:')) {
      return res.status(409).json({ error: 'Proses generate tagihan ini sudah dijalankan sebelumnya.' });
    }
    return res.status(500).json({ error: 'Gagal membuat draft tagihan bulanan.' });
  }
});

financeAdminRouter.put('/finance/invoices/:id', requirePermission('invoices', 'can_update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id;
    const { adjustment_amount, discount_amount, status, notes, reason } = req.body || {};

    const updated = await db.withSerializedWrite(['INVOICES'], 'UPDATE_INVOICE', undefined, async (tables) => {
      const list = tables.INVOICES || [];
      const idx = list.findIndex((i) => i.invoice_id === id);
      if (idx === -1) throw new Error('NOT_FOUND');
      const old = list[idx];
      if (old.status === 'Final') {
        throw new Error('INVOICE_FINALIZED');
      }

      const base = Number(old.base_amount) || 0;
      const adj = adjustment_amount !== undefined ? Number(adjustment_amount) : Number(old.adjustment_amount) || 0;
      const disc = discount_amount !== undefined ? Number(discount_amount) : Number(old.discount_amount) || 0;
      const nextTotal = Math.max(0, base + adj - disc);
      const nextStatus = status || old.status;

      const next = {
        ...old,
        adjustment_amount: String(adj),
        discount_amount: String(disc),
        total_amount: String(nextTotal),
        status: nextStatus,
        notes: notes !== undefined ? String(notes) : old.notes,
        finalized_by: nextStatus === 'Final' ? req.user!.user_id : old.finalized_by,
        finalized_at: nextStatus === 'Final' ? nowIsoJakarta() : old.finalized_at,
      };
      const copy = [...list];
      copy[idx] = next;
      return { updated: { INVOICES: copy }, result: { old, next }, recordId: id };
    });

    await db.appendAudit({
      userId: req.user!.user_id,
      action: updated.next.status === 'Final' ? 'FINALIZE_INVOICE' : 'UPDATE_INVOICE',
      module: 'invoices',
      recordId: id,
      oldValue: { total: updated.old.total_amount, status: updated.old.status },
      newValue: { total: updated.next.total_amount, status: updated.next.status },
      reason: String(reason || ''),
    });

    return res.json({ invoice: updated.next });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'NOT_FOUND') return res.status(404).json({ error: 'Invoice tidak ditemukan.' });
    if (msg === 'INVOICE_FINALIZED') {
      return res.status(403).json({
        error: 'Invoice berstatus Final sudah terkunci dan tidak dapat diubah.',
      });
    }
    return res.status(500).json({ error: 'Gagal memperbarui invoice.' });
  }
});

// ============================================================================
// FEE LAZUARDI & PAYMENTS
// ============================================================================
financeAdminRouter.post('/finance/fee-rules', requirePermission('fees', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    const record = {
      fee_rule_id: `FRL-${generateId().slice(0, 6).toUpperCase()}`,
      rule_name: String(body.rule_name || ''),
      driver_id: String(body.driver_id || ''),
      vehicle_id: String(body.vehicle_id || ''),
      service_id: String(body.service_id || ''),
      calculation_base: String(body.calculation_base || 'Total tagihan'),
      fee_type: String(body.fee_type || 'Persentase'),
      fee_value: String(body.fee_value || '0'),
      effective_from: String(body.effective_from || todayJakartaDate()),
      effective_until: String(body.effective_until || ''),
      status: String(body.status || 'Draft'),
    };
    await db.withSerializedWrite(['FEE_RULES'], 'CREATE_FEE_RULE', undefined, async (tables) => ({
      updated: { FEE_RULES: [record, ...(tables.FEE_RULES || [])] },
      result: record,
      recordId: record.fee_rule_id,
    }));
    return res.status(201).json({ feeRule: record });
  } catch {
    return res.status(500).json({ error: 'Gagal menyimpan aturan Fee Lazuardi.' });
  }
});

financeAdminRouter.put('/finance/fee-rules/:id', requirePermission('fees', 'can_update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id;
    const updated = await db.withSerializedWrite(['FEE_RULES'], 'UPDATE_FEE_RULE', undefined, async (tables) => {
      const list = tables.FEE_RULES || [];
      const idx = list.findIndex((r) => r.fee_rule_id === id);
      if (idx === -1) throw new Error('NOT_FOUND');
      const next = { ...list[idx], ...(req.body || {}), fee_rule_id: id };
      const copy = [...list];
      copy[idx] = next;
      return { updated: { FEE_RULES: copy }, result: next, recordId: id };
    });
    return res.json({ feeRule: updated });
  } catch {
    return res.status(500).json({ error: 'Gagal memperbarui aturan Fee Lazuardi.' });
  }
});

financeAdminRouter.post('/finance/fees/generate', requirePermission('fees', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { period, feeRuleId } = req.body || {};
    const targetPeriod = String(period || todayJakartaDate().slice(0, 7));

    const out = await db.withSerializedWrite(
      ['INVOICES', 'ASSIGNMENTS', 'FEE_RULES', 'LAZUARDI_FEES'],
      'GENERATE_FEES',
      undefined,
      async (tables) => {
        const invoices = (tables.INVOICES || []).filter((i) => i.billing_period === targetPeriod && i.status !== 'Dibatalkan');
        const rules = tables.FEE_RULES || [];
        const selectedRule = rules.find((r) => r.fee_rule_id === feeRuleId) || rules.find((r) => r.status === 'Aktif') || rules[0];
        if (!selectedRule) throw new Error('NO_FEE_RULE');

        const existingFees = [...(tables.LAZUARDI_FEES || [])];
        let created = 0;

        for (const inv of invoices) {
          if (existingFees.some((f) => f.invoice_id === inv.invoice_id)) continue;
          const asg = (tables.ASSIGNMENTS || []).find((a) => a.student_id === inv.student_id && a.status === 'Aktif');
          const baseVal = selectedRule.calculation_base === 'Tarif dasar' ? Number(inv.base_amount) || 0 : Number(inv.total_amount) || 0;
          const feeAmt =
            selectedRule.fee_type === 'Persentase'
              ? Math.round((baseVal * (Number(selectedRule.fee_value) || 0)) / 100)
              : Number(selectedRule.fee_value) || 0;

          existingFees.unshift({
            fee_id: `FEE-${generateId().slice(0, 8).toUpperCase()}`,
            invoice_id: inv.invoice_id,
            invoice_item_id: '',
            billing_period: targetPeriod,
            driver_id: asg?.driver_id || '',
            vehicle_id: asg?.vehicle_id || '',
            calculation_base: String(baseVal),
            rule_snapshot: `${selectedRule.fee_rule_id}: ${selectedRule.rule_name} (${selectedRule.fee_value}${selectedRule.fee_type === 'Persentase' ? '%' : ' IDR'})`,
            fee_amount: String(feeAmt),
            net_amount: String(Math.max(0, baseVal - feeAmt)),
            status: 'Draft',
          });
          created++;
        }

        return {
          updated: { LAZUARDI_FEES: existingFees },
          result: { created },
          recordId: targetPeriod,
        };
      }
    );

    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'GENERATE_FEES',
      module: 'fees',
      recordId: targetPeriod,
      newValue: out,
    });

    return res.json(out);
  } catch (err) {
    if (err instanceof Error && err.message === 'NO_FEE_RULE') {
      return res.status(400).json({ error: 'Belum ada aturan Fee Lazuardi yang tersedia.' });
    }
    return res.status(500).json({ error: 'Gagal menghitung Fee Lazuardi.' });
  }
});

financeAdminRouter.post('/finance/payments', requirePermission('payments', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    if (!body.invoice_id || !body.amount) {
      return res.status(400).json({ error: 'Invoice dan nominal pembayaran wajib diisi.' });
    }

    const saved = await db.withSerializedWrite(['PAYMENTS', 'INVOICES'], 'RECORD_PAYMENT', undefined, async (tables) => {
      const inv = (tables.INVOICES || []).find((i) => i.invoice_id === body.invoice_id);
      if (!inv) throw new Error('INVOICE_NOT_FOUND');

      const existingPayments = (tables.PAYMENTS || []).filter((p) => p.invoice_id === body.invoice_id);
      const alreadyPaid = existingPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const newTotalPaid = alreadyPaid + Number(body.amount);
      const invTotal = Number(inv.total_amount) || 0;

      const payStatus =
        newTotalPaid <= 0
          ? 'Belum dibayar'
          : newTotalPaid < invTotal
            ? 'Dibayar sebagian'
            : newTotalPaid === invTotal
              ? 'Lunas'
              : 'Lebih bayar';

      const record = {
        payment_id: `PAY-${generateId().slice(0, 8).toUpperCase()}`,
        invoice_id: String(body.invoice_id),
        payment_date: String(body.payment_date || todayJakartaDate()),
        amount: String(body.amount),
        payment_method: String(body.payment_method || 'Transfer Bank'),
        payment_recipient: String(body.payment_recipient || 'Sekolah'),
        reference_number: String(body.reference_number || ''),
        recorded_by: req.user!.user_id,
        status: payStatus,
        notes: String(body.notes || ''),
      };

      return {
        updated: { PAYMENTS: [record, ...(tables.PAYMENTS || [])] },
        result: record,
        recordId: record.payment_id,
      };
    });

    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'RECORD_PAYMENT',
      module: 'payments',
      recordId: saved.payment_id,
      newValue: saved,
    });

    return res.status(201).json({ payment: saved });
  } catch (err) {
    if (err instanceof Error && err.message === 'INVOICE_NOT_FOUND') {
      return res.status(404).json({ error: 'Invoice tidak ditemukan.' });
    }
    return res.status(500).json({ error: 'Gagal mencatat pembayaran.' });
  }
});

// ============================================================================
// ADMINISTRATION: USERS, PERMISSIONS, IMPORT, AUDIT, BACKUP/RESTORE, ROLLOVER, SETTINGS, DB HEALTH
// ============================================================================
financeAdminRouter.get('/admin/users', requirePermission('users', 'can_read'), async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const users = await db.readTable('USERS');
    return res.json({ users: users.map(stripUserSecrets) });
  } catch {
    return res.status(500).json({ error: 'Gagal memuat daftar pengguna.' });
  }
});

financeAdminRouter.post('/admin/users', requirePermission('users', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { full_name, email, username, password, role, driver_id, assistant_id, school_unit } = req.body || {};
    const cleanUsername = String(username || '').trim().toLowerCase();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(full_name || '').trim();
    if (!cleanName || !cleanUsername || !role) {
      return res.status(400).json({ error: 'Nama lengkap, username, dan role wajib diisi.' });
    }
    if (!cleanEmail && (!password || String(password).length < 8)) {
      return res.status(400).json({ error: 'Password awal minimal 8 karakter wajib diisi untuk akun internal.' });
    }

    const created = await db.withSerializedWrite(['USERS'], 'CREATE_USER', undefined, async (tables) => {
      const users = tables.USERS || [];
      if (users.some((u) => u.username.toLowerCase() === cleanUsername)) {
        throw new Error('USERNAME_EXISTS');
      }
      const now = nowIsoJakarta();
      const record = {
        user_id: `USR-${generateId().slice(0, 8).toUpperCase()}`,
        full_name: cleanName,
        email: cleanEmail,
        username: cleanUsername,
        password_hash: password ? hashPassword(String(password)) : '',
        role: String(role),
        driver_id: String(driver_id || ''),
        assistant_id: String(assistant_id || ''),
        school_unit: String(school_unit || 'Semua'),
        status: 'Aktif',
        must_change_password: password ? 'true' : 'false',
        last_login_at: '',
        created_at: now,
        updated_at: now,
      };
      return { updated: { USERS: [record, ...users] }, result: record, recordId: record.user_id };
    });

    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'CREATE_USER',
      module: 'users',
      recordId: created.user_id,
      newValue: { username: created.username, role: created.role },
    });

    // Never return password hash
    return res.status(201).json({ user: stripUserSecrets(created) });
  } catch (err) {
    if (err instanceof Error && err.message === 'USERNAME_EXISTS') {
      return res.status(409).json({ error: 'Username sudah digunakan.' });
    }
    return res.status(500).json({ error: 'Gagal membuat akun pengguna.' });
  }
});

financeAdminRouter.put('/admin/users/:id', requirePermission('users', 'can_update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id;
    const { full_name, email, role, driver_id, assistant_id, school_unit, status, reset_password } = req.body || {};

    const updated = await db.withSerializedWrite(['USERS'], 'UPDATE_USER', undefined, async (tables) => {
      const users = tables.USERS || [];
      const idx = users.findIndex((u) => u.user_id === id);
      if (idx === -1) throw new Error('NOT_FOUND');
      const old = users[idx];
      const next = {
        ...old,
        full_name: full_name !== undefined ? String(full_name) : old.full_name,
        email: email !== undefined ? String(email).toLowerCase() : old.email,
        role: role !== undefined ? String(role) : old.role,
        driver_id: driver_id !== undefined ? String(driver_id) : old.driver_id,
        assistant_id: assistant_id !== undefined ? String(assistant_id) : old.assistant_id,
        school_unit: school_unit !== undefined ? String(school_unit) : old.school_unit,
        status: status !== undefined ? String(status) : old.status,
        password_hash: reset_password ? hashPassword(String(reset_password)) : old.password_hash,
        must_change_password: reset_password ? 'true' : old.must_change_password,
        updated_at: nowIsoJakarta(),
      };
      const copy = [...users];
      copy[idx] = next;
      return { updated: { USERS: copy }, result: { old, next }, recordId: id };
    });

    await db.appendAudit({
      userId: req.user!.user_id,
      action: reset_password ? 'RESET_PASSWORD' : 'UPDATE_USER',
      module: 'users',
      recordId: id,
      oldValue: { role: updated.old.role, status: updated.old.status },
      newValue: { role: updated.next.role, status: updated.next.status },
    });

    return res.json({ user: stripUserSecrets(updated.next) });
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_FOUND') return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return res.status(500).json({ error: 'Gagal memperbarui pengguna.' });
  }
});

financeAdminRouter.get('/admin/permissions', requirePermission('permissions', 'can_read'), async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const permissions = await db.readTable('ROLE_PERMISSIONS');
    return res.json({ permissions });
  } catch {
    return res.status(500).json({ error: 'Gagal memuat matriks hak akses.' });
  }
});

financeAdminRouter.put('/admin/permissions', requirePermission('permissions', 'can_update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { permission_id, can_read, can_create, can_update, can_delete, can_export } = req.body || {};
    const updated = await db.withSerializedWrite(['ROLE_PERMISSIONS'], 'UPDATE_PERMISSION', undefined, async (tables) => {
      const list = tables.ROLE_PERMISSIONS || [];
      const idx = list.findIndex((p) => p.permission_id === permission_id);
      if (idx === -1) throw new Error('NOT_FOUND');
      const next = {
        ...list[idx],
        can_read: String(Boolean(can_read)),
        can_create: String(Boolean(can_create)),
        can_update: String(Boolean(can_update)),
        can_delete: String(Boolean(can_delete)),
        can_export: String(Boolean(can_export)),
      };
      const copy = [...list];
      copy[idx] = next;
      return { updated: { ROLE_PERMISSIONS: copy }, result: next, recordId: permission_id };
    });

    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'UPDATE_ROLE_PERMISSION',
      module: 'permissions',
      recordId: permission_id,
      newValue: updated,
    });

    return res.json({ permission: updated });
  } catch {
    return res.status(500).json({ error: 'Gagal memperbarui hak akses.' });
  }
});

// Excel Import Commit Endpoint (Idempotent + Deduplicated + Conflict Resolution)
financeAdminRouter.post('/admin/import/commit', requirePermission('import', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      fileName,
      worksheetName,
      importMode,
      period,
      conflictStrategy,
      rows,
      idempotencyKey,
    } = req.body || {};

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'Tidak ada baris valid untuk diimpor.' });
    }

    const summary = await db.withSerializedWrite(
      ['STUDENTS', 'GUARDIANS', 'DRIVERS', 'VEHICLES', 'ASSIGNMENTS', 'DAILY_ATTENDANCE', 'IMPORT_LOGS'],
      'IMPORT_EXCEL',
      idempotencyKey,
      async (tables) => {
        const students = [...(tables.STUDENTS || [])];
        const guardians = [...(tables.GUARDIANS || [])];
        const drivers = [...(tables.DRIVERS || [])];
        const vehicles = [...(tables.VEHICLES || [])];
        const assignments = [...(tables.ASSIGNMENTS || [])];
        const attendance = [...(tables.DAILY_ATTENDANCE || [])];
        const now = nowIsoJakarta();

        let successRows = 0;
        let skippedRows = 0;
        let conflictRows = 0;

        for (const r of rows) {
          const cleanName = String(r.fullName || '').trim();
          if (!cleanName) {
            skippedRows++;
            continue;
          }

          // Match by external school ID first (never merge purely by name without confirmation)
          const cleanExtId = String(r.schoolStudentId || '').trim();
          let existingStudent = cleanExtId && !cleanExtId.toLowerCase().startsWith('new')
            ? students.find((s) => s.school_student_id === cleanExtId)
            : undefined;

          if (!existingStudent && conflictStrategy === 'merge_by_name') {
            existingStudent = students.find((s) => s.full_name.toLowerCase() === cleanName.toLowerCase());
          }

          let studentId = existingStudent?.student_id || '';
          if (existingStudent) {
            conflictRows++;
            if (conflictStrategy === 'skip' || conflictStrategy === 'keep_old') {
              skippedRows++;
              continue;
            }
            if (conflictStrategy === 'use_new' || conflictStrategy === 'merge_by_name') {
              const idx = students.findIndex((s) => s.student_id === existingStudent!.student_id);
              students[idx] = {
                ...existingStudent,
                nickname: String(r.nickname || existingStudent.nickname),
                class_name: String(r.className || existingStudent.class_name),
                pickup_address: String(r.address || existingStudent.pickup_address),
                updated_at: now,
              };
            }
          } else {
            studentId = `STD-${generateId().slice(0, 8).toUpperCase()}`;
            const isTemp = !cleanExtId || cleanExtId.toLowerCase() === 'new';
            students.push({
              student_id: studentId,
              school_student_id: isTemp ? `TMP-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}` : cleanExtId,
              full_name: cleanName,
              nickname: String(r.nickname || cleanName.split(' ')[0]),
              school_unit: String(r.schoolUnit || 'SD'),
              grade: String(r.grade || ''),
              class_name: String(r.className || ''),
              academic_year: String(r.academicYear || '2026/2027'),
              pickup_address: String(r.address || ''),
              dropoff_address: 'Kampus Lazuardi',
              area_id: '',
              start_date: String(r.startDate || todayJakartaDate()),
              end_date: '',
              status: 'Aktif',
              notes: String(r.notes || ''),
              assistance_notes: '',
              needs_id_verification: isTemp ? 'true' : 'false',
              version: '1',
              created_at: now,
              updated_at: now,
            });
          }

          // Guardian phone (stored strictly as string preserving leading zero)
          if (r.phone && !guardians.some((g) => g.student_id === studentId && g.phone === String(r.phone))) {
            guardians.push({
              guardian_id: `GRD-${generateId().slice(0, 8).toUpperCase()}`,
              student_id: studentId,
              full_name: `Wali ${r.nickname || cleanName}`,
              relationship: 'Orang Tua/Wali',
              phone: String(r.phone),
              whatsapp: String(r.phone).startsWith('0') ? `62${String(r.phone).slice(1)}` : String(r.phone),
              email: '',
              is_primary: 'true',
              emergency_contact: 'true',
              authorized_receiver: 'true',
              status: 'Aktif',
              notes: 'Diimpor dari Excel',
            });
          }

          // Driver & Vehicle normalization (separate status like OFF)
          let driverId = '';
          if (r.driverName) {
            const cleanDriver = String(r.driverName).trim();
            let drv = drivers.find((d) => d.full_name.toLowerCase() === cleanDriver.toLowerCase() || d.nickname.toLowerCase() === cleanDriver.toLowerCase());
            if (!drv) {
              driverId = `DRV-${generateId().slice(0, 6).toUpperCase()}`;
              drv = {
                driver_id: driverId,
                full_name: cleanDriver,
                nickname: cleanDriver,
                phone: '',
                address: '',
                license_number: '',
                license_type: 'SIM A',
                license_expiry: '',
                employment_type: 'Mitra',
                start_date: todayJakartaDate(),
                primary_vehicle_id: '',
                service_area_id: '',
                status: 'Aktif',
                notes: 'Auto-created saat import Excel',
              };
              drivers.push(drv);
            } else {
              driverId = drv.driver_id;
            }
          }

          let vehicleId = '';
          if (r.vehicleCode) {
            const rawCode = String(r.vehicleCode).trim().toUpperCase().replace(/\s+/g, ' ');
            const isOff = /\bOFF\b/i.test(rawCode);
            const normalizedCode = rawCode.replace(/\bOFF\b/gi, '').trim();
            if (normalizedCode) {
              let veh = vehicles.find((v) => v.vehicle_code.toUpperCase() === normalizedCode);
              if (!veh) {
                vehicleId = `VEH-${generateId().slice(0, 6).toUpperCase()}`;
                veh = {
                  vehicle_id: vehicleId,
                  vehicle_code: normalizedCode,
                  plate_number: '',
                  brand: '',
                  model: '',
                  vehicle_type: 'MPV',
                  year: '',
                  color: '',
                  capacity: '7',
                  ownership_type: 'Mitra',
                  owner_name: '',
                  primary_driver_id: driverId,
                  assistant_id: '',
                  registration_expiry: '',
                  inspection_expiry: '',
                  status: isOff ? 'Off' : 'Aktif',
                  notes: isOff ? 'Ditandai Off pada file sumber' : '',
                };
                vehicles.push(veh);
              } else {
                vehicleId = veh.vehicle_id;
              }
            }
          }

          // Assignment creation if Full Migration or Penempatan Siswa
          if ((importMode === 'Full Migration' || importMode === 'Penempatan Siswa') && vehicleId) {
            const dirs: Array<'B' | 'P'> = r.serviceCode === 'B' ? ['B'] : r.serviceCode === 'P' ? ['P'] : ['B', 'P'];
            for (const d of dirs) {
              if (!assignments.some((a) => a.student_id === studentId && a.direction === d && a.status === 'Aktif')) {
                assignments.push({
                  assignment_id: `ASG-${generateId().slice(0, 8).toUpperCase()}`,
                  student_id: studentId,
                  service_id: r.serviceCode === 'B' ? 'SRV-B' : r.serviceCode === 'P' ? 'SRV-P' : 'SRV-BP',
                  vehicle_id: vehicleId,
                  driver_id: driverId,
                  assistant_id: '',
                  route_id: '',
                  tariff_id: '',
                  direction: d,
                  pickup_order: String(successRows + 1),
                  effective_from: String(r.startDate || todayJakartaDate()),
                  effective_until: '',
                  status: 'Aktif',
                });
              }
            }
          }

          // Attendance records (only valid days in selected period, never blank -> absent!)
          if ((importMode === 'Full Migration' || importMode === 'Absensi') && Array.isArray(r.attendanceEntries)) {
            for (const att of r.attendanceEntries) {
              if (!att.status || att.status === 'Kosong') continue;
              const existsAtt = attendance.some(
                (a) => a.student_id === studentId && a.date === att.date && a.direction === att.direction
              );
              if (!existsAtt) {
                attendance.push({
                  attendance_id: `ATT-${att.date}-${studentId}-${att.direction}`,
                  trip_id: '',
                  student_id: studentId,
                  assignment_id: '',
                  date: att.date,
                  direction: att.direction,
                  vehicle_id: vehicleId,
                  driver_id: driverId,
                  assistant_id: '',
                  attendance_status: att.status,
                  recorded_at: now,
                  recorded_by: req.user!.user_id,
                  verification_status: 'Terverifikasi',
                  verified_by: req.user!.user_id,
                  notes: `Import ${period || ''}`,
                });
              }
            }
          }

          successRows++;
        }

        const importLog = {
          import_id: `IMP-${generateId().slice(0, 8).toUpperCase()}`,
          file_name: String(fileName || 'upload.xlsx'),
          worksheet_name: String(worksheetName || 'Sheet1'),
          import_type: String(importMode || 'Full Migration'),
          imported_by: req.user!.user_id,
          imported_at: now,
          total_rows: String(rows.length),
          success_rows: String(successRows),
          skipped_rows: String(skippedRows),
          conflict_rows: String(conflictRows),
          status: skippedRows > 0 ? 'Sebagian' : 'Berhasil',
        };

        return {
          updated: {
            STUDENTS: students,
            GUARDIANS: guardians,
            DRIVERS: drivers,
            VEHICLES: vehicles,
            ASSIGNMENTS: assignments,
            DAILY_ATTENDANCE: attendance,
            IMPORT_LOGS: [importLog, ...(tables.IMPORT_LOGS || [])],
          },
          result: importLog,
          recordId: importLog.import_id,
        };
      }
    );

    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'IMPORT_EXCEL',
      module: 'import',
      recordId: summary.import_id,
      newValue: summary,
    });

    return res.json({ importLog: summary });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('DUPLICATE_OPERATION:')) {
      return res.status(409).json({ error: 'Proses import ini sudah selesai diproses sebelumnya.' });
    }
    return res.status(500).json({ error: 'Gagal memproses import data Excel.' });
  }
});

financeAdminRouter.get('/admin/import/logs', requirePermission('import', 'can_read'), async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const logs = await db.readTable('IMPORT_LOGS');
    return res.json({ logs });
  } catch {
    return res.status(500).json({ error: 'Gagal memuat riwayat import.' });
  }
});

financeAdminRouter.get('/admin/audit-logs', requirePermission('audit', 'can_read'), async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const logs = await db.readTable('AUDIT_LOGS');
    return res.json({ logs: [...logs].reverse() });
  } catch {
    return res.status(500).json({ error: 'Gagal memuat audit log.' });
  }
});

financeAdminRouter.get('/admin/backup', requirePermission('backup', 'can_export'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const dump = await db.exportFullBackup();
    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'EXPORT_BACKUP',
      module: 'backup',
      recordId: 'FULL',
      reason: 'Backup manual database STAR',
    });
    return res.json(dump);
  } catch {
    return res.status(500).json({ error: 'Gagal membuat backup database.' });
  }
});

financeAdminRouter.post('/admin/restore', requirePermission('backup', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { worksheets } = req.body || {};
    if (!worksheets || typeof worksheets !== 'object') {
      return res.status(400).json({ error: 'Format file backup tidak valid.' });
    }
    const result = await db.restoreBackup(worksheets, req.user!.user_id);
    return res.json({ ok: true, ...result });
  } catch {
    return res.status(500).json({ error: 'Gagal melakukan restore database.' });
  }
});

// Academic Year Rollover (copies active verified master data, NEVER invoices or attendance!)
financeAdminRouter.post('/admin/rollover', requirePermission('backup', 'can_create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { newAcademicYear } = req.body || {};
    if (!newAcademicYear) {
      return res.status(400).json({ error: 'Tahun ajaran baru wajib diisi (contoh: 2027/2028).' });
    }

    const result = await db.withSerializedWrite(['STUDENTS', 'SETTINGS'], 'ACADEMIC_ROLLOVER', undefined, async (tables) => {
      const now = nowIsoJakarta();
      const updatedStudents = (tables.STUDENTS || []).map((s) =>
        s.status === 'Aktif'
          ? { ...s, academic_year: String(newAcademicYear), updated_at: now }
          : s
      );
      const updatedSettings = (tables.SETTINGS || []).map((st) =>
        st.setting_key === 'active_academic_year'
          ? { ...st, setting_value: String(newAcademicYear), updated_by: req.user!.user_id, updated_at: now }
          : st
      );

      return {
        updated: { STUDENTS: updatedStudents, SETTINGS: updatedSettings },
        result: { rolledStudents: updatedStudents.filter((s) => s.status === 'Aktif').length, newAcademicYear },
        recordId: String(newAcademicYear),
      };
    });

    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'ACADEMIC_ROLLOVER',
      module: 'backup',
      recordId: String(newAcademicYear),
      newValue: result,
      reason: 'Rollover tahun ajaran baru tanpa menyalin absensi/invoice historis',
    });

    return res.json(result);
  } catch {
    return res.status(500).json({ error: 'Gagal melakukan rollover tahun ajaran.' });
  }
});

financeAdminRouter.get('/admin/settings', requirePermission('settings', 'can_read'), async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await db.readTable('SETTINGS');
    return res.json({ settings: rows });
  } catch {
    return res.status(500).json({ error: 'Gagal memuat pengaturan sistem.' });
  }
});

financeAdminRouter.put('/admin/settings', requirePermission('settings', 'can_update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { updates } = req.body || {};
    if (!updates || typeof updates !== 'object') {
      return res.status(400).json({ error: 'Format pembaruan pengaturan tidak valid.' });
    }

    await db.withSerializedWrite(['SETTINGS'], 'UPDATE_SETTINGS', undefined, async (tables) => {
      const list = [...(tables.SETTINGS || [])];
      const now = nowIsoJakarta();
      for (const [k, v] of Object.entries(updates)) {
        const idx = list.findIndex((s) => s.setting_key === k);
        if (idx >= 0) {
          list[idx] = { ...list[idx], setting_value: String(v ?? ''), updated_by: req.user!.user_id, updated_at: now };
        } else {
          list.push({ setting_key: k, setting_value: String(v ?? ''), description: '', updated_by: req.user!.user_id, updated_at: now });
        }
      }
      return { updated: { SETTINGS: list }, result: list, recordId: 'SETTINGS' };
    });

    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'UPDATE_SETTINGS',
      module: 'settings',
      recordId: 'SETTINGS',
      newValue: updates,
    });

    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Gagal menyimpan pengaturan sistem.' });
  }
});

financeAdminRouter.get('/admin/database/health', requirePermission('settings', 'can_read'), async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const health = await db.checkDatabaseHealth();
    return res.json(health);
  } catch (err) {
    return res.status(500).json({
      mode: db.getMode(),
      connected: false,
      error: err instanceof Error ? err.message : 'Gagal memeriksa koneksi Google Sheets.',
    });
  }
});

financeAdminRouter.post('/admin/database/init', requirePermission('settings', 'can_update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { seedDefaults } = req.body || {};
    const result = await db.initializeGoogleSheetsDatabase(Boolean(seedDefaults));
    await db.appendAudit({
      userId: req.user!.user_id,
      action: 'INIT_GOOGLE_SHEETS',
      module: 'settings',
      recordId: 'SPREADSHEET',
      newValue: result,
    });
    return res.json(result);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal menginisialisasi worksheet Google Sheets.',
    });
  }
});

financeAdminRouter.post('/admin/database/create-google-sheet', requirePermission('settings', 'can_update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      createStarGoogleSpreadsheet,
      getOAuthTokenFromContext,
      runWithGoogleOAuthContext,
      setActiveOAuthSpreadsheet,
    } = await import('../sheets/googleClient');
    const { buildDefaultRolePermissions, buildFictionalSeedTables } = await import('../sheets/seedData');

    const oauthToken = getOAuthTokenFromContext();
    if (!oauthToken) {
      return res.status(401).json({
        error: 'Silakan masuk dengan akun Google terlebih dahulu untuk membuat database Google Sheets.',
      });
    }

    const { title, seedMode } = req.body || {};
    const sheetTitle = String(title || 'STAR Lazuardi — Database Operasional').trim().slice(0, 120);
    const modeChoice = seedMode === 'schema_only' ? 'schema_only' : 'current_sandbox';

    let tablesData: Record<string, Record<string, string>[]>;
    if (modeChoice === 'current_sandbox') {
      const current = db.getCurrentSandboxTables();
      tablesData = {};
      for (const [k, v] of Object.entries(current)) {
        tablesData[k] = v.map((r) => ({ ...r }));
      }
    } else {
      const seed = buildFictionalSeedTables();
      tablesData = {
        ROLE_PERMISSIONS: buildDefaultRolePermissions(),
        SERVICE_TYPES: seed.SERVICE_TYPES,
        SETTINGS: seed.SETTINGS,
        SAFETY_CHECKLIST_TEMPLATES: seed.SAFETY_CHECKLIST_TEMPLATES,
        USERS: [],
      };
    }

    // Ensure current authenticated user is present in USERS on the newly created Google Sheet
    const existingUsers = tablesData.USERS || [];
    if (req.user && !existingUsers.some((u) => u.user_id === req.user!.user_id)) {
      const allSandboxUsers = db.getCurrentSandboxTables().USERS || [];
      const fullRecord = allSandboxUsers.find((u) => u.user_id === req.user!.user_id);
      if (fullRecord) {
        tablesData.USERS = [fullRecord, ...existingUsers];
      }
    }

    const created = await createStarGoogleSpreadsheet({
      title: sheetTitle,
      accessToken: oauthToken,
      tablesData,
    });

    setActiveOAuthSpreadsheet({
      spreadsheetId: created.spreadsheetId,
      spreadsheetUrl: created.spreadsheetUrl,
      title: created.title,
      connectedBy: req.user!.email || req.user!.username,
      connectedAt: nowIsoJakarta(),
    });
    db.invalidateCache();

    await runWithGoogleOAuthContext({ oauthToken, spreadsheetIdOverride: created.spreadsheetId }, () =>
      db.appendAudit({
        userId: req.user!.user_id,
        action: 'CREATE_GOOGLE_SHEET_DB',
        module: 'settings',
        recordId: created.spreadsheetId,
        newValue: { title: created.title, worksheetsCreated: created.worksheetsCreated, seedMode: modeChoice },
      })
    );

    return res.status(201).json({
      ok: true,
      ...created,
    });
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal membuat database Google Sheets baru.',
    });
  }
});

financeAdminRouter.post('/admin/database/connect-google-sheet', requirePermission('settings', 'can_update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      getOAuthTokenFromContext,
      getSpreadsheetMetadata,
      runWithGoogleOAuthContext,
      setActiveOAuthSpreadsheet,
    } = await import('../sheets/googleClient');

    const oauthToken = getOAuthTokenFromContext();
    if (!oauthToken) {
      return res.status(401).json({
        error: 'Silakan masuk dengan akun Google terlebih dahulu sebelum menghubungkan spreadsheet.',
      });
    }

    const rawInput = String(req.body?.spreadsheetId || '').trim();
    const urlMatch = rawInput.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    const spreadsheetId = urlMatch ? urlMatch[1] : rawInput;
    if (!spreadsheetId) {
      return res.status(400).json({ error: 'ID atau URL Google Spreadsheet wajib diisi.' });
    }

    const seedDefaults = Boolean(req.body?.seedDefaults);

    const out = await runWithGoogleOAuthContext(
      { oauthToken, spreadsheetIdOverride: spreadsheetId },
      async () => {
        const meta = await getSpreadsheetMetadata();
        setActiveOAuthSpreadsheet({
          spreadsheetId: meta.spreadsheetId,
          spreadsheetUrl: meta.spreadsheetUrl,
          title: meta.title,
          connectedBy: req.user!.email || req.user!.username,
          connectedAt: nowIsoJakarta(),
        });
        db.invalidateCache();
        const initRes = await db.initializeGoogleSheetsDatabase(seedDefaults);
        return { meta, initRes };
      }
    );

    return res.json({
      ok: true,
      spreadsheetId: out.meta.spreadsheetId,
      spreadsheetUrl: out.meta.spreadsheetUrl,
      title: out.meta.title,
      createdWorksheets: out.initRes.createdWorksheets,
      updatedHeaders: out.initRes.updatedHeaders,
    });
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal menghubungkan Google Spreadsheet.',
    });
  }
});

financeAdminRouter.post('/admin/database/disconnect-google-sheet', requirePermission('settings', 'can_update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { setActiveOAuthSpreadsheet } = await import('../sheets/googleClient');
    setActiveOAuthSpreadsheet(null);
    db.invalidateCache();
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Gagal memutus koneksi Google Spreadsheet.' });
  }
});

financeAdminRouter.post('/notifications/read', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { notificationId } = req.body || {};
    await db.withSerializedWrite(['NOTIFICATIONS'], 'MARK_NOTIF_READ', undefined, async (tables) => {
      const list = (tables.NOTIFICATIONS || []).map((n) =>
        !notificationId || n.notification_id === notificationId ? { ...n, is_read: 'true' } : n
      );
      return { updated: { NOTIFICATIONS: list }, result: true, recordId: notificationId || 'ALL' };
    });
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Gagal memperbarui status notifikasi.' });
  }
});

// Audit log for exports
financeAdminRouter.post('/audit/export', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { module, format, description } = req.body || {};
    await db.appendAudit({
      userId: req.user!.user_id,
      action: `EXPORT_${String(format || 'FILE').toUpperCase()}`,
      module: String(module || 'reports'),
      recordId: 'EXPORT',
      reason: String(description || 'Ekspor data laporan'),
    });
    return res.json({ ok: true });
  } catch {
    return res.json({ ok: false });
  }
});
