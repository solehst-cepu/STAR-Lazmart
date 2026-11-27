export type UserRole =
  | 'super_admin'
  | 'admin_ga'
  | 'pengemudi'
  | 'pendamping'
  | 'finance'
  | 'manajemen';

export type ModuleName =
  | 'dashboard'
  | 'monitoring'
  | 'executive'
  | 'students'
  | 'guardians'
  | 'drivers'
  | 'assistants'
  | 'vehicles'
  | 'areas'
  | 'routes'
  | 'service_types'
  | 'tariffs'
  | 'calendar'
  | 'assignments'
  | 'trips'
  | 'attendance'
  | 'monthly_attendance'
  | 'service_changes'
  | 'replacements'
  | 'star_care'
  | 'inspections'
  | 'maintenance'
  | 'incidents'
  | 'emergency_contacts'
  | 'billing_rules'
  | 'invoices'
  | 'fees'
  | 'driver_recap'
  | 'payments'
  | 'reports'
  | 'users'
  | 'permissions'
  | 'import'
  | 'audit'
  | 'backup'
  | 'settings';

export interface UserRecord {
  user_id: string;
  full_name: string;
  email: string;
  username: string;
  password_hash: string;
  role: UserRole;
  driver_id: string;
  assistant_id: string;
  school_unit: string;
  status: 'Aktif' | 'Nonaktif';
  must_change_password?: string;
  last_login_at?: string;
  created_at: string;
  updated_at: string;
}

export type PublicUser = Omit<UserRecord, 'password_hash'>;

export interface RolePermissionRecord {
  permission_id: string;
  role: UserRole;
  module: ModuleName;
  can_read: string;
  can_create: string;
  can_update: string;
  can_delete: string;
  can_export: string;
  status: 'Aktif' | 'Nonaktif';
}

export interface StudentRecord {
  student_id: string;
  school_student_id: string;
  full_name: string;
  nickname: string;
  school_unit: 'TK' | 'SD' | 'SMP';
  grade: string;
  class_name: string;
  academic_year: string;
  pickup_address: string;
  dropoff_address: string;
  area_id: string;
  start_date: string;
  end_date: string;
  status: 'Aktif' | 'Nonaktif' | 'Berhenti sementara' | 'Lulus' | 'Mengundurkan diri';
  notes: string;
  assistance_notes?: string;
  needs_id_verification?: string;
  version?: string;
  created_at: string;
  updated_at: string;
}

export interface GuardianRecord {
  guardian_id: string;
  student_id: string;
  full_name: string;
  relationship: string;
  phone: string;
  whatsapp: string;
  email: string;
  is_primary: string;
  emergency_contact: string;
  authorized_receiver: string;
  status: 'Aktif' | 'Nonaktif';
  notes: string;
}

export interface DriverRecord {
  driver_id: string;
  full_name: string;
  nickname: string;
  phone: string;
  address: string;
  license_number: string;
  license_type: string;
  license_expiry: string;
  employment_type: 'Internal' | 'Mitra' | 'Kontrak';
  start_date: string;
  primary_vehicle_id?: string;
  service_area_id?: string;
  status: 'Aktif' | 'Nonaktif' | 'Cuti' | 'Pengganti' | 'Berhenti';
  notes: string;
}

export interface AssistantRecord {
  assistant_id: string;
  full_name: string;
  phone: string;
  vehicle_id?: string;
  driver_id?: string;
  area_id?: string;
  start_date: string;
  schedule_notes?: string;
  status: 'Aktif' | 'Nonaktif' | 'Pengganti';
  notes: string;
}

export interface VehicleRecord {
  vehicle_id: string;
  vehicle_code: string;
  plate_number: string;
  brand: string;
  model: string;
  vehicle_type: string;
  year: string;
  color: string;
  capacity: string;
  ownership_type: 'Milik Sekolah' | 'Mitra' | 'Sewa';
  owner_name: string;
  primary_driver_id?: string;
  assistant_id?: string;
  registration_expiry: string;
  inspection_expiry: string;
  status: 'Aktif' | 'Off' | 'Maintenance' | 'Pengganti' | 'Nonaktif';
  notes: string;
}

export interface AreaRecord {
  area_id: string;
  area_name: string;
  description: string;
  status: 'Aktif' | 'Nonaktif';
}

export interface RouteRecord {
  route_id: string;
  route_code: string;
  route_name: string;
  area_id: string;
  vehicle_id: string;
  driver_id: string;
  assistant_id: string;
  direction: 'B' | 'P' | 'BP';
  operational_days?: string;
  start_time: string;
  end_time: string;
  status: 'Aktif' | 'Nonaktif';
  notes: string;
}

export interface ServiceTypeRecord {
  service_id: string;
  service_code: string;
  service_name: string;
  direction: 'BP' | 'B' | 'P' | 'Khusus';
  description: string;
  billing_method: string;
  requires_confirmation?: string;
  status: 'Aktif' | 'Nonaktif';
}

export interface TariffRecord {
  tariff_id: string;
  tariff_name: string;
  service_id: string;
  area_id: string;
  route_id: string;
  vehicle_id: string;
  academic_year: string;
  base_amount: string;
  calculation_method: string;
  effective_from: string;
  effective_until: string;
  status: 'Aktif' | 'Nonaktif';
}

export interface AssignmentRecord {
  assignment_id: string;
  student_id: string;
  service_id: string;
  vehicle_id: string;
  driver_id: string;
  assistant_id: string;
  route_id: string;
  tariff_id: string;
  direction: 'B' | 'P';
  pickup_order: string;
  effective_from: string;
  effective_until: string;
  status: 'Aktif' | 'Nonaktif' | 'Sementara';
}

export interface OperationalCalendarRecord {
  calendar_id: string;
  date: string;
  school_unit: 'Semua' | 'TK' | 'SD' | 'SMP';
  day_type: 'Hari Sekolah' | 'Libur Nasional' | 'Libur Semester' | 'Kegiatan Khusus' | 'Hari Tanpa Layanan';
  operational_status: 'Operasional' | 'Libur' | 'Jadwal Khusus';
  description: string;
}

export interface DailyTripRecord {
  trip_id: string;
  date: string;
  route_id: string;
  vehicle_id: string;
  driver_id: string;
  assistant_id: string;
  direction: 'B' | 'P';
  scheduled_start: string;
  started_at: string;
  completed_at: string;
  status: 'Belum dimulai' | 'Siap berangkat' | 'Dalam perjalanan' | 'Selesai' | 'Terkendala' | 'Dibatalkan';
  notes: string;
}

export interface DailyAttendanceRecord {
  attendance_id: string;
  trip_id: string;
  student_id: string;
  assignment_id: string;
  date: string;
  direction: 'B' | 'P';
  vehicle_id: string;
  driver_id: string;
  assistant_id: string;
  attendance_status:
    | 'Menggunakan layanan'
    | 'Tidak menggunakan layanan'
    | 'Izin'
    | 'Sakit'
    | 'Kendala operasional'
    | 'Tidak dijadwalkan'
    | 'Belum diisi';
  recorded_at: string;
  recorded_by: string;
  verification_status: 'Draft' | 'Disubmit' | 'Terverifikasi' | 'Koreksi';
  verified_by: string;
  notes: string;
}

export interface StudentRideEventRecord {
  event_id: string;
  trip_id: string;
  student_id: string;
  event_type: 'Naik' | 'Turun';
  event_time: string;
  recorded_by: string;
  notes: string;
}

export interface StudentHandoverRecord {
  handover_id: string;
  trip_id: string;
  student_id: string;
  receiver_type:
    | 'Diterima pihak sekolah'
    | 'Diterima orang tua'
    | 'Diterima wali yang berwenang'
    | 'Serah terima khusus'
    | 'Belum berhasil diserahterimakan';
  receiver_name: string;
  handover_time: string;
  handover_status: 'Terkonfirmasi' | 'Eskalasi' | 'Menunggu';
  recorded_by: string;
  notes: string;
}

export interface SafetyChecklistTemplateRecord {
  template_id: string;
  checklist_name: string;
  checklist_type: 'Pra-Perjalanan' | 'Akhir Perjalanan';
  item_name: string;
  is_critical: string;
  required: string;
  sort_order: string;
  status: 'Aktif' | 'Nonaktif';
}

export interface SafetyChecklistResultRecord {
  result_id: string;
  trip_id: string;
  vehicle_id: string;
  template_id: string;
  result: 'Baik' | 'Tidak baik' | 'Tidak berlaku';
  recorded_by: string;
  recorded_at: string;
  notes: string;
}

export interface VehicleInspectionRecord {
  inspection_id: string;
  vehicle_id: string;
  inspection_date: string;
  inspection_type: 'Pemeriksaan harian' | 'Pemeriksaan berkala' | 'Pemeriksaan khusus' | 'Pemeriksaan setelah insiden';
  inspector: string;
  result: 'Layak' | 'Layak dengan catatan' | 'Tidak layak';
  findings: string;
  recommendation: string;
  followup_status: 'Selesai' | 'Menunggu tindak lanjut' | 'Dalam proses';
}

export interface MaintenanceRecord {
  maintenance_id: string;
  vehicle_id: string;
  reported_at: string;
  issue_type: string;
  description: string;
  priority: 'Rendah' | 'Sedang' | 'Tinggi' | 'Kritis';
  assigned_to: string;
  vendor_name: string;
  start_date: string;
  completed_at: string;
  cost: string;
  status: 'Dilaporkan' | 'Menunggu penanganan' | 'Dalam perbaikan' | 'Selesai' | 'Perlu pemeriksaan ulang';
  notes: string;
}

export interface VehicleReplacementRecord {
  replacement_id: string;
  original_vehicle_id: string;
  replacement_vehicle_id: string;
  original_driver_id: string;
  replacement_driver_id: string;
  effective_from: string;
  effective_until: string;
  direction: 'BP' | 'B' | 'P';
  reason: string;
  status: 'Aktif' | 'Selesai' | 'Dibatalkan';
}

export interface ServiceChangeRecord {
  change_id: string;
  student_id: string;
  change_type: string;
  old_value: string;
  new_value: string;
  effective_date: string;
  reason: string;
  status: 'Diajukan' | 'Disetujui' | 'Diterapkan' | 'Ditolak';
  created_by: string;
  created_at: string;
}

export interface BillingRuleRecord {
  rule_id: string;
  rule_name: string;
  service_id: string;
  calculation_method:
    | 'Tarif tetap'
    | 'Persentase tarif dasar'
    | 'Berdasarkan hari layanan'
    | 'Berdasarkan perjalanan'
    | 'Tarif bertingkat'
    | 'Prorata'
    | 'Tarif khusus';
  condition_type: string;
  minimum_value: string;
  maximum_value: string;
  percentage: string;
  fixed_amount: string;
  priority: string;
  effective_from: string;
  effective_until: string;
  status: 'Aktif' | 'Draft' | 'Nonaktif';
}

export interface InvoiceRecord {
  invoice_id: string;
  invoice_number: string;
  student_id: string;
  billing_period: string;
  academic_year: string;
  base_amount: string;
  adjustment_amount: string;
  discount_amount: string;
  total_amount: string;
  status: 'Draft' | 'Perlu verifikasi' | 'Perlu koreksi' | 'Terverifikasi' | 'Final' | 'Dibatalkan';
  finalized_by: string;
  finalized_at: string;
  notes?: string;
}

export interface InvoiceItemRecord {
  invoice_item_id: string;
  invoice_id: string;
  assignment_id: string;
  tariff_snapshot: string;
  rule_snapshot: string;
  quantity: string;
  amount: string;
  notes: string;
}

export interface FeeRuleRecord {
  fee_rule_id: string;
  rule_name: string;
  driver_id: string;
  vehicle_id: string;
  service_id: string;
  calculation_base: 'Total tagihan' | 'Tarif dasar' | 'Nilai bersih';
  fee_type: 'Persentase' | 'Nominal tetap';
  fee_value: string;
  effective_from: string;
  effective_until: string;
  status: 'Aktif' | 'Draft' | 'Nonaktif';
}

export interface LazuardiFeeRecord {
  fee_id: string;
  invoice_id: string;
  invoice_item_id: string;
  billing_period: string;
  driver_id: string;
  vehicle_id: string;
  calculation_base: string;
  rule_snapshot: string;
  fee_amount: string;
  net_amount: string;
  status: 'Draft' | 'Terverifikasi' | 'Final';
}

export interface PaymentRecord {
  payment_id: string;
  invoice_id: string;
  payment_date: string;
  amount: string;
  payment_method: 'Transfer Bank' | 'Virtual Account' | 'Tunai' | 'Langsung ke Mitra';
  payment_recipient: 'Sekolah' | 'Pengemudi/Mitra';
  reference_number: string;
  recorded_by: string;
  status: 'Belum dibayar' | 'Dibayar sebagian' | 'Lunas' | 'Lebih bayar';
  notes: string;
}

export interface IncidentRecord {
  incident_id: string;
  trip_id: string;
  incident_date: string;
  incident_time?: string;
  vehicle_id: string;
  driver_id: string;
  assistant_id: string;
  route_id: string;
  category: string;
  priority: 'Rendah' | 'Sedang' | 'Tinggi' | 'Kritis';
  description: string;
  initial_action: string;
  assigned_to: string;
  followup_action: string;
  status: 'Dilaporkan' | 'Dalam penanganan' | 'Menunggu tindak lanjut' | 'Selesai';
  resolved_at: string;
}

export interface EmergencyContactRecord {
  contact_id: string;
  contact_name: string;
  role: string;
  phone: string;
  whatsapp: string;
  status: 'Aktif' | 'Nonaktif';
}

export interface NotificationRecord {
  notification_id: string;
  recipient_user_id: string;
  category: string;
  title: string;
  message: string;
  related_record_id: string;
  is_read: string;
  created_at: string;
}

export interface ImportLogRecord {
  import_id: string;
  file_name: string;
  worksheet_name: string;
  import_type: string;
  imported_by: string;
  imported_at: string;
  total_rows: string;
  success_rows: string;
  skipped_rows: string;
  conflict_rows: string;
  status: 'Berhasil' | 'Sebagian' | 'Gagal';
}

export interface AuditLogRecord {
  audit_id: string;
  timestamp: string;
  user_id: string;
  action: string;
  module: string;
  record_id: string;
  old_value: string;
  new_value: string;
  reason: string;
}

export interface WriteOperationRecord {
  operation_id: string;
  idempotency_key: string;
  operation_type: string;
  record_id: string;
  operation_status: 'PENDING' | 'COMPLETED' | 'FAILED';
  created_at: string;
  completed_at: string;
  error_code: string;
}

export interface SettingRecord {
  setting_key: string;
  setting_value: string;
  description: string;
  updated_by: string;
  updated_at: string;
}
