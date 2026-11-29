import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../auth.ts';
import { db } from '../db.ts';
import { dispatchNotification } from '../notifications.ts';

export const leavesRouter = Router();

leavesRouter.get('/', requireAuth, (req: AuthenticatedRequest, res) => {
  let query = `
    SELECT lr.*, st.name as student_name, st.roll_number, b.name as batch_name,
           u.name as reviewer_name
    FROM leave_requests lr
    JOIN students st ON lr.student_id = st.id
    JOIN batches b ON st.batch_id = b.id
    LEFT JOIN users u ON lr.reviewed_by_user_id = u.id
    WHERE 1=1
  `;
  const params: unknown[] = [];

  if (req.user!.role === 'student' && req.user!.student_id) {
    query += ' AND lr.student_id = ?';
    params.push(req.user!.student_id);
  } else if (req.user!.role === 'parent' && req.user!.parent_id) {
    query += ' AND st.parent_id = ?';
    params.push(req.user!.parent_id);
  } else if (req.user!.role === 'teacher' && req.user!.teacher_id) {
    query += ' AND st.batch_id IN (SELECT DISTINCT batch_id FROM batch_subjects WHERE teacher_id = ?)';
    params.push(req.user!.teacher_id);
  }

  query += ' ORDER BY lr.created_at DESC';
  const leaves = db.prepare(query).all(...params);
  res.json({ leaves });
});

leavesRouter.post('/', requireAuth, requireRole('student', 'parent', 'admin'), (req: AuthenticatedRequest, res) => {
  const { student_id, start_date, end_date, reason } = req.body as {
    student_id?: number;
    start_date?: string;
    end_date?: string;
    reason?: string;
  };

  let targetStudentId = Number(student_id || 0);
  if (req.user!.role === 'student') {
    targetStudentId = req.user!.student_id || 0;
  } else if (req.user!.role === 'parent') {
    if (targetStudentId) {
      const owns = db
        .prepare('SELECT id FROM students WHERE id = ? AND parent_id = ?')
        .get(targetStudentId, req.user!.parent_id);
      if (!owns) {
        res.status(403).json({ error: 'You can only apply leave for your own ward' });
        return;
      }
    } else {
      const firstChild = db
        .prepare('SELECT id FROM students WHERE parent_id = ? LIMIT 1')
        .get(req.user!.parent_id) as { id: number } | undefined;
      targetStudentId = firstChild?.id || 0;
    }
  }

  if (!targetStudentId || typeof start_date !== 'string' || typeof end_date !== 'string' || typeof reason !== 'string' || !reason.trim()) {
    res.status(400).json({ error: 'Student, start date, end date, and reason are required' });
    return;
  }

  if (end_date < start_date) {
    res.status(400).json({ error: 'End date cannot be earlier than start date' });
    return;
  }

  const id = Number(
    db
      .prepare(
        `INSERT INTO leave_requests (student_id, requested_by_user_id, start_date, end_date, reason)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(targetStudentId, req.user!.id, start_date.trim(), end_date.trim(), reason.trim())
      .lastInsertRowid
  );

  res.status(201).json({ id, message: 'Leave request submitted' });
});

leavesRouter.put('/:id/review', requireAuth, requireRole('admin', 'teacher'), async (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { status, review_note } = req.body as { status?: string; review_note?: string };

  if (status !== 'Approved' && status !== 'Rejected') {
    res.status(400).json({ error: 'Status must be Approved or Rejected' });
    return;
  }

  const leave = db
    .prepare(
      `SELECT lr.*, st.batch_id, st.name as student_name, st.roll_number,
              p.id as parent_id, p.email as parent_email, p.name as parent_name
       FROM leave_requests lr
       JOIN students st ON lr.student_id = st.id
       JOIN parents p ON st.parent_id = p.id
       WHERE lr.id = ?`
    )
    .get(id) as
    | {
        id: number;
        student_id: number;
        batch_id: number;
        start_date: string;
        end_date: string;
        student_name: string;
        roll_number: string;
        parent_id: number;
        parent_email: string;
        parent_name: string;
      }
    | undefined;

  if (!leave) {
    res.status(404).json({ error: 'Leave request not found' });
    return;
  }

  if (req.user!.role === 'teacher' && req.user!.teacher_id) {
    const teachesBatch = db
      .prepare('SELECT id FROM batch_subjects WHERE batch_id = ? AND teacher_id = ?')
      .get(leave.batch_id, req.user!.teacher_id);
    if (!teachesBatch) {
      res.status(403).json({ error: 'You can only review leave requests for your batches' });
      return;
    }
  }

  db.transaction(() => {
    db.prepare(
      `UPDATE leave_requests
       SET status = ?, reviewed_by_user_id = ?, review_note = ?, reviewed_at = datetime('now')
       WHERE id = ?`
    ).run(status, req.user!.id, typeof review_note === 'string' ? review_note.trim() : '', id);

    // If Approved, mark any sessions for the student's batch within the leave dates as Excused
    if (status === 'Approved') {
      const matchingSessions = db
        .prepare(
          `SELECT id FROM sessions WHERE batch_id = ? AND session_date >= ? AND session_date <= ?`
        )
        .all(leave.batch_id, leave.start_date, leave.end_date) as Array<{ id: number }>;

      for (const s of matchingSessions) {
        db.prepare(
          `INSERT INTO attendance (session_id, student_id, status, method, marked_by_user_id)
           VALUES (?, ?, 'Excused', 'leave', ?)
           ON CONFLICT(session_id, student_id) DO UPDATE SET
             status = 'Excused',
             method = 'leave',
             marked_by_user_id = excluded.marked_by_user_id,
             updated_at = datetime('now')`
        ).run(s.id, leave.student_id, req.user!.id);
      }
    }
  })();

  await dispatchNotification({
    parentId: leave.parent_id,
    studentId: leave.student_id,
    channel: 'email',
    eventType: 'leave_update',
    recipient: leave.parent_email,
    subject: `Leave ${status}: ${leave.student_name}`,
    message: `Dear ${leave.parent_name}, the leave request for ${leave.student_name} (${leave.roll_number}) from ${leave.start_date} to ${leave.end_date} has been ${status}.`,
  });

  res.json({ message: `Leave request ${status.toLowerCase()}` });
});
