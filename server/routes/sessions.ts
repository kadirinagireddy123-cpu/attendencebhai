import crypto from 'crypto';
import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../auth.ts';
import { db, getAllSettings } from '../db.ts';

export const sessionsRouter = Router();

sessionsRouter.get('/', requireAuth, (req: AuthenticatedRequest, res) => {
  const dateFilter = typeof req.query.date === 'string' ? req.query.date.trim() : '';
  const batchId = req.query.batchId ? Number(req.query.batchId) : null;

  let query = `
    SELECT ses.*,
           b.name as batch_name, b.code as batch_code, b.room,
           sub.name as subject_name, sub.code as subject_code, sub.color_hex,
           u.name as teacher_name,
           (SELECT COUNT(*) FROM students st WHERE st.batch_id = ses.batch_id) as total_students,
           (SELECT COUNT(*) FROM attendance a WHERE a.session_id = ses.id AND a.status IN ('Present', 'Late', 'Excused')) as attended_count,
           (SELECT COUNT(*) FROM attendance a WHERE a.session_id = ses.id) as marked_count
    FROM sessions ses
    JOIN batches b ON ses.batch_id = b.id
    JOIN subjects sub ON ses.subject_id = sub.id
    JOIN teachers t ON ses.teacher_id = t.id
    JOIN users u ON t.user_id = u.id
    WHERE 1=1
  `;
  const params: unknown[] = [];

  if (dateFilter) {
    query += ' AND ses.session_date = ?';
    params.push(dateFilter);
  }
  if (batchId && !Number.isNaN(batchId)) {
    query += ' AND ses.batch_id = ?';
    params.push(batchId);
  }
  if (req.user!.role === 'teacher' && req.user!.teacher_id) {
    query += ' AND ses.teacher_id = ?';
    params.push(req.user!.teacher_id);
  } else if (req.user!.role === 'student' && req.user!.student_id) {
    query += ' AND ses.batch_id = (SELECT batch_id FROM students WHERE id = ?)';
    params.push(req.user!.student_id);
  } else if (req.user!.role === 'parent' && req.user!.parent_id) {
    query += ' AND ses.batch_id IN (SELECT batch_id FROM students WHERE parent_id = ?)';
    params.push(req.user!.parent_id);
  }

  query += ' ORDER BY ses.session_date DESC, ses.start_time DESC LIMIT 80';

  const sessions = db.prepare(query).all(...params);
  res.json({ sessions });
});

sessionsRouter.post('/', requireAuth, requireRole('admin', 'teacher'), (req: AuthenticatedRequest, res) => {
  const { batch_id, subject_id, teacher_id, session_date, start_time, end_time, topic } =
    req.body as Record<string, unknown>;

  if (!batch_id || !subject_id || typeof session_date !== 'string' || typeof start_time !== 'string') {
    res.status(400).json({ error: 'Batch, subject, date, and start time are required' });
    return;
  }

  let resolvedTeacherId = Number(teacher_id || 0);
  if (req.user!.role === 'teacher' && req.user!.teacher_id) {
    resolvedTeacherId = req.user!.teacher_id;
  } else if (!resolvedTeacherId) {
    const bs = db
      .prepare('SELECT teacher_id FROM batch_subjects WHERE batch_id = ? AND subject_id = ?')
      .get(Number(batch_id), Number(subject_id)) as { teacher_id: number } | undefined;
    resolvedTeacherId = bs?.teacher_id || 1;
  }

  const settings = getAllSettings();
  const qrValidityMins = Number(settings.qr_validity_minutes || 5);
  const qrToken = `APEX-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  const qrExpiresAt = new Date(Date.now() + qrValidityMins * 60 * 1000).toISOString();

  const id = Number(
    db
      .prepare(
        `INSERT INTO sessions (batch_id, subject_id, teacher_id, session_date, start_time, end_time, topic, qr_token, qr_expires_at, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`
      )
      .run(
        Number(batch_id),
        Number(subject_id),
        resolvedTeacherId,
        session_date.trim(),
        start_time.trim(),
        typeof end_time === 'string' && end_time.trim() ? end_time.trim() : start_time.trim(),
        typeof topic === 'string' ? topic.trim() : '',
        qrToken,
        qrExpiresAt
      ).lastInsertRowid
  );

  res.status(201).json({ id, qr_token: qrToken, qr_expires_at: qrExpiresAt });
});

sessionsRouter.post('/:id/qr', requireAuth, requireRole('admin', 'teacher'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const session = db.prepare('SELECT id, teacher_id FROM sessions WHERE id = ?').get(id) as
    | { id: number; teacher_id: number }
    | undefined;

  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  if (req.user!.role === 'teacher' && req.user!.teacher_id !== session.teacher_id) {
    res.status(403).json({ error: 'You can only manage QR codes for your own sessions' });
    return;
  }

  const settings = getAllSettings();
  const qrValidityMins = Number(settings.qr_validity_minutes || 5);
  const qrToken = `APEX-${id}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const qrExpiresAt = new Date(Date.now() + qrValidityMins * 60 * 1000).toISOString();

  db.prepare(
    `UPDATE sessions SET qr_token = ?, qr_expires_at = ?, status = 'active' WHERE id = ?`
  ).run(qrToken, qrExpiresAt, id);

  res.json({ qr_token: qrToken, qr_expires_at: qrExpiresAt, validity_minutes: qrValidityMins });
});

sessionsRouter.put('/:id/status', requireAuth, requireRole('admin', 'teacher'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { status } = req.body as { status?: string };
  if (!status || !['scheduled', 'active', 'completed'].includes(status)) {
    res.status(400).json({ error: 'Valid status required' });
    return;
  }
  const session = db.prepare('SELECT id, teacher_id FROM sessions WHERE id = ?').get(id) as
    | { id: number; teacher_id: number }
    | undefined;
  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  if (req.user!.role === 'teacher' && req.user!.teacher_id !== session.teacher_id) {
    res.status(403).json({ error: 'You can only update your own sessions' });
    return;
  }
  db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run(status, id);
  res.json({ message: 'Session status updated' });
});
