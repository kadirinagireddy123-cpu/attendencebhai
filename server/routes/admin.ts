import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../auth.ts';
import { db, getAllSettings, getStudentAttendanceStats } from '../db.ts';
import { dispatchNotification } from '../notifications.ts';
import { seedDatabaseIfEmpty } from '../seed.ts';

export const adminRouter = Router();

adminRouter.get('/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const settings = getAllSettings();
  const threshold = Number(settings.attendance_threshold || 75);

  if (req.user!.role === 'admin') {
    const totalStudents = (db.prepare('SELECT COUNT(*) as c FROM students').get() as { c: number }).c;
    const totalBatches = (db.prepare('SELECT COUNT(*) as c FROM batches').get() as { c: number }).c;
    const totalTeachers = (db.prepare('SELECT COUNT(*) as c FROM teachers').get() as { c: number }).c;
    const pendingLeaves = (
      db.prepare("SELECT COUNT(*) as c FROM leave_requests WHERE status = 'Pending'").get() as { c: number }
    ).c;

    const todayAgg = db
      .prepare(
        `SELECT COUNT(a.id) as total,
                SUM(CASE WHEN a.status IN ('Present', 'Late', 'Excused') THEN 1 ELSE 0 END) as attended
         FROM attendance a
         JOIN sessions s ON a.session_id = s.id
         WHERE s.session_date = ?`
      )
      .get(todayStr) as { total: number; attended: number | null };

    const todayAttendancePct =
      todayAgg.total > 0 ? Math.round(((todayAgg.attended || 0) / todayAgg.total) * 1000) / 10 : 0;

    // Batch-wise comparison
    const batchComparison = db
      .prepare(
        `SELECT b.id, b.name, b.code,
                COUNT(a.id) as total_marks,
                SUM(CASE WHEN a.status IN ('Present', 'Late', 'Excused') THEN 1 ELSE 0 END) as attended_marks
         FROM batches b
         LEFT JOIN sessions s ON s.batch_id = b.id
         LEFT JOIN attendance a ON a.session_id = s.id
         GROUP BY b.id
         ORDER BY b.id`
      )
      .all() as Array<{ id: number; name: string; code: string; total_marks: number; attended_marks: number | null }>;

    const batchStats = batchComparison.map((b) => ({
      ...b,
      percentage: b.total_marks > 0 ? Math.round(((b.attended_marks || 0) / b.total_marks) * 1000) / 10 : 100,
    }));

    // 14-day trend
    const dailyTrend = db
      .prepare(
        `SELECT s.session_date as date,
                COUNT(a.id) as total,
                SUM(CASE WHEN a.status IN ('Present', 'Late', 'Excused') THEN 1 ELSE 0 END) as attended
         FROM sessions s
         JOIN attendance a ON a.session_id = s.id
         GROUP BY s.session_date
         ORDER BY s.session_date DESC
         LIMIT 14`
      )
      .all() as Array<{ date: string; total: number; attended: number }>;

    const trend = dailyTrend.reverse().map((d) => ({
      date: d.date,
      percentage: d.total > 0 ? Math.round((d.attended / d.total) * 1000) / 10 : 0,
    }));

    // Low attendance watchlist
    const allStudents = db
      .prepare(
        `SELECT st.id, st.roll_number, st.name, b.name as batch_name, p.id as parent_id, p.name as parent_name, p.email as parent_email, p.phone as parent_phone
         FROM students st
         JOIN batches b ON st.batch_id = b.id
         JOIN parents p ON st.parent_id = p.id`
      )
      .all() as Array<{
        id: number;
        roll_number: string;
        name: string;
        batch_name: string;
        parent_id: number;
        parent_name: string;
        parent_email: string;
        parent_phone: string;
      }>;

    const lowAttendanceList = allStudents
      .map((st) => ({ ...st, stats: getStudentAttendanceStats(st.id) }))
      .filter((st) => st.stats.total >= 3 && st.stats.percentage < threshold)
      .sort((a, b) => a.stats.percentage - b.stats.percentage);

    // Recent teacher activity
    const teacherActivity = db
      .prepare(
        `SELECT s.id, s.session_date, s.start_time, s.topic, s.status,
                b.name as batch_name, sub.name as subject_name, u.name as teacher_name,
                (SELECT COUNT(*) FROM attendance a WHERE a.session_id = s.id) as marked_count
         FROM sessions s
         JOIN batches b ON s.batch_id = b.id
         JOIN subjects sub ON s.subject_id = sub.id
         JOIN teachers t ON s.teacher_id = t.id
         JOIN users u ON t.user_id = u.id
         ORDER BY s.session_date DESC, s.start_time DESC
         LIMIT 8`
      )
      .all();

    res.json({
      role: 'admin',
      kpis: {
        totalStudents,
        todayAttendancePct,
        totalBatches,
        totalTeachers,
        pendingLeaves,
        belowThresholdCount: lowAttendanceList.length,
        threshold,
      },
      batchStats,
      trend,
      lowAttendanceList,
      teacherActivity,
    });
    return;
  }

  if (req.user!.role === 'teacher') {
    const teacherId = req.user!.teacher_id;
    const todayClasses = db
      .prepare(
        `SELECT s.*, b.name as batch_name, b.code as batch_code, b.room, sub.name as subject_name,
                (SELECT COUNT(*) FROM students st WHERE st.batch_id = s.batch_id) as total_students,
                (SELECT COUNT(*) FROM attendance a WHERE a.session_id = s.id AND a.status IN ('Present','Late','Excused')) as attended_count,
                (SELECT COUNT(*) FROM attendance a WHERE a.session_id = s.id) as marked_count
         FROM sessions s
         JOIN batches b ON s.batch_id = b.id
         JOIN subjects sub ON s.subject_id = sub.id
         WHERE s.teacher_id = ? AND s.session_date = ?
         ORDER BY s.start_time`
      )
      .all(teacherId, todayStr);

    const myBatches = db
      .prepare(
        `SELECT b.id, b.name, b.code, b.timing,
                (SELECT COUNT(*) FROM students st WHERE st.batch_id = b.id) as student_count,
                (SELECT COUNT(*) FROM attendance a JOIN sessions ses ON a.session_id = ses.id WHERE ses.batch_id = b.id AND ses.teacher_id = ?) as total_marks,
                (SELECT COUNT(*) FROM attendance a JOIN sessions ses ON a.session_id = ses.id WHERE ses.batch_id = b.id AND ses.teacher_id = ? AND a.status IN ('Present','Late','Excused')) as attended_marks
         FROM batches b
         WHERE b.id IN (SELECT DISTINCT batch_id FROM batch_subjects WHERE teacher_id = ?)`
      )
      .all(teacherId, teacherId, teacherId) as Array<Record<string, unknown>>;

    const pendingLeaves = (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM leave_requests lr
           JOIN students st ON lr.student_id = st.id
           WHERE lr.status = 'Pending'
             AND st.batch_id IN (SELECT DISTINCT batch_id FROM batch_subjects WHERE teacher_id = ?)`
        )
        .get(teacherId) as { c: number }
    ).c;

    res.json({
      role: 'teacher',
      todayClasses,
      myBatches: myBatches.map((b) => ({
        ...b,
        percentage:
          Number(b.total_marks) > 0
            ? Math.round((Number(b.attended_marks) / Number(b.total_marks)) * 1000) / 10
            : 100,
      })),
      pendingLeaves,
    });
    return;
  }

  // Student or Parent
  let studentIds: number[] = [];
  if (req.user!.role === 'student' && req.user!.student_id) {
    studentIds = [req.user!.student_id];
  } else if (req.user!.role === 'parent' && req.user!.parent_id) {
    const kids = db
      .prepare('SELECT id FROM students WHERE parent_id = ?')
      .all(req.user!.parent_id) as Array<{ id: number }>;
    studentIds = kids.map((k) => k.id);
  }

  const children = db
    .prepare(
      `SELECT st.id, st.roll_number, st.name, st.photo_url, b.name as batch_name, b.code as batch_code, b.timing
       FROM students st
       JOIN batches b ON st.batch_id = b.id
       WHERE st.id IN (${studentIds.length ? studentIds.map(() => '?').join(',') : '-1'})`
    )
    .all(...studentIds);

  res.json({
    role: req.user!.role,
    children,
    threshold,
  });
});

adminRouter.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  let query = `
    SELECT n.*, st.name as student_name, st.roll_number
    FROM notifications n
    LEFT JOIN students st ON n.student_id = st.id
    WHERE 1=1
  `;
  const params: unknown[] = [];

  if (req.user!.role === 'parent' && req.user!.parent_id) {
    query += ' AND n.parent_id = ?';
    params.push(req.user!.parent_id);
  } else if (req.user!.role === 'student' && req.user!.student_id) {
    query += ' AND n.student_id = ?';
    params.push(req.user!.student_id);
  } else if (req.user!.role === 'teacher' && req.user!.teacher_id) {
    query += ' AND st.batch_id IN (SELECT DISTINCT batch_id FROM batch_subjects WHERE teacher_id = ?)';
    params.push(req.user!.teacher_id);
  }

  query += ' ORDER BY n.created_at DESC, n.id DESC LIMIT 100';
  const notifications = db.prepare(query).all(...params);
  res.json({ notifications });
});

adminRouter.post('/notifications/weekly-summary', requireAuth, requireRole('admin'), async (_req, res) => {
  const settings = getAllSettings();
  const students = db
    .prepare(
      `SELECT st.id, st.name, st.roll_number, p.id as parent_id, p.name as parent_name, p.email as parent_email, p.phone as parent_phone
       FROM students st
       JOIN parents p ON st.parent_id = p.id`
    )
    .all() as Array<{
      id: number;
      name: string;
      roll_number: string;
      parent_id: number;
      parent_name: string;
      parent_email: string;
      parent_phone: string;
    }>;

  let sentCount = 0;
  for (const st of students) {
    const stats = getStudentAttendanceStats(st.id);
    const msg = `Weekly Summary for ${st.name} (${st.roll_number}): ${stats.percentage}% overall attendance (${stats.present} Present, ${stats.late} Late, ${stats.excused} Excused, ${stats.absent} Absent out of ${stats.total} sessions).`;
    if (settings.email_alerts_enabled === 'true') {
      await dispatchNotification({
        parentId: st.parent_id,
        studentId: st.id,
        channel: 'email',
        eventType: 'weekly_summary',
        recipient: st.parent_email,
        subject: `Weekly Attendance Report: ${st.name}`,
        message: msg,
      });
      sentCount++;
    }
  }

  res.json({ message: `Weekly attendance summary dispatched to ${sentCount} parents`, count: sentCount });
});

adminRouter.post('/notifications/alert-student', requireAuth, requireRole('admin', 'teacher'), async (req, res) => {
  const { student_id } = req.body as { student_id?: number };
  if (!student_id) {
    res.status(400).json({ error: 'Student ID required' });
    return;
  }

  const st = db
    .prepare(
      `SELECT st.id, st.name, st.roll_number, p.id as parent_id, p.name as parent_name, p.email as parent_email, p.phone as parent_phone
       FROM students st
       JOIN parents p ON st.parent_id = p.id
       WHERE st.id = ?`
    )
    .get(Number(student_id)) as
    | {
        id: number;
        name: string;
        roll_number: string;
        parent_id: number;
        parent_name: string;
        parent_email: string;
        parent_phone: string;
      }
    | undefined;

  if (!st) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }

  const stats = getStudentAttendanceStats(st.id);
  const msg = `Dear ${st.parent_name}, this is an attendance alert for ${st.name} (${st.roll_number}). Current attendance stands at ${stats.percentage}% (${stats.absent} absences). Kindly ensure regular class attendance.`;

  await dispatchNotification({
    parentId: st.parent_id,
    studentId: st.id,
    channel: 'email',
    eventType: 'low_attendance',
    recipient: st.parent_email,
    subject: `Parent Notice: Attendance Update for ${st.name}`,
    message: msg,
  });

  await dispatchNotification({
    parentId: st.parent_id,
    studentId: st.id,
    channel: 'sms',
    eventType: 'low_attendance',
    recipient: st.parent_phone,
    subject: 'Attendance SMS Notice',
    message: msg,
  });

  res.json({ message: `Alert sent to ${st.parent_name}` });
});

adminRouter.get('/audit-logs', requireAuth, requireRole('admin', 'teacher'), (_req, res) => {
  const logs = db
    .prepare(
      `SELECT al.*, st.name as student_name, st.roll_number,
              ses.session_date, ses.start_time, sub.name as subject_name, b.name as batch_name
       FROM audit_logs al
       JOIN students st ON al.student_id = st.id
       JOIN sessions ses ON al.session_id = ses.id
       JOIN subjects sub ON ses.subject_id = sub.id
       JOIN batches b ON ses.batch_id = b.id
       ORDER BY al.created_at DESC, al.id DESC
       LIMIT 150`
    )
    .all();

  res.json({ logs });
});

adminRouter.get('/settings', requireAuth, (_req, res) => {
  res.json({ settings: getAllSettings() });
});

adminRouter.put('/settings', requireAuth, requireRole('admin'), (req, res) => {
  const updates = req.body as Record<string, unknown>;
  const allowedKeys = new Set([
    'centre_name',
    'attendance_threshold',
    'grace_period_minutes',
    'qr_validity_minutes',
    'centre_latitude',
    'centre_longitude',
    'centre_radius_meters',
    'geofence_enabled',
    'email_alerts_enabled',
    'sms_alerts_enabled',
    'whatsapp_alerts_enabled',
    'smtp_mode',
  ]);

  const stmt = db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );

  db.transaction(() => {
    for (const [k, v] of Object.entries(updates)) {
      if (allowedKeys.has(k) && v !== undefined && v !== null) {
        stmt.run(k, String(v).trim());
      }
    }
  })();

  res.json({ settings: getAllSettings(), message: 'Settings saved' });
});

adminRouter.post('/admin/reset-demo', requireAuth, requireRole('admin'), (_req, res) => {
  seedDatabaseIfEmpty(true);
  res.json({ message: 'Demo database reset cleanly' });
});
