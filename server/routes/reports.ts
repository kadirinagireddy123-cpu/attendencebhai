import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../auth.ts';
import { db } from '../db.ts';

export const reportsRouter = Router();

function csvEscape(val: unknown): string {
  const s = String(val ?? '');
  // Guard against spreadsheet formula injection
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function buildReportData(req: AuthenticatedRequest) {
  const startDate = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
  const endDate = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';
  const batchId = req.query.batchId ? Number(req.query.batchId) : null;
  const subjectId = req.query.subjectId ? Number(req.query.subjectId) : null;
  const studentId = req.query.studentId ? Number(req.query.studentId) : null;

  let query = `
    SELECT st.id as student_id, st.roll_number, st.name as student_name,
           b.name as batch_name, b.code as batch_code,
           COUNT(a.id) as total_sessions,
           SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) as present_count,
           SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END) as late_count,
           SUM(CASE WHEN a.status = 'Excused' THEN 1 ELSE 0 END) as excused_count,
           SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) as absent_count
    FROM students st
    JOIN batches b ON st.batch_id = b.id
    LEFT JOIN attendance a ON a.student_id = st.id
    LEFT JOIN sessions ses ON a.session_id = ses.id
    WHERE 1=1
  `;
  const params: unknown[] = [];

  if (startDate) {
    query += ' AND ses.session_date >= ?';
    params.push(startDate);
  }
  if (endDate) {
    query += ' AND ses.session_date <= ?';
    params.push(endDate);
  }
  if (batchId && !Number.isNaN(batchId)) {
    query += ' AND st.batch_id = ?';
    params.push(batchId);
  }
  if (subjectId && !Number.isNaN(subjectId)) {
    query += ' AND ses.subject_id = ?';
    params.push(subjectId);
  }
  if (studentId && !Number.isNaN(studentId)) {
    query += ' AND st.id = ?';
    params.push(studentId);
  }
  if (req.user!.role === 'teacher' && req.user!.teacher_id) {
    query += ' AND st.batch_id IN (SELECT DISTINCT batch_id FROM batch_subjects WHERE teacher_id = ?)';
    params.push(req.user!.teacher_id);
  }

  query += ' GROUP BY st.id ORDER BY b.id, st.roll_number';

  const rows = db.prepare(query).all(...params) as Array<{
    student_id: number;
    roll_number: string;
    student_name: string;
    batch_name: string;
    batch_code: string;
    total_sessions: number;
    present_count: number | null;
    late_count: number | null;
    excused_count: number | null;
    absent_count: number | null;
  }>;

  return rows.map((r) => {
    const total = r.total_sessions || 0;
    const present = r.present_count || 0;
    const late = r.late_count || 0;
    const excused = r.excused_count || 0;
    const absent = r.absent_count || 0;
    const pct = total > 0 ? Math.round(((present + late + excused) / total) * 1000) / 10 : 100;
    return {
      student_id: r.student_id,
      roll_number: r.roll_number,
      student_name: r.student_name,
      batch_name: r.batch_name,
      batch_code: r.batch_code,
      total_sessions: total,
      present,
      late,
      excused,
      absent,
      percentage: pct,
    };
  });
}

reportsRouter.get('/summary', requireAuth, requireRole('admin', 'teacher'), (req: AuthenticatedRequest, res) => {
  const report = buildReportData(req);
  res.json({ report });
});

reportsRouter.get('/export/csv', requireAuth, requireRole('admin', 'teacher'), (req: AuthenticatedRequest, res) => {
  const report = buildReportData(req);
  const header = [
    'Roll Number',
    'Student Name',
    'Batch',
    'Total Sessions',
    'Present',
    'Late',
    'Excused',
    'Absent',
    'Attendance %',
  ].join(',');

  const lines = report.map((r) =>
    [
      csvEscape(r.roll_number),
      csvEscape(r.student_name),
      csvEscape(r.batch_name),
      r.total_sessions,
      r.present,
      r.late,
      r.excused,
      r.absent,
      `${r.percentage}%`,
    ].join(',')
  );

  const csvContent = [header, ...lines].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="attendance_report.csv"');
  res.send(csvContent);
});
