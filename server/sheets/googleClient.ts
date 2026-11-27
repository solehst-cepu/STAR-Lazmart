import { AsyncLocalStorage } from 'async_hooks';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { sanitizeSheetCell } from '../auth/crypto';
import { ALL_WORKSHEETS, WORKSHEET_SCHEMAS, WorksheetName } from './schema';

const SHEETS_BASE_URL = 'https://sheets.googleapis.com/v4/spreadsheets';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const WORKSPACE_LINK_FILE = process.env.VERCEL
  ? '/tmp/.star-workspace-sheet.json'
  : path.join(process.cwd(), '.star-workspace-sheet.json');

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

export interface OAuthSpreadsheetInfo {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  connectedBy: string;
  connectedAt: string;
}

interface GoogleRequestContext {
  oauthToken?: string;
  spreadsheetIdOverride?: string;
}

const oauthContext = new AsyncLocalStorage<GoogleRequestContext>();
let tokenCache: CachedToken | null = null;
let cachedOAuthSheet: OAuthSpreadsheetInfo | null | undefined = undefined;

function loadOAuthSpreadsheet(): OAuthSpreadsheetInfo | null {
  if (cachedOAuthSheet !== undefined) return cachedOAuthSheet;
  try {
    if (fs.existsSync(WORKSPACE_LINK_FILE)) {
      const raw = fs.readFileSync(WORKSPACE_LINK_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as OAuthSpreadsheetInfo;
      if (parsed && parsed.spreadsheetId) {
        cachedOAuthSheet = parsed;
        return parsed;
      }
    }
  } catch {
    // ignore read error on read-only fs
  }
  cachedOAuthSheet = null;
  return null;
}

export function getActiveOAuthSpreadsheet(): OAuthSpreadsheetInfo | null {
  return loadOAuthSpreadsheet();
}

export function setActiveOAuthSpreadsheet(info: OAuthSpreadsheetInfo | null): void {
  cachedOAuthSheet = info;
  try {
    if (info) {
      fs.writeFileSync(WORKSPACE_LINK_FILE, JSON.stringify(info, null, 2), 'utf-8');
    } else if (fs.existsSync(WORKSPACE_LINK_FILE)) {
      fs.unlinkSync(WORKSPACE_LINK_FILE);
    }
  } catch {
    // non-fatal on read-only serverless fs
  }
}

export function runWithGoogleOAuthContext<T>(ctx: GoogleRequestContext, fn: () => T): T {
  return oauthContext.run(ctx, fn);
}

export function getOAuthTokenFromContext(): string | undefined {
  return oauthContext.getStore()?.oauthToken;
}

export function isServiceAccountConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_SPREADSHEET_ID?.trim() &&
      process.env.GOOGLE_CLIENT_EMAIL?.trim() &&
      process.env.GOOGLE_PRIVATE_KEY?.trim()
  );
}

export function isGoogleSheetsConfigured(): boolean {
  if (isServiceAccountConfigured()) return true;
  const ctx = oauthContext.getStore();
  const linked = loadOAuthSpreadsheet();
  return Boolean(ctx?.oauthToken && (ctx.spreadsheetIdOverride || linked?.spreadsheetId));
}

function getActiveSpreadsheetId(): string {
  if (isServiceAccountConfigured()) {
    return process.env.GOOGLE_SPREADSHEET_ID!.trim();
  }
  const ctx = oauthContext.getStore();
  if (ctx?.spreadsheetIdOverride) return ctx.spreadsheetIdOverride;
  const linked = loadOAuthSpreadsheet();
  if (linked?.spreadsheetId) return linked.spreadsheetId;
  throw new Error('Spreadsheet Google Sheets belum terhubung.');
}

function getNormalizedPrivateKey(): string {
  const raw = process.env.GOOGLE_PRIVATE_KEY || '';
  return raw.replace(/\\n/g, '\n').replace(/^"|"$/g, '').trim();
}

async function getServiceAccountAccessToken(): Promise<string> {
  if (tokenCache && Date.now() < tokenCache.expiresAt - 60_000) {
    return tokenCache.accessToken;
  }

  const clientEmail = process.env.GOOGLE_CLIENT_EMAIL?.trim();
  const privateKey = getNormalizedPrivateKey();
  if (!clientEmail || !privateKey) {
    throw new Error('Kredensial Service Account Google Sheets belum lengkap.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claimSet = Buffer.from(
    JSON.stringify({
      iss: clientEmail,
      scope: SHEETS_SCOPE,
      aud: OAUTH_TOKEN_URL,
      exp: nowSec + 3600,
      iat: nowSec,
    })
  ).toString('base64url');

  const unsignedJwt = `${header}.${claimSet}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  const signature = signer.sign(privateKey, 'base64url');
  const assertion = `${unsignedJwt}.${signature}`;

  const res = await fetch(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal memperoleh token Google Service Account (${res.status}): ${errText.slice(0, 120)}`);
  }

  const data = (await res.json()) as { access_token: string; expires_in: number };
  tokenCache = {
    accessToken: data.access_token,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
  };
  return tokenCache.accessToken;
}

async function getActiveAccessToken(): Promise<string> {
  const ctxToken = getOAuthTokenFromContext();
  if (!isServiceAccountConfigured() && ctxToken) {
    return ctxToken;
  }
  return getServiceAccountAccessToken();
}

async function fetchWithRetry(url: string, init: RequestInit, maxRetries = 3): Promise<Response> {
  let attempt = 0;
  let lastErr: unknown;
  while (attempt <= maxRetries) {
    try {
      const res = await fetch(url, init);
      if (res.status === 429 || res.status === 503 || res.status === 502) {
        const delayMs = Math.min(4000, 400 * Math.pow(2, attempt)) + Math.floor(Math.random() * 150);
        await new Promise((r) => setTimeout(r, delayMs));
        attempt++;
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      const delayMs = 300 * Math.pow(2, attempt);
      await new Promise((r) => setTimeout(r, delayMs));
      attempt++;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Gagal menghubungi Google Sheets API');
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheets: Array<{ sheetId: number; title: string }>;
}

export async function getSpreadsheetMetadata(): Promise<SpreadsheetMetadata> {
  const spreadsheetId = getActiveSpreadsheetId();
  const token = await getActiveAccessToken();
  const url = `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets(properties(sheetId,title))`;
  const res = await fetchWithRetry(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google Sheets metadata error (${res.status}): ${body.slice(0, 150)}`);
  }
  const json = (await res.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  };
  return {
    spreadsheetId: json.spreadsheetId,
    spreadsheetUrl:
      json.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${json.spreadsheetId}/edit`,
    title: json.properties?.title || 'STAR Database',
    sheets: (json.sheets || []).map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title ?? '',
    })),
  };
}

export async function batchGetWorksheets(
  worksheets: WorksheetName[]
): Promise<Record<WorksheetName, string[][]>> {
  const spreadsheetId = getActiveSpreadsheetId();
  const token = await getActiveAccessToken();
  const result = {} as Record<WorksheetName, string[][]>;

  const chunkSize = 18;
  for (let i = 0; i < worksheets.length; i += chunkSize) {
    const chunk = worksheets.slice(i, i + chunkSize);
    const params = new URLSearchParams();
    for (const ws of chunk) {
      params.append('ranges', `${ws}!A1:AZ`);
    }
    params.append('majorDimension', 'ROWS');
    params.append('valueRenderOption', 'UNFORMATTED_VALUE');

    const url = `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values:batchGet?${params.toString()}`;
    const res = await fetchWithRetry(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Google Sheets batchGet error (${res.status}): ${body.slice(0, 150)}`);
    }
    const json = (await res.json()) as {
      valueRanges?: Array<{ range?: string; values?: string[][] }>;
    };

    chunk.forEach((ws, idx) => {
      result[ws] = json.valueRanges?.[idx]?.values || [];
    });
  }

  return result;
}

export async function writeWorksheetRows(
  worksheet: WorksheetName,
  headers: readonly string[],
  rows: Record<string, unknown>[]
): Promise<void> {
  // Optional Apps Script Write Gateway with LockService (Service Account mode)
  const gatewayUrl = process.env.APPS_SCRIPT_GATEWAY_URL?.trim();
  const gatewaySecret = process.env.APPS_SCRIPT_GATEWAY_SECRET?.trim();
  if (gatewayUrl && gatewaySecret && isServiceAccountConfigured()) {
    const res = await fetchWithRetry(gatewayUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-STAR-Gateway-Secret': gatewaySecret,
      },
      body: JSON.stringify({
        action: 'replaceSheet',
        spreadsheetId: process.env.GOOGLE_SPREADSHEET_ID!.trim(),
        worksheet,
        headers,
        rows: rows.map((row) => headers.map((h) => sanitizeSheetCell(row[h]))),
      }),
    });
    if (!res.ok) {
      throw new Error(`Apps Script Gateway error (${res.status})`);
    }
    return;
  }

  const spreadsheetId = getActiveSpreadsheetId();
  const token = await getActiveAccessToken();
  const values: string[][] = [
    [...headers],
    ...rows.map((row) => headers.map((h) => sanitizeSheetCell(row[h]))),
  ];

  // Clear existing sheet content first so deleted/shrunk rows don't leave trailing ghosts
  const clearUrl = `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(
    `${worksheet}!A1:AZ`
  )}:clear`;
  const clearRes = await fetchWithRetry(clearUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  if (!clearRes.ok) {
    const errText = await clearRes.text();
    throw new Error(`Gagal membersihkan range ${worksheet} (${clearRes.status}): ${errText.slice(0, 120)}`);
  }

  const updateUrl = `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(
    `${worksheet}!A1`
  )}?valueInputOption=RAW`;
  const updateRes = await fetchWithRetry(updateUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      range: `${worksheet}!A1`,
      majorDimension: 'ROWS',
      values,
    }),
  });
  if (!updateRes.ok) {
    const errText = await updateRes.text();
    throw new Error(`Gagal menulis ke ${worksheet} (${updateRes.status}): ${errText.slice(0, 120)}`);
  }
}

export async function initializeMissingWorksheetsAndHeaders(): Promise<{
  createdWorksheets: string[];
  updatedHeaders: string[];
  existingWorksheets: string[];
}> {
  const meta = await getSpreadsheetMetadata();
  const existingTitles = new Set(meta.sheets.map((s) => s.title));
  const missing = ALL_WORKSHEETS.filter((ws) => !existingTitles.has(ws));

  const spreadsheetId = getActiveSpreadsheetId();
  const token = await getActiveAccessToken();

  if (missing.length > 0) {
    const batchUrl = `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}:batchUpdate`;
    const res = await fetchWithRetry(batchUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: missing.map((title) => ({
          addSheet: {
            properties: {
              title,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        })),
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gagal membuat worksheet baru (${res.status}): ${errText.slice(0, 140)}`);
    }
  }

  const currentData = await batchGetWorksheets(ALL_WORKSHEETS);
  const updatedHeaders: string[] = [];
  const valueUpdates: Array<{ range: string; values: string[][] }> = [];

  for (const ws of ALL_WORKSHEETS) {
    const expected = [...WORKSHEET_SCHEMAS[ws]];
    const rows = currentData[ws] || [];
    const currentHeader = rows[0] || [];
    if (currentHeader.length === 0) {
      valueUpdates.push({
        range: `${ws}!A1`,
        values: [expected],
      });
      updatedHeaders.push(ws);
    } else {
      const missingCols = expected.filter((col) => !currentHeader.includes(col));
      if (missingCols.length > 0) {
        valueUpdates.push({
          range: `${ws}!A1`,
          values: [[...currentHeader, ...missingCols]],
        });
        updatedHeaders.push(ws);
      }
    }
  }

  if (valueUpdates.length > 0) {
    const batchValuesUrl = `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`;
    const res = await fetchWithRetry(batchValuesUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: valueUpdates,
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gagal memperbarui header kolom (${res.status}): ${errText.slice(0, 140)}`);
    }
  }

  return {
    createdWorksheets: missing,
    updatedHeaders,
    existingWorksheets: [...existingTitles],
  };
}

/**
 * Creates a brand-new 36-worksheet STAR Google Spreadsheet in the authenticated user's Drive,
 * styles frozen Navy #142B4A header rows, and batch-writes headers + optional initial data in 3 API calls.
 */
export async function createStarGoogleSpreadsheet(params: {
  title: string;
  accessToken: string;
  tablesData: Partial<Record<WorksheetName, Record<string, string>[]>>;
}): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  worksheetsCreated: number;
  seededRows: number;
}> {
  // 1. Create spreadsheet with all 36 worksheets & frozen header row
  const createRes = await fetchWithRetry(SHEETS_BASE_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: params.title,
        timeZone: 'Asia/Jakarta',
      },
      sheets: ALL_WORKSHEETS.map((wsTitle, index) => ({
        properties: {
          title: wsTitle,
          index,
          gridProperties: { frozenRowCount: 1 },
        },
      })),
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Gagal membuat spreadsheet Google Sheets (${createRes.status}): ${errText.slice(0, 180)}`);
  }

  const createdJson = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  };

  const spreadsheetId = createdJson.spreadsheetId;
  const spreadsheetUrl =
    createdJson.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
  const finalTitle = createdJson.properties?.title || params.title;

  // 2. Single batched write for all 36 headers + initial rows
  let seededRows = 0;
  const valueUpdates = ALL_WORKSHEETS.map((ws) => {
    const headers = [...WORKSHEET_SCHEMAS[ws]];
    const rows = params.tablesData[ws] || [];
    seededRows += rows.length;
    const matrix: string[][] = [
      headers,
      ...rows.map((row) => headers.map((h) => sanitizeSheetCell(row[h]))),
    ];
    return {
      range: `${ws}!A1`,
      majorDimension: 'ROWS',
      values: matrix,
    };
  });

  const valuesRes = await fetchWithRetry(
    `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: valueUpdates,
      }),
    }
  );

  if (!valuesRes.ok) {
    const errText = await valuesRes.text();
    throw new Error(`Spreadsheet dibuat, namun gagal mengisi header/data (${valuesRes.status}): ${errText.slice(0, 160)}`);
  }

  // 3. Single batched formatting call for crisp Navy #142B4A frozen header rows
  const formatRequests = (createdJson.sheets || []).map((s) => ({
    repeatCell: {
      range: {
        sheetId: s.properties?.sheetId ?? 0,
        startRowIndex: 0,
        endRowIndex: 1,
      },
      cell: {
        userEnteredFormat: {
          backgroundColor: { red: 0.078, green: 0.169, blue: 0.29 }, // #142B4A
          textFormat: {
            foregroundColor: { red: 1, green: 1, blue: 1 },
            bold: true,
            fontSize: 10,
          },
          verticalAlignment: 'MIDDLE',
        },
      },
      fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment)',
    },
  }));

  if (formatRequests.length > 0) {
    await fetchWithRetry(
      `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requests: formatRequests }),
      }
    ).catch(() => {
      // Non-fatal if styling fails
    });
  }

  return {
    spreadsheetId,
    spreadsheetUrl,
    title: finalTitle,
    worksheetsCreated: ALL_WORKSHEETS.length,
    seededRows,
  };
}
