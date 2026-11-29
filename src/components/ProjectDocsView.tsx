import React from 'react';
import { Database, FileText, Layers, TestTube2 } from 'lucide-react';

const SCHEMA_TABLES = [
  { name: 'users', columns: 'id (PK), name, email (UNIQUE), password_hash, role, avatar_url, is_active, reset_token, created_at', rel: '1:1 with teachers, students, parents' },
  { name: 'teachers', columns: 'id (PK), user_id (FK), employee_code, specialization, phone', rel: '1:N with batch_subjects & sessions' },
  { name: 'parents', columns: 'id (PK), user_id (FK), name, phone, email, relation', rel: '1:N with students & notifications' },
  { name: 'batches', columns: 'id (PK), name, code (UNIQUE), program, timing, days_of_week, room', rel: '1:N with students, batch_subjects, sessions' },
  { name: 'subjects', columns: 'id (PK), name, code (UNIQUE), color_hex', rel: '1:N with batch_subjects & sessions' },
  { name: 'batch_subjects', columns: 'id (PK), batch_id (FK), subject_id (FK), teacher_id (FK), weekly_hours', rel: 'Maps subjects & faculty to batches' },
  { name: 'students', columns: 'id (PK), user_id (FK), roll_number (UNIQUE), name, batch_id (FK), parent_id (FK), photo_url, face_signature', rel: '1:N with attendance & leave_requests' },
  { name: 'sessions', columns: 'id (PK), batch_id (FK), subject_id (FK), teacher_id (FK), session_date, start_time, qr_token, qr_expires_at, status', rel: '1:N with attendance' },
  { name: 'attendance', columns: 'id (PK), session_id (FK), student_id (FK), status, check_in_time, method, ip_address, device_info, latitude, longitude, distance_meters', rel: 'UNIQUE(session_id, student_id)' },
  { name: 'leave_requests', columns: 'id (PK), student_id (FK), requested_by_user_id, start_date, end_date, reason, status, reviewed_by_user_id', rel: 'Auto-marks Excused on approval' },
  { name: 'notifications', columns: 'id (PK), parent_id (FK), student_id (FK), channel, event_type, recipient, subject, message, delivery_mode', rel: 'Stores Email/SMS/WhatsApp alert history' },
  { name: 'audit_logs', columns: 'id (PK), attendance_id, session_id, student_id, actor_user_id, old_status, new_status, reason, ip_address, created_at', rel: 'Immutable attendance edit log' },
  { name: 'settings', columns: 'key (PK), value, updated_at', rel: 'Threshold, grace period, QR TTL, geofence' },
];

const TEST_CASES = [
  { id: 'TC-01', module: 'Auth & RBAC', scenario: 'Student attempts to access Admin Settings API', expected: 'HTTP 403 Forbidden returned; UI hides admin routes', status: 'Verified' },
  { id: 'TC-02', module: 'Manual Register', scenario: 'Teacher clicks Mark All Present & saves', expected: 'All batch students saved as Present with timestamp', status: 'Verified' },
  { id: 'TC-03', module: 'QR Anti-Proxy', scenario: 'Student scans expired QR code after TTL', expected: 'HTTP 410 Gone; prompt to regenerate fresh QR', status: 'Verified' },
  { id: 'TC-04', module: 'Geofence Check', scenario: 'Student scans QR 3.4km away (>250m radius)', expected: 'HTTP 403 Geofence failed with exact Haversine distance', status: 'Verified' },
  { id: 'TC-05', module: 'Late Grace Period', scenario: 'Check-in occurs >10 mins after start_time', expected: 'Auto-classified as Late instead of Present', status: 'Verified' },
  { id: 'TC-06', module: 'Duplicate Scan', scenario: 'Student scans same session QR twice', expected: 'HTTP 409 Conflict: duplicate scan blocked', status: 'Verified' },
  { id: 'TC-07', module: 'Leave Approval', scenario: 'Teacher approves student leave date range', expected: 'Leave status Approved; matching sessions set to Excused; parent notified', status: 'Verified' },
  { id: 'TC-08', module: 'Parent Alerts', scenario: 'Student marked Absent or drops below 75%', expected: 'Email + SMS notifications logged in Parent Alert Center', status: 'Verified' },
  { id: 'TC-09', module: '24h Edit Lock', scenario: 'Teacher edits session older than 24 hours', expected: 'Blocked with 403; Admin edit allowed and written to audit_logs', status: 'Verified' },
  { id: 'TC-10', module: 'CSV Bulk Import', scenario: 'Admin uploads CSV with valid + duplicate rows', expected: 'Valid rows inserted with parent accounts; duplicates reported cleanly', status: 'Verified' },
];

export const ProjectDocsView: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Mini-Project Documentation &amp; Deliverables</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          ER Schema, System Architecture, Project Report Outline, DFD, and Sample Test Cases
        </p>
      </div>

      {/* Report Outline */}
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center gap-2">
          <FileText className="w-5 h-5 text-indigo-600" />
          <h2 className="text-lg font-semibold">Project Report Outline</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          <div className="space-y-2">
            <h3 className="font-semibold text-sm text-slate-900 dark:text-white">1. Abstract &amp; Problem Statement</h3>
            <p>
              Coaching centres manage parallel exam batches (NEET, JEE, Foundation) where paper registers lead to proxy marking, delayed parent communication, and manual spreadsheet aggregation. This system automates multi-modal attendance capture (Manual, Time-Limited QR with GPS Geofencing, and Webcam Face Kiosk) while dispatching instant parent notifications.
            </p>
            <h3 className="font-semibold text-sm text-slate-900 dark:text-white pt-2">2. Key Objectives</h3>
            <p>
              Eliminate proxy attendance via rotating QR tokens and Haversine geofence verification; automate late-arrival classification via configurable grace periods; maintain an immutable 24-hour teacher / anytime admin audit log; provide role-based dashboards and PDF/Excel/CSV reporting.
            </p>
          </div>
          <div className="space-y-2">
            <h3 className="font-semibold text-sm text-slate-900 dark:text-white">3. System Architecture &amp; DFD</h3>
            <p>
              <strong>Level-0 DFD:</strong> External entities (Admin, Teacher, Student, Parent) interact with the Smart Attendance Engine via role-scoped REST APIs backed by SQLite persistence and the Notification Dispatcher.
            </p>
            <p>
              <strong>Level-1 DFD:</strong> 1.0 Authentication &amp; RBAC → 2.0 Student &amp; Batch Registry → 3.0 Session &amp; QR Generator → 4.0 Attendance Processor (Manual / QR+Geofence / Face) → 5.0 Leave &amp; Alert Engine → 6.0 Analytics &amp; Export.
            </p>
            <h3 className="font-semibold text-sm text-slate-900 dark:text-white pt-2">4. Future Scope</h3>
            <p>
              Biometric RFID hardware integration, automated WhatsApp Business API webhook templates, multi-branch centre tenancy, and predictive dropout risk scoring.
            </p>
          </div>
        </div>
      </div>

      {/* ER Schema Table */}
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center gap-2">
          <Database className="w-5 h-5 text-indigo-600" />
          <h2 className="text-lg font-semibold">Database Schema &amp; ER Relationships (13 Tables)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                <th className="py-2 pr-3 font-semibold">Table Name</th>
                <th className="py-2 px-3 font-semibold">Columns &amp; Keys</th>
                <th className="py-2 pl-3 font-semibold">Relationships</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {SCHEMA_TABLES.map((t) => (
                <tr key={t.name}>
                  <td className="py-2.5 pr-3 font-mono font-semibold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                    {t.name}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">{t.columns}</td>
                  <td className="py-2.5 pl-3 text-slate-500">{t.rel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sample Test Cases */}
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center gap-2">
          <TestTube2 className="w-5 h-5 text-emerald-600" />
          <h2 className="text-lg font-semibold">Sample Test Cases</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                <th className="py-2 pr-3 font-semibold">ID</th>
                <th className="py-2 px-3 font-semibold">Module</th>
                <th className="py-2 px-3 font-semibold">Test Scenario</th>
                <th className="py-2 px-3 font-semibold">Expected Outcome</th>
                <th className="py-2 pl-3 font-semibold text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {TEST_CASES.map((tc) => (
                <tr key={tc.id}>
                  <td className="py-2.5 pr-3 font-mono font-semibold">{tc.id}</td>
                  <td className="py-2.5 px-3 font-medium whitespace-nowrap">{tc.module}</td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{tc.scenario}</td>
                  <td className="py-2.5 px-3 text-slate-500">{tc.expected}</td>
                  <td className="py-2.5 pl-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                    {tc.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="p-4 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
        <Layers className="w-4 h-4 shrink-0 text-indigo-500" />
        <span>
          Full setup guide, API documentation, ER diagram, and default demo credentials are also saved in the repository&apos;s <code className="font-mono font-semibold">README.md</code>.
        </span>
      </div>
    </div>
  );
};
