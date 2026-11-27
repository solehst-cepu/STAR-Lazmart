export const WORKSHEET_SCHEMAS = {
  USERS: [
    'user_id', 'full_name', 'email', 'username', 'password_hash', 'role',
    'driver_id', 'assistant_id', 'school_unit', 'status', 'must_change_password',
    'last_login_at', 'created_at', 'updated_at'
  ],
  ROLE_PERMISSIONS: [
    'permission_id', 'role', 'module', 'can_read', 'can_create', 'can_update',
    'can_delete', 'can_export', 'status'
  ],
  STUDENTS: [
    'student_id', 'school_student_id', 'full_name', 'nickname', 'school_unit',
    'grade', 'class_name', 'academic_year', 'pickup_address', 'dropoff_address',
    'area_id', 'start_date', 'end_date', 'status', 'notes', 'assistance_notes',
    'needs_id_verification', 'version', 'created_at', 'updated_at'
  ],
  GUARDIANS: [
    'guardian_id', 'student_id', 'full_name', 'relationship', 'phone', 'whatsapp',
    'email', 'is_primary', 'emergency_contact', 'authorized_receiver', 'status', 'notes'
  ],
  DRIVERS: [
    'driver_id', 'full_name', 'nickname', 'phone', 'address', 'license_number',
    'license_type', 'license_expiry', 'employment_type', 'start_date',
    'primary_vehicle_id', 'service_area_id', 'status', 'notes'
  ],
  ASSISTANTS: [
    'assistant_id', 'full_name', 'phone', 'vehicle_id', 'driver_id', 'area_id',
    'start_date', 'schedule_notes', 'status', 'notes'
  ],
  VEHICLES: [
    'vehicle_id', 'vehicle_code', 'plate_number', 'brand', 'model', 'vehicle_type',
    'year', 'color', 'capacity', 'ownership_type', 'owner_name', 'primary_driver_id',
    'assistant_id', 'registration_expiry', 'inspection_expiry', 'status', 'notes'
  ],
  AREAS: ['area_id', 'area_name', 'description', 'status'],
  ROUTES: [
    'route_id', 'route_code', 'route_name', 'area_id', 'vehicle_id', 'driver_id',
    'assistant_id', 'direction', 'operational_days', 'start_time', 'end_time', 'status', 'notes'
  ],
  SERVICE_TYPES: [
    'service_id', 'service_code', 'service_name', 'direction', 'description',
    'billing_method', 'requires_confirmation', 'status'
  ],
  TARIFFS: [
    'tariff_id', 'tariff_name', 'service_id', 'area_id', 'route_id', 'vehicle_id',
    'academic_year', 'base_amount', 'calculation_method', 'effective_from',
    'effective_until', 'status'
  ],
  ASSIGNMENTS: [
    'assignment_id', 'student_id', 'service_id', 'vehicle_id', 'driver_id',
    'assistant_id', 'route_id', 'tariff_id', 'direction', 'pickup_order',
    'effective_from', 'effective_until', 'status'
  ],
  OPERATIONAL_CALENDAR: [
    'calendar_id', 'date', 'school_unit', 'day_type', 'operational_status', 'description'
  ],
  DAILY_TRIPS: [
    'trip_id', 'date', 'route_id', 'vehicle_id', 'driver_id', 'assistant_id',
    'direction', 'scheduled_start', 'started_at', 'completed_at', 'status', 'notes'
  ],
  DAILY_ATTENDANCE: [
    'attendance_id', 'trip_id', 'student_id', 'assignment_id', 'date', 'direction',
    'vehicle_id', 'driver_id', 'assistant_id', 'attendance_status', 'recorded_at',
    'recorded_by', 'verification_status', 'verified_by', 'notes'
  ],
  STUDENT_RIDE_EVENTS: [
    'event_id', 'trip_id', 'student_id', 'event_type', 'event_time', 'recorded_by', 'notes'
  ],
  STUDENT_HANDOVERS: [
    'handover_id', 'trip_id', 'student_id', 'receiver_type', 'receiver_name',
    'handover_time', 'handover_status', 'recorded_by', 'notes'
  ],
  SAFETY_CHECKLIST_TEMPLATES: [
    'template_id', 'checklist_name', 'checklist_type', 'item_name', 'is_critical',
    'required', 'sort_order', 'status'
  ],
  SAFETY_CHECKLIST_RESULTS: [
    'result_id', 'trip_id', 'vehicle_id', 'template_id', 'result', 'recorded_by',
    'recorded_at', 'notes'
  ],
  VEHICLE_INSPECTIONS: [
    'inspection_id', 'vehicle_id', 'inspection_date', 'inspection_type', 'inspector',
    'result', 'findings', 'recommendation', 'followup_status'
  ],
  MAINTENANCE: [
    'maintenance_id', 'vehicle_id', 'reported_at', 'issue_type', 'description',
    'priority', 'assigned_to', 'vendor_name', 'start_date', 'completed_at', 'cost',
    'status', 'notes'
  ],
  VEHICLE_REPLACEMENTS: [
    'replacement_id', 'original_vehicle_id', 'replacement_vehicle_id',
    'original_driver_id', 'replacement_driver_id', 'effective_from',
    'effective_until', 'direction', 'reason', 'status'
  ],
  SERVICE_CHANGES: [
    'change_id', 'student_id', 'change_type', 'old_value', 'new_value',
    'effective_date', 'reason', 'status', 'created_by', 'created_at'
  ],
  BILLING_RULES: [
    'rule_id', 'rule_name', 'service_id', 'calculation_method', 'condition_type',
    'minimum_value', 'maximum_value', 'percentage', 'fixed_amount', 'priority',
    'effective_from', 'effective_until', 'status'
  ],
  INVOICES: [
    'invoice_id', 'invoice_number', 'student_id', 'billing_period', 'academic_year',
    'base_amount', 'adjustment_amount', 'discount_amount', 'total_amount', 'status',
    'finalized_by', 'finalized_at', 'notes'
  ],
  INVOICE_ITEMS: [
    'invoice_item_id', 'invoice_id', 'assignment_id', 'tariff_snapshot',
    'rule_snapshot', 'quantity', 'amount', 'notes'
  ],
  FEE_RULES: [
    'fee_rule_id', 'rule_name', 'driver_id', 'vehicle_id', 'service_id',
    'calculation_base', 'fee_type', 'fee_value', 'effective_from',
    'effective_until', 'status'
  ],
  LAZUARDI_FEES: [
    'fee_id', 'invoice_id', 'invoice_item_id', 'billing_period', 'driver_id',
    'vehicle_id', 'calculation_base', 'rule_snapshot', 'fee_amount', 'net_amount', 'status'
  ],
  PAYMENTS: [
    'payment_id', 'invoice_id', 'payment_date', 'amount', 'payment_method',
    'payment_recipient', 'reference_number', 'recorded_by', 'status', 'notes'
  ],
  INCIDENTS: [
    'incident_id', 'trip_id', 'incident_date', 'incident_time', 'vehicle_id',
    'driver_id', 'assistant_id', 'route_id', 'category', 'priority', 'description',
    'initial_action', 'assigned_to', 'followup_action', 'status', 'resolved_at'
  ],
  EMERGENCY_CONTACTS: [
    'contact_id', 'contact_name', 'role', 'phone', 'whatsapp', 'status'
  ],
  NOTIFICATIONS: [
    'notification_id', 'recipient_user_id', 'category', 'title', 'message',
    'related_record_id', 'is_read', 'created_at'
  ],
  IMPORT_LOGS: [
    'import_id', 'file_name', 'worksheet_name', 'import_type', 'imported_by',
    'imported_at', 'total_rows', 'success_rows', 'skipped_rows', 'conflict_rows', 'status'
  ],
  AUDIT_LOGS: [
    'audit_id', 'timestamp', 'user_id', 'action', 'module', 'record_id',
    'old_value', 'new_value', 'reason'
  ],
  WRITE_OPERATIONS: [
    'operation_id', 'idempotency_key', 'operation_type', 'record_id',
    'operation_status', 'created_at', 'completed_at', 'error_code'
  ],
  SETTINGS: [
    'setting_key', 'setting_value', 'description', 'updated_by', 'updated_at'
  ],
} as const;

export type WorksheetName = keyof typeof WORKSHEET_SCHEMAS;
export const ALL_WORKSHEETS = Object.keys(WORKSHEET_SCHEMAS) as WorksheetName[];
