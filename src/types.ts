export type UserRole =
  | 'super_admin'
  | 'admin_ga'
  | 'pengemudi'
  | 'pendamping'
  | 'finance'
  | 'manajemen';

export interface UserProfile {
  user_id: string;
  full_name: string;
  email: string;
  username: string;
  role: UserRole;
  driver_id: string;
  assistant_id: string;
  school_unit: string;
  status: 'Aktif' | 'Nonaktif';
  must_change_password?: string;
  last_login_at?: string;
}

export type PermissionMap = Record<
  string,
  { read: boolean; create: boolean; update: boolean; delete: boolean; export: boolean }
>;

export interface OAuthSpreadsheetInfo {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  connectedBy: string;
  connectedAt: string;
}

export interface AuthStatusResponse {
  mode: 'google_sheets' | 'sandbox';
  needsBootstrap: boolean;
  hasBootstrapSecret: boolean;
  googleSsoEnabled: boolean;
  googleClientId: string;
  allowedDomain: string;
  oauthSpreadsheet?: OAuthSpreadsheetInfo | null;
  needsSheetsReconnect?: boolean;
  user: UserProfile | null;
  permissions: PermissionMap;
  settings: Record<string, string>;
}

export interface BootstrapResponse {
  mode: 'google_sheets' | 'sandbox';
  settings: Record<string, string>;
  notifications: Array<{
    notification_id: string;
    recipient_user_id: string;
    category: string;
    title: string;
    message: string;
    related_record_id: string;
    is_read: string;
    created_at: string;
  }>;
  permissions: PermissionMap;
  lookups: {
    serviceTypes: Record<string, string>[];
    areas: Record<string, string>[];
    vehicles: Record<string, string>[];
    drivers: Record<string, string>[];
    assistants: Record<string, string>[];
    routes: Record<string, string>[];
  };
}

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  admin_ga: 'Admin General Affairs',
  pengemudi: 'Pengemudi',
  pendamping: 'Petugas Pendamping',
  finance: 'Finance',
  manajemen: 'Manajemen Sekolah',
};
