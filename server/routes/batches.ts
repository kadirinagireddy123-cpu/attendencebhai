import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../auth.ts';
import { db } from '../db.ts';

export const batchesRouter = Router();

batchesRouter.get('/', requireAuth, (req: AuthenticatedRequest, res) => {
  let batchesQuery = `
    SELECT b.*,
      (SELECT COUNT(*) FROM students s WHERE s.batch_id = b.id) as student_count
    FROM batches b
  `;
  const params: unknown[] = [];

  if (req.user!.role === 'teacher' && req.user!.teacher_id) {
    batchesQuery += ` WHERE b.id IN (SELECT DISTINCT batch_id FROM batch_subjects WHERE teacher_id = ?)`;
    params.push(req.user!.teacher_id);
  }
  batchesQuery += ' ORDER BY b.id';

  const batches = db.prepare(batchesQuery).all(...params) as Array<Record<string, unknown>>;

  const assignments = db
    .prepare(
      `SELECT bs.id, bs.batch_id, bs.subject_id, bs.teacher_id, bs.weekly_hours,
              sub.name as subject_name, sub.code as subject_code, sub.color_hex,
              u.name as teacher_name
       FROM batch_subjects bs
       JOIN subjects sub ON bs.subject_id = sub.id
       JOIN teachers t ON bs.teacher_id = t.id
       JOIN users u ON t.user_id = u.id`
    )
    .all() as Array<Record<string, unknown>>;

  const enriched = batches.map((b) => ({
    ...b,
    subjects: assignments.filter((a) => a.batch_id === b.id),
  }));

  res.json({ batches: enriched });
});

batchesRouter.post('/', requireAuth, requireRole('admin'), (req, res) => {
  const { name, code, program, timing, days_of_week, room } = req.body as Record<string, unknown>;
  if (
    typeof name !== 'string' ||
    typeof code !== 'string' ||
    typeof program !== 'string' ||
    typeof timing !== 'string' ||
    typeof days_of_week !== 'string' ||
    !name.trim() ||
    !code.trim()
  ) {
    res.status(400).json({ error: 'Batch name, code, program, timing, and days are required' });
    return;
  }

  const dup = db
    .prepare('SELECT id FROM batches WHERE LOWER(code) = LOWER(?)')
    .get(code.trim());
  if (dup) {
    res.status(409).json({ error: 'Batch code already exists' });
    return;
  }

  const id = Number(
    db
      .prepare(
        `INSERT INTO batches (name, code, program, timing, days_of_week, room) VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        name.trim(),
        code.trim().toUpperCase(),
        program.trim(),
        timing.trim(),
        days_of_week.trim(),
        typeof room === 'string' && room.trim() ? room.trim() : 'Room 101'
      ).lastInsertRowid
  );

  res.status(201).json({ id, message: 'Batch created' });
});

batchesRouter.put('/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const { name, program, timing, days_of_week, room } = req.body as Record<string, unknown>;
  if (typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ error: 'Batch name is required' });
    return;
  }
  db.prepare(
    `UPDATE batches SET name = ?, program = ?, timing = ?, days_of_week = ?, room = ? WHERE id = ?`
  ).run(
    name.trim(),
    String(program || '').trim(),
    String(timing || '').trim(),
    String(days_of_week || '').trim(),
    String(room || 'Room 101').trim(),
    id
  );
  res.json({ message: 'Batch updated' });
});

batchesRouter.delete('/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const studentCount = (
    db.prepare('SELECT COUNT(*) as c FROM students WHERE batch_id = ?').get(id) as { c: number }
  ).c;
  if (studentCount > 0) {
    res.status(400).json({ error: 'Cannot delete a batch that still has enrolled students' });
    return;
  }
  db.prepare('DELETE FROM batches WHERE id = ?').run(id);
  res.json({ message: 'Batch deleted' });
});

batchesRouter.get('/subjects', requireAuth, (_req, res) => {
  const subjects = db.prepare('SELECT * FROM subjects ORDER BY id').all();
  res.json({ subjects });
});

batchesRouter.post('/subjects', requireAuth, requireRole('admin'), (req, res) => {
  const { name, code, color_hex } = req.body as Record<string, unknown>;
  if (typeof name !== 'string' || typeof code !== 'string' || !name.trim() || !code.trim()) {
    res.status(400).json({ error: 'Subject name and code are required' });
    return;
  }
  const dup = db
    .prepare('SELECT id FROM subjects WHERE LOWER(code) = LOWER(?)')
    .get(code.trim());
  if (dup) {
    res.status(409).json({ error: 'Subject code already exists' });
    return;
  }
  const id = Number(
    db
      .prepare('INSERT INTO subjects (name, code, color_hex) VALUES (?, ?, ?)')
      .run(
        name.trim(),
        code.trim().toUpperCase(),
        typeof color_hex === 'string' ? color_hex : '#4f46e5'
      ).lastInsertRowid
  );
  res.status(201).json({ id, message: 'Subject created' });
});

batchesRouter.get('/teachers', requireAuth, (_req, res) => {
  const teachers = db
    .prepare(
      `SELECT t.id, t.employee_code, t.specialization, t.phone, u.name, u.email, u.avatar_url
       FROM teachers t
       JOIN users u ON t.user_id = u.id
       ORDER BY t.id`
    )
    .all();
  res.json({ teachers });
});

batchesRouter.post('/:id/assign', requireAuth, requireRole('admin'), (req, res) => {
  const batchId = Number(req.params.id);
  const { subject_id, teacher_id, weekly_hours } = req.body as Record<string, unknown>;
  if (!subject_id || !teacher_id) {
    res.status(400).json({ error: 'Subject and teacher are required' });
    return;
  }

  db.prepare(
    `INSERT INTO batch_subjects (batch_id, subject_id, teacher_id, weekly_hours)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(batch_id, subject_id) DO UPDATE SET teacher_id = excluded.teacher_id, weekly_hours = excluded.weekly_hours`
  ).run(batchId, Number(subject_id), Number(teacher_id), Number(weekly_hours || 4));

  res.json({ message: 'Subject and teacher assigned to batch' });
});
