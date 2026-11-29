import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../auth.ts';
import { db, getAllSettings, haversineDistanceMeters } from '../db.ts';
import { evaluateAttendanceAlerts } from '../notifications.ts';

export const attendanceRouter = Router();

function getClientIp(req: AuthenticatedRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || '127.0.0.1';
}

function isWithin24Hours(sessionDate: string, startTime: string): boolean {
  const dt = new Date(`${sessionDate}T${startTime}:00`);
  if (Number.isNaN(dt.getTime())) return true;
  const diffHours = (Date.now() - dt.getTime()) / (1000 * 60 * 60);
  return diffHours <= 24;
}

function computeCheckInStatus(sessionDate: string, startTime: string, graceMins: number): 'Present' | 'Late' {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  if (sessionDate !== todayStr) return 'Present';
  const [hh, mm] = startTime.split(':').map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return 'Present';
  const startDt = new Date(now);
  startDt.setHours(hh, mm, 0, 0);
  const diffMins = (now.getTime() - startDt.getTime()) / 60000;
  return diffMins > graceMins ? 'Late' : 'Present';
}

attendanceRouter.get('/session/:sessionId', requireAuth, requireRole('admin', 'teacher'), (req: AuthenticatedRequest, res) => {
  const sessionId = Number(req.params.sessionId);
  const session = db
    .prepare(
      `SELECT ses.*, b.name as batch_name, b.code as batch_code, sub.name as subject_name, u.name as teacher_name
       FROM sessions ses
       JOIN batches b ON ses.batch_id = b.id
       JOIN subjects sub ON ses.subject_id = sub.id
       JOIN teachers t ON ses.teacher_id = t.id
       JOIN users u ON t.user_id = u.id
       WHERE ses.id = ?`
    )
    .get(sessionId) as
    | {
        id: number;
        batch_id: number;
        teacher_id: number;
        session_date: string;
        start_time: string;
        [key: string]: unknown;
      }
    | undefined;

  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }

  if (req.user!.role === 'teacher' && req.user!.teacher_id !== session.teacher_id) {
    res.status(403).json({ error: 'You can only view attendance for your assigned sessions' });
    return;
  }

  const roster = db
    .prepare(
      `SELECT st.id as student_id, st.roll_number, st.name, st.photo_url, st.face_signature,
              a.id as attendance_id, a.status, a.check_in_time, a.method, a.ip_address, a.device_info, a.distance_meters, a.updated_at
       FROM students st
       LEFT JOIN attendance a ON a.student_id = st.id AND a.session_id = ?
       WHERE st.batch_id = ?
       ORDER BY st.roll_number`
    )
    .all(sessionId, session.batch_id);

  const canEdit = req.user!.role === 'admin' || isWithin24Hours(session.session_date, session.start_time);

  res.json({ session, roster, canEdit });
});

attendanceRouter.post('/manual', requireAuth, requireRole('admin', 'teacher'), async (req: AuthenticatedRequest, res) => {
  const { session_id, records, reason } = req.body as {
    session_id?: number;
    records?: Array<{ student_id: number; status: 'Present' | 'Absent' | 'Late' | 'Excused' }>;
    reason?: string;
  };

  if (!session_id || !Array.isArray(records) || records.length === 0) {
    res.status(400).json({ error: 'Session ID and attendance records are required' });
    return;
  }

  const session = db
    .prepare('SELECT id, batch_id, teacher_id, session_date, start_time FROM sessions WHERE id = ?')
    .get(Number(session_id)) as
    | { id: number; batch_id: number; teacher_id: number; session_date: string; start_time: string }
    | undefined;

  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }

  if (req.user!.role === 'teacher') {
    if (req.user!.teacher_id !== session.teacher_id) {
      res.status(403).json({ error: 'You can only mark attendance for your own sessions' });
      return;
    }
    if (!isWithin24Hours(session.session_date, session.start_time)) {
      res.status(403).json({ error: '24-hour teacher edit window has expired. Contact Admin to update.' });
      return;
    }
  }

  const validStatuses = new Set(['Present', 'Absent', 'Late', 'Excused']);
  const ip = getClientIp(req);
  const nowStamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const changedForAlerts: Array<{ student_id: number; status: string }> = [];

  db.transaction(() => {
    for (const rec of records) {
      if (!validStatuses.has(rec.status)) continue;
      const studentInBatch = db
        .prepare('SELECT id FROM students WHERE id = ? AND batch_id = ?')
        .get(Number(rec.student_id), session.batch_id);
      if (!studentInBatch) continue;

      const existing = db
        .prepare('SELECT id, status FROM attendance WHERE session_id = ? AND student_id = ?')
        .get(session.id, Number(rec.student_id)) as { id: number; status: string } | undefined;

      const checkInTime = rec.status === 'Absent' || rec.status === 'Excused' ? null : nowStamp;

      if (existing) {
        if (existing.status !== rec.status) {
          db.prepare(
            `UPDATE attendance
             SET status = ?, check_in_time = COALESCE(check_in_time, ?), method = 'manual', marked_by_user_id = ?, updated_at = datetime('now')
             WHERE id = ?`
          ).run(rec.status, checkInTime, req.user!.id, existing.id);

          db.prepare(
            `INSERT INTO audit_logs (attendance_id, session_id, student_id, actor_user_id, actor_name, actor_role, old_status, new_status, reason, ip_address)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            existing.id,
            session.id,
            Number(rec.student_id),
            req.user!.id,
            req.user!.name,
            req.user!.role,
            existing.status,
            rec.status,
            typeof reason === 'string' && reason.trim() ? reason.trim() : 'Manual register update',
            ip
          );
          changedForAlerts.push({ student_id: Number(rec.student_id), status: rec.status });
        }
      } else {
        const attId = Number(
          db
            .prepare(
              `INSERT INTO attendance (session_id, student_id, status, check_in_time, method, marked_by_user_id)
               VALUES (?, ?, ?, ?, 'manual', ?)`
            )
            .run(session.id, Number(rec.student_id), rec.status, checkInTime, req.user!.id).lastInsertRowid
        );
        if (rec.status === 'Absent') {
          changedForAlerts.push({ student_id: Number(rec.student_id), status: rec.status });
        }
        // Log initial mark when corrected later or when Excused manually
        if (rec.status === 'Excused') {
          db.prepare(
            `INSERT INTO audit_logs (attendance_id, session_id, student_id, actor_user_id, actor_name, actor_role, old_status, new_status, reason, ip_address)
             VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`
          ).run(
            attId,
            session.id,
            Number(rec.student_id),
            req.user!.id,
            req.user!.name,
            req.user!.role,
            rec.status,
            typeof reason === 'string' && reason.trim() ? reason.trim() : 'Marked Excused',
            ip
          );
        }
      }
    }
  })();

  for (const item of changedForAlerts) {
    await evaluateAttendanceAlerts(item.student_id, session.id, item.status);
  }

  res.json({ message: 'Attendance saved successfully', updated: records.length });
});

attendanceRouter.post('/qr-checkin', requireAuth, async (req: AuthenticatedRequest, res) => {
  const { qr_token, latitude, longitude, student_id } = req.body as {
    qr_token?: string;
    latitude?: number;
    longitude?: number;
    student_id?: number;
  };

  if (typeof qr_token !== 'string' || !qr_token.trim()) {
    res.status(400).json({ error: 'QR token is required' });
    return;
  }

  const session = db
    .prepare('SELECT * FROM sessions WHERE qr_token = ?')
    .get(qr_token.trim()) as
    | {
        id: number;
        batch_id: number;
        session_date: string;
        start_time: string;
        qr_expires_at: string | null;
      }
    | undefined;

  if (!session) {
    res.status(404).json({ error: 'Invalid QR code — session not found' });
    return;
  }

  if (!session.qr_expires_at || Date.now() > new Date(session.qr_expires_at).getTime()) {
    res.status(410).json({ error: 'QR code has expired. Ask your teacher to regenerate a fresh QR code.' });
    return;
  }

  // Resolve which student is checking in
  let targetStudentId = req.user!.student_id;
  if (!targetStudentId && (req.user!.role === 'admin' || req.user!.role === 'teacher') && student_id) {
    targetStudentId = Number(student_id);
  }
  if (!targetStudentId) {
    res.status(403).json({ error: 'Student identity required for QR check-in' });
    return;
  }

  const student = db
    .prepare('SELECT id, name, roll_number, batch_id FROM students WHERE id = ?')
    .get(targetStudentId) as { id: number; name: string; roll_number: string; batch_id: number } | undefined;

  if (!student || student.batch_id !== session.batch_id) {
    res.status(403).json({ error: 'You are not enrolled in the batch for this QR session' });
    return;
  }

  // Anti-proxy: one scan per student per session
  const existing = db
    .prepare('SELECT id, status FROM attendance WHERE session_id = ? AND student_id = ?')
    .get(session.id, student.id) as { id: number; status: string } | undefined;

  if (existing && (existing.status === 'Present' || existing.status === 'Late')) {
    res.status(409).json({ error: 'Duplicate scan blocked: attendance already marked for this session' });
    return;
  }

  const settings = getAllSettings();
  const geofenceEnabled = settings.geofence_enabled === 'true';
  let distanceMeters: number | null = null;

  if (geofenceEnabled) {
    if (typeof latitude !== 'number' || typeof longitude !== 'number' || Number.isNaN(latitude) || Number.isNaN(longitude)) {
      res.status(400).json({ error: 'Location permission is required to verify you are inside the coaching centre geofence' });
      return;
    }
    const centreLat = Number(settings.centre_latitude || 12.9716);
    const centreLng = Number(settings.centre_longitude || 77.5946);
    const maxRadius = Number(settings.centre_radius_meters || 250);
    distanceMeters = haversineDistanceMeters(latitude, longitude, centreLat, centreLng);
    if (distanceMeters > maxRadius) {
      res.status(403).json({
        error: `Geofence check failed: you are ${distanceMeters}m away (allowed radius: ${maxRadius}m)`,
        distance_meters: distanceMeters,
      });
      return;
    }
  }

  const graceMins = Number(settings.grace_period_minutes || 10);
  const status = computeCheckInStatus(session.session_date, session.start_time, graceMins);
  const checkInTime = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const ip = getClientIp(req);
  const deviceInfo = String(req.headers['user-agent'] || 'Unknown Device').slice(0, 140);

  if (existing) {
    db.prepare(
      `UPDATE attendance
       SET status = ?, check_in_time = ?, method = 'qr', ip_address = ?, device_info = ?, latitude = ?, longitude = ?, distance_meters = ?, marked_by_user_id = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(status, checkInTime, ip, deviceInfo, latitude ?? null, longitude ?? null, distanceMeters, req.user!.id, existing.id);
  } else {
    db.prepare(
      `INSERT INTO attendance (session_id, student_id, status, check_in_time, method, ip_address, device_info, latitude, longitude, distance_meters, marked_by_user_id)
       VALUES (?, ?, ?, ?, 'qr', ?, ?, ?, ?, ?, ?)`
    ).run(session.id, student.id, status, checkInTime, ip, deviceInfo, latitude ?? null, longitude ?? null, distanceMeters, req.user!.id);
  }

  res.json({
    message: `Checked in as ${status}`,
    status,
    student_name: student.name,
    roll_number: student.roll_number,
    distance_meters: distanceMeters,
    ip_address: ip,
  });
});

attendanceRouter.post('/face-checkin', requireAuth, requireRole('admin', 'teacher'), (req: AuthenticatedRequest, res) => {
  const { session_id, student_id, confidence } = req.body as {
    session_id?: number;
    student_id?: number;
    confidence?: number;
  };

  if (!session_id || !student_id) {
    res.status(400).json({ error: 'Session ID and matched Student ID are required' });
    return;
  }

  const session = db
    .prepare('SELECT id, batch_id, session_date, start_time FROM sessions WHERE id = ?')
    .get(Number(session_id)) as
    | { id: number; batch_id: number; session_date: string; start_time: string }
    | undefined;

  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }

  const student = db
    .prepare('SELECT id, name, roll_number, batch_id FROM students WHERE id = ?')
    .get(Number(student_id)) as { id: number; name: string; roll_number: string; batch_id: number } | undefined;

  if (!student || student.batch_id !== session.batch_id) {
    res.status(400).json({ error: 'Matched student does not belong to this session batch' });
    return;
  }

  const settings = getAllSettings();
  const graceMins = Number(settings.grace_period_minutes || 10);
  const status = computeCheckInStatus(session.session_date, session.start_time, graceMins);
  const checkInTime = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const ip = getClientIp(req);
  const confScore = typeof confidence === 'number' ? Math.round(confidence * 100) / 100 : 0.96;

  db.prepare(
    `INSERT INTO attendance (session_id, student_id, status, check_in_time, method, ip_address, device_info, marked_by_user_id)
     VALUES (?, ?, ?, ?, 'face', ?, ?, ?)
     ON CONFLICT(session_id, student_id) DO UPDATE SET
       status = excluded.status,
       check_in_time = excluded.check_in_time,
       method = 'face',
       ip_address = excluded.ip_address,
       device_info = excluded.device_info,
       updated_at = datetime('now')`
  ).run(
    session.id,
    student.id,
    status,
    checkInTime,
    ip,
    `Webcam Face Kiosk (confidence ${(confScore * 100).toFixed(0)}%)`,
    req.user!.id
  );

  res.json({
    message: `${student.name} (${student.roll_number}) verified & marked ${status}`,
    status,
    student_id: student.id,
    student_name: student.name,
  });
});

attendanceRouter.get('/student/:studentId', requireAuth, (req: AuthenticatedRequest, res) => {
  const studentId = Number(req.params.studentId);

  if (req.user!.role === 'student' && req.user!.student_id !== studentId) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }
  if (req.user!.role === 'parent') {
    const child = db
      .prepare('SELECT id FROM students WHERE id = ? AND parent_id = ?')
      .get(studentId, req.user!.parent_id);
    if (!child) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }
  }

  const student = db
    .prepare(
      `SELECT s.*, b.name as batch_name, b.code as batch_code, b.timing,
              p.name as parent_name, p.phone as parent_phone, p.email as parent_email
       FROM students s
       JOIN batches b ON s.batch_id = b.id
       JOIN parents p ON s.parent_id = p.id
       WHERE s.id = ?`
    )
    .get(studentId);

  if (!student) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }

  const records = db
    .prepare(
      `SELECT a.id, a.status, a.check_in_time, a.method, a.distance_meters,
              ses.id as session_id, ses.session_date, ses.start_time, ses.end_time, ses.topic,
              sub.id as subject_id, sub.name as subject_name, sub.code as subject_code, sub.color_hex
       FROM attendance a
       JOIN sessions ses ON a.session_id = ses.id
       JOIN subjects sub ON ses.subject_id = sub.id
       WHERE a.student_id = ?
       ORDER BY ses.session_date DESC, ses.start_time DESC`
    )
    .all(studentId) as Array<{
      id: number;
      status: string;
      check_in_time: string | null;
      method: string;
      session_date: string;
      subject_id: number;
      subject_name: string;
      subject_code: string;
      color_hex: string;
      [key: string]: unknown;
    }>;

  const subjectMap = new Map<
    number,
    { subject_id: number; subject_name: string; subject_code: string; color_hex: string; total: number; attended: number }
  >();
  const calendarMap = new Map<string, { date: string; statuses: string[] }>();

  let present = 0;
  let late = 0;
  let excused = 0;
  let absent = 0;

  for (const r of records) {
    if (r.status === 'Present') present++;
    else if (r.status === 'Late') late++;
    else if (r.status === 'Excused') excused++;
    else absent++;

    if (!subjectMap.has(r.subject_id)) {
      subjectMap.set(r.subject_id, {
        subject_id: r.subject_id,
        subject_name: r.subject_name,
        subject_code: r.subject_code,
        color_hex: r.color_hex,
        total: 0,
        attended: 0,
      });
    }
    const subEntry = subjectMap.get(r.subject_id)!;
    subEntry.total++;
    if (r.status !== 'Absent') subEntry.attended++;

    if (!calendarMap.has(r.session_date)) {
      calendarMap.set(r.session_date, { date: r.session_date, statuses: [] });
    }
    calendarMap.get(r.session_date)!.statuses.push(r.status);
  }

  const total = records.length;
  const percentage = total > 0 ? Math.round(((present + late + excused) / total) * 1000) / 10 : 100;

  const subjectBreakdown = Array.from(subjectMap.values()).map((s) => ({
    ...s,
    percentage: s.total > 0 ? Math.round((s.attended / s.total) * 1000) / 10 : 100,
  }));

  res.json({
    student,
    summary: { total, present, late, excused, absent, percentage },
    subjectBreakdown,
    calendar: Array.from(calendarMap.values()),
    records,
  });
});
