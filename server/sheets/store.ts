import { generateId, nowIsoJakarta } from '../auth/crypto';
import {
  batchGetWorksheets,
  getSpreadsheetMetadata,
  initializeMissingWorksheetsAndHeaders,
  isGoogleSheetsConfigured,
  writeWorksheetRows,
} from './googleClient';
import { ALL_WORKSHEETS, WORKSHEET_SCHEMAS, WorksheetName } from './schema';
import { buildDefaultRolePermissions, buildFictionalSeedTables } from './seedData';

type RowObject = Record<string, string>;

interface CacheEntry {
  rows: RowObject[];
  fetchedAt: number;
}

const CACHE_TTL_MS = 30_000;

class StarDatabase {
  private sandboxTables: Record<WorksheetName, RowObject[]> | null = null;
  private cache = new Map<WorksheetName, CacheEntry>();
  private writeQueue: Promise<unknown> = Promise.resolve();
  private lastConnectionError: { time: string; message: string } | null = null;
  private autoInitAttempted = false;

  public getMode(): 'google_sheets' | 'sandbox' {
    return isGoogleSheetsConfigured() ? 'google_sheets' : 'sandbox';
  }

  public getLastError() {
    return this.lastConnectionError;
  }

  private ensureSandbox(): Record<WorksheetName, RowObject[]> {
    if (!this.sandboxTables) {
      this.sandboxTables = buildFictionalSeedTables();
    }
    return this.sandboxTables;
  }

  public invalidateCache(worksheets?: WorksheetName[]): void {
    if (!worksheets) {
      this.cache.clear();
      return;
    }
    for (const ws of worksheets) {
      this.cache.delete(ws);
    }
  }

  private parseSheetRows(worksheet: WorksheetName, rawRows: string[][]): RowObject[] {
    if (!rawRows || rawRows.length <= 1) return [];
    const headerRow = rawRows[0].map((h) => String(h ?? '').trim());
    const schemaCols = WORKSHEET_SCHEMAS[worksheet];
    const results: RowObject[] = [];

    for (let i = 1; i < rawRows.length; i++) {
      const cells = rawRows[i];
      if (!cells || cells.every((c) => c === undefined || c === null || String(c).trim() === '')) {
        continue;
      }
      const obj: RowObject = {};
      for (const col of schemaCols) {
        const colIdx = headerRow.indexOf(col);
        const val = colIdx >= 0 ? cells[colIdx] : '';
        obj[col] = val !== undefined && val !== null ? String(val) : '';
      }
      results.push(obj);
    }
    return results;
  }

  public async readTables(worksheets: WorksheetName[]): Promise<Record<WorksheetName, RowObject[]>> {
    if (this.getMode() === 'sandbox') {
      const db = this.ensureSandbox();
      const out = {} as Record<WorksheetName, RowObject[]>;
      for (const ws of worksheets) {
        out[ws] = (db[ws] || []).map((r) => ({ ...r }));
      }
      return out;
    }

    const now = Date.now();
    const out = {} as Record<WorksheetName, RowObject[]>;
    const toFetch: WorksheetName[] = [];

    for (const ws of worksheets) {
      const cached = this.cache.get(ws);
      if (cached && now - cached.fetchedAt < CACHE_TTL_MS) {
        out[ws] = cached.rows.map((r) => ({ ...r }));
      } else {
        toFetch.push(ws);
      }
    }

    if (toFetch.length > 0) {
      try {
        const rawMap = await batchGetWorksheets(toFetch);
        for (const ws of toFetch) {
          const parsed = this.parseSheetRows(ws, rawMap[ws] || []);
          this.cache.set(ws, { rows: parsed, fetchedAt: Date.now() });
          out[ws] = parsed.map((r) => ({ ...r }));
        }
        this.lastConnectionError = null;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal membaca Google Sheets';
        if (!this.autoInitAttempted && /unable to parse range/i.test(msg)) {
          this.autoInitAttempted = true;
          try {
            await this.initializeGoogleSheetsDatabase(false);
            const retryMap = await batchGetWorksheets(toFetch);
            for (const ws of toFetch) {
              const parsed = this.parseSheetRows(ws, retryMap[ws] || []);
              this.cache.set(ws, { rows: parsed, fetchedAt: Date.now() });
              out[ws] = parsed.map((r) => ({ ...r }));
            }
            this.lastConnectionError = null;
            return out;
          } catch {
            // Fall through and record error
          }
        }
        this.lastConnectionError = { time: nowIsoJakarta(), message: msg };
        throw err;
      }
    }

    return out;
  }

  public async readTable(worksheet: WorksheetName): Promise<RowObject[]> {
    const res = await this.readTables([worksheet]);
    return res[worksheet] || [];
  }

  private enqueueWrite<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(fn, fn);
    this.writeQueue = next.catch(() => {});
    return next;
  }

  public async replaceTable(worksheet: WorksheetName, rows: RowObject[]): Promise<void> {
    return this.enqueueWrite(async () => {
      const headers = WORKSHEET_SCHEMAS[worksheet];
      const normalized = rows.map((row) => {
        const obj: RowObject = {};
        for (const h of headers) {
          obj[h] = row[h] !== undefined && row[h] !== null ? String(row[h]) : '';
        }
        return obj;
      });

      if (this.getMode() === 'sandbox') {
        const db = this.ensureSandbox();
        db[worksheet] = normalized;
        return;
      }

      try {
        await writeWorksheetRows(worksheet, headers, normalized);
        this.cache.set(worksheet, { rows: normalized, fetchedAt: Date.now() });
        this.lastConnectionError = null;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menulis ke Google Sheets';
        this.lastConnectionError = { time: nowIsoJakarta(), message: msg };
        throw err;
      }
    });
  }

  /**
   * Executes a serialized read-modify-write transaction with optional idempotency key tracking.
   */
  public async withSerializedWrite<T>(
    worksheets: WorksheetName[],
    operationType: string,
    idempotencyKey: string | undefined,
    handler: (tables: Record<WorksheetName, RowObject[]>) => Promise<{
      updated: Partial<Record<WorksheetName, RowObject[]>>;
      result: T;
      recordId?: string;
    }>
  ): Promise<T> {
    return this.enqueueWrite(async () => {
      const needOps = idempotencyKey ? (['WRITE_OPERATIONS'] as WorksheetName[]) : [];
      const uniqueTargets = Array.from(new Set([...worksheets, ...needOps]));
      const tables = await this.readTables(uniqueTargets);

      if (idempotencyKey) {
        const existingOp = (tables.WRITE_OPERATIONS || []).find(
          (op) => op.idempotency_key === idempotencyKey && op.operation_status === 'COMPLETED'
        );
        if (existingOp) {
          throw new Error(`DUPLICATE_OPERATION:${existingOp.operation_id}`);
        }
      }

      const opId = generateId();
      const opStarted = nowIsoJakarta();

      const { updated, result, recordId } = await handler(tables);

      for (const [wsName, newRows] of Object.entries(updated) as Array<[WorksheetName, RowObject[]]>) {
        if (!newRows) continue;
        const headers = WORKSHEET_SCHEMAS[wsName];
        const normalized = newRows.map((row) => {
          const obj: RowObject = {};
          for (const h of headers) {
            obj[h] = row[h] !== undefined && row[h] !== null ? String(row[h]) : '';
          }
          return obj;
        });

        if (this.getMode() === 'sandbox') {
          this.ensureSandbox()[wsName] = normalized;
        } else {
          await writeWorksheetRows(wsName, headers, normalized);
          this.cache.set(wsName, { rows: normalized, fetchedAt: Date.now() });
        }
      }

      if (idempotencyKey) {
        const opRow: RowObject = {
          operation_id: opId,
          idempotency_key: idempotencyKey,
          operation_type: operationType,
          record_id: recordId || '',
          operation_status: 'COMPLETED',
          created_at: opStarted,
          completed_at: nowIsoJakarta(),
          error_code: '',
        };
        const updatedOps = [...(tables.WRITE_OPERATIONS || []).slice(-400), opRow];
        const opHeaders = WORKSHEET_SCHEMAS.WRITE_OPERATIONS;
        if (this.getMode() === 'sandbox') {
          this.ensureSandbox().WRITE_OPERATIONS = updatedOps;
        } else {
          await writeWorksheetRows('WRITE_OPERATIONS', opHeaders, updatedOps);
          this.cache.set('WRITE_OPERATIONS', { rows: updatedOps, fetchedAt: Date.now() });
        }
      }

      return result;
    });
  }

  public async appendAudit(params: {
    userId: string;
    action: string;
    module: string;
    recordId: string;
    oldValue?: unknown;
    newValue?: unknown;
    reason?: string;
  }): Promise<void> {
    try {
      const existing = await this.readTable('AUDIT_LOGS');
      const row: RowObject = {
        audit_id: generateId(),
        timestamp: nowIsoJakarta(),
        user_id: params.userId,
        action: params.action,
        module: params.module,
        record_id: params.recordId,
        old_value: params.oldValue !== undefined ? JSON.stringify(params.oldValue).slice(0, 1500) : '',
        new_value: params.newValue !== undefined ? JSON.stringify(params.newValue).slice(0, 1500) : '',
        reason: params.reason || '',
      };
      await this.replaceTable('AUDIT_LOGS', [...existing.slice(-999), row]);
    } catch {
      // Never break main flow on secondary audit write failure, but record last error
    }
  }

  public async createNotification(params: {
    recipientUserId: string;
    category: string;
    title: string;
    message: string;
    relatedRecordId?: string;
  }): Promise<void> {
    try {
      const existing = await this.readTable('NOTIFICATIONS');
      const row: RowObject = {
        notification_id: generateId(),
        recipient_user_id: params.recipientUserId,
        category: params.category,
        title: params.title,
        message: params.message,
        related_record_id: params.relatedRecordId || '',
        is_read: 'false',
        created_at: nowIsoJakarta(),
      };
      await this.replaceTable('NOTIFICATIONS', [row, ...existing].slice(0, 500));
    } catch {
      // Non-fatal
    }
  }

  public getCurrentSandboxTables(): Record<WorksheetName, RowObject[]> {
    return this.ensureSandbox();
  }

  public async checkDatabaseHealth() {
    const {
      getActiveOAuthSpreadsheet,
      getOAuthTokenFromContext,
      isServiceAccountConfigured,
    } = await import('./googleClient');

    const oauthSpreadsheet = getActiveOAuthSpreadsheet();
    const hasOAuthToken = Boolean(getOAuthTokenFromContext());
    const serviceAccountReady = isServiceAccountConfigured();

    if (this.getMode() === 'sandbox') {
      const db = this.ensureSandbox();
      return {
        mode: 'sandbox' as const,
        connected: false,
        authType: serviceAccountReady ? 'service_account' : oauthSpreadsheet ? 'oauth' : 'none',
        spreadsheetId: oauthSpreadsheet?.spreadsheetId || '',
        spreadsheetUrl: oauthSpreadsheet?.spreadsheetUrl || '',
        spreadsheetTitle: oauthSpreadsheet
          ? `${oauthSpreadsheet.title} (Menunggu login Google untuk sinkronisasi)`
          : 'Mode Sandbox Lokal (Google Sheets belum dibuat/dihubungkan)',
        oauthSpreadsheet,
        needsSheetsReconnect: Boolean(oauthSpreadsheet && !serviceAccountReady && !hasOAuthToken),
        worksheetsExpected: ALL_WORKSHEETS.length,
        worksheetsPresent: ALL_WORKSHEETS.length,
        missingWorksheets: [] as string[],
        counts: {
          students: db.STUDENTS.length,
          drivers: db.DRIVERS.length,
          vehicles: db.VEHICLES.length,
          invoices: db.INVOICES.length,
        },
        lastError: this.lastConnectionError,
      };
    }

    const meta = await getSpreadsheetMetadata();
    const presentSet = new Set(meta.sheets.map((s) => s.title));
    const missingWorksheets = ALL_WORKSHEETS.filter((ws) => !presentSet.has(ws));
    return {
      mode: 'google_sheets' as const,
      connected: true,
      authType: serviceAccountReady ? 'service_account' : 'oauth',
      spreadsheetId: meta.spreadsheetId,
      spreadsheetUrl: meta.spreadsheetUrl,
      spreadsheetTitle: meta.title,
      oauthSpreadsheet,
      needsSheetsReconnect: false,
      worksheetsExpected: ALL_WORKSHEETS.length,
      worksheetsPresent: ALL_WORKSHEETS.length - missingWorksheets.length,
      missingWorksheets,
      lastError: this.lastConnectionError,
    };
  }

  public async initializeGoogleSheetsDatabase(seedDefaults: boolean) {
    if (this.getMode() !== 'google_sheets') {
      throw new Error('Silakan hubungkan akun Google Sheets atau atur kredensial Service Account terlebih dahulu.');
    }
    const initRes = await initializeMissingWorksheetsAndHeaders();
    this.invalidateCache();

    // Ensure ROLE_PERMISSIONS and basic SETTINGS/SERVICE_TYPES exist if empty
    const tables = await this.readTables(['ROLE_PERMISSIONS', 'SERVICE_TYPES', 'SETTINGS', 'SAFETY_CHECKLIST_TEMPLATES']);
    const seed = buildFictionalSeedTables();

    if ((tables.ROLE_PERMISSIONS || []).length === 0) {
      await this.replaceTable('ROLE_PERMISSIONS', buildDefaultRolePermissions());
    }
    if ((tables.SERVICE_TYPES || []).length === 0) {
      await this.replaceTable('SERVICE_TYPES', seed.SERVICE_TYPES);
    }
    if ((tables.SETTINGS || []).length === 0) {
      await this.replaceTable('SETTINGS', seed.SETTINGS);
    }
    if ((tables.SAFETY_CHECKLIST_TEMPLATES || []).length === 0) {
      await this.replaceTable('SAFETY_CHECKLIST_TEMPLATES', seed.SAFETY_CHECKLIST_TEMPLATES);
    }

    if (seedDefaults) {
      const dataTables = await this.readTables(['STUDENTS', 'DRIVERS', 'VEHICLES']);
      if ((dataTables.STUDENTS || []).length === 0) {
        const keys: WorksheetName[] = [
          'AREAS', 'DRIVERS', 'ASSISTANTS', 'VEHICLES', 'ROUTES', 'TARIFFS',
          'STUDENTS', 'GUARDIANS', 'ASSIGNMENTS', 'OPERATIONAL_CALENDAR',
          'EMERGENCY_CONTACTS', 'BILLING_RULES'
        ];
        for (const k of keys) {
          const existing = await this.readTable(k);
          if (existing.length === 0) {
            await this.replaceTable(k, seed[k]);
          }
        }
      }
    }

    return initRes;
  }

  public async exportFullBackup() {
    const tables = await this.readTables(ALL_WORKSHEETS);
    return {
      exportedAt: nowIsoJakarta(),
      mode: this.getMode(),
      version: '1.0',
      worksheets: tables,
    };
  }

  public async restoreBackup(worksheetsData: Partial<Record<WorksheetName, RowObject[]>>, userId: string) {
    // Always snapshot before restore
    const preBackup = await this.exportFullBackup();
    for (const ws of ALL_WORKSHEETS) {
      if (Array.isArray(worksheetsData[ws])) {
        await this.replaceTable(ws, worksheetsData[ws]!);
      }
    }
    await this.appendAudit({
      userId,
      action: 'RESTORE_BACKUP',
      module: 'backup',
      recordId: 'ALL',
      newValue: { restoredWorksheets: Object.keys(worksheetsData) },
      reason: 'Restore database dengan pre-backup otomatis',
    });
    return { preBackupTimestamp: preBackup.exportedAt };
  }
}

export const db = new StarDatabase();
