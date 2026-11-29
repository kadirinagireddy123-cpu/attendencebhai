export type UserRole = 'admin' | 'teacher' | 'student' | 'parent';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  avatar_url: string;
  teacher_id?: number;
  student_id?: number;
  parent_id?: number;
}

export interface AttendanceStats {
  total: number;
  present: number;
  late: number;
  excused: number;
  absent: number;
  percentage: number;
}

export interface StudentRecord {
  id: number;
  roll_number: string;
  name: string;
  batch_id: number;
  batch_name: string;
  batch_code: string;
  parent_id: number;
  parent_name: string;
  parent_phone: string;
  parent_email: string;
  parent_relation: string;
  email: string;
  phone: string;
  photo_url: string;
  face_signature: string;
  enrollment_date: string;
  stats: AttendanceStats;
}

export interface BatchSubjectItem {
  id: number;
  batch_id: number;
  subject_id: number;
  teacher_id: number;
  weekly_hours: number;
  subject_name: string;
  subject_code: string;
  color_hex: string;
  teacher_name: string;
}

export interface BatchRecord {
  id: number;
  name: string;
  code: string;
  program: string;
  timing: string;
  days_of_week: string;
  room: string;
  student_count: number;
  subjects: BatchSubjectItem[];
}

export interface SubjectRecord {
  id: number;
  name: string;
  code: string;
  color_hex: string;
}

export interface TeacherRecord {
  id: number;
  employee_code: string;
  specialization: string;
  phone: string;
  name: string;
  email: string;
  avatar_url: string;
}

export interface SessionRecord {
  id: number;
  batch_id: number;
  subject_id: number;
  teacher_id: number;
  session_date: string;
  start_time: string;
  end_time: string;
  topic: string;
  qr_token: string | null;
  qr_expires_at: string | null;
  status: 'scheduled' | 'active' | 'completed';
  batch_name: string;
  batch_code: string;
  room: string;
  subject_name: string;
  subject_code: string;
  color_hex: string;
  teacher_name: string;
  total_students: number;
  attended_count: number;
  marked_count: number;
}

export interface RosterItem {
  student_id: number;
  roll_number: string;
  name: string;
  photo_url: string;
  face_signature: string;
  attendance_id: number | null;
  status: 'Present' | 'Absent' | 'Late' | 'Excused' | null;
  check_in_time: string | null;
  method: string | null;
  ip_address: string | null;
  device_info: string | null;
  distance_meters: number | null;
  updated_at: string | null;
}

export interface LeaveRecord {
  id: number;
  student_id: number;
  student_name: string;
  roll_number: string;
  batch_name: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  reviewer_name: string | null;
  review_note: string;
  created_at: string;
  reviewed_at: string | null;
}

export interface NotificationRecord {
  id: number;
  parent_id: number | null;
  student_id: number | null;
  student_name: string | null;
  roll_number: string | null;
  channel: 'email' | 'sms' | 'whatsapp';
  event_type: 'absence' | 'low_attendance' | 'weekly_summary' | 'leave_update';
  recipient: string;
  subject: string;
  message: string;
  delivery_mode: 'mock' | 'smtp';
  status: 'sent' | 'failed';
  created_at: string;
}

export interface AuditLogRecord {
  id: number;
  session_id: number;
  student_id: number;
  student_name: string;
  roll_number: string;
  session_date: string;
  start_time: string;
  subject_name: string;
  batch_name: string;
  actor_name: string;
  actor_role: string;
  old_status: string | null;
  new_status: string;
  reason: string;
  ip_address: string;
  created_at: string;
}

export interface ReportRow {
  student_id: number;
  roll_number: string;
  student_name: string;
  batch_name: string;
  batch_code: string;
  total_sessions: number;
  present: number;
  late: number;
  excused: number;
  absent: number;
  percentage: number;
}
