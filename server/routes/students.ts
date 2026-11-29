import { Router } from 'express';
import { type AuthenticatedRequest, hashPassword, requireAuth, requireRole } from '../auth.ts';
import { db, getStudentAttendanceStats } from '../db.ts';

export const studentsRouter = Router();

studentsRouter.get('/', requireAuth, requireRole('admin', 'teacher'), (req: AuthenticatedRequest, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const batchId = req.query.batchId ? Number(req.query.batchId) : null;

  let query = `
    SELECT s.id, s.roll_number, s.name, s.batch_id, s.parent_id, s.email, s.phone, s.photo_url, s.face_signature, s.enrollment_date,
           b.name as batch_name, b.code as batch_code,
           p.name as parent_name, p.phone as parent_phone, p.email as parent_email, p.relation as parent_relation
    FROM students s
    JOIN batches b ON s.batch_id = b.id
    JOIN parents p ON s.parent_id = p.id
    WHERE 1=1
  `;
  const params: unknown[] = [];

  if (batchId && !Number.isNaN(batchId)) {
    query += ' AND s.batch_id = ?';
    params.push(batchId);
  }
  if (search) {
    query += ' AND (LOWER(s.name) LIKE ? OR LOWER(s.roll_number) LIKE ? OR LOWER(p.name) LIKE ?)';
    const like = `%${search}%`;
    params.push(like, like, like);
  }

  // Teachers only view students in batches they teach
  if (req.user!.role === 'teacher' && req.user!.teacher_id) {
    query += ` AND s.batch_id IN (SELECT DISTINCT batch_id FROM batch_subjects WHERE teacher_id = ?)`;
    params.push(req.user!.teacher_id);
  }

  query += ' ORDER BY b.id, s.roll_number';

  const rows = db.prepare(query).all(...params) as Array<Record<string, unknown>>;
  const enriched = rows.map((row) => ({
    ...row,
    stats: getStudentAttendanceStats(Number(row.id)),
  }));

  res.json({ students: enriched });
});

studentsRouter.post('/', requireAuth, requireRole('admin'), (req, res) => {
  const {
    name,
    roll_number,
    batch_id,
    email,
    phone,
    photo_url,
    parent_name,
    parent_email,
    parent_phone,
    parent_relation,
  } = req.body as Record<string, unknown>;

  if (
    typeof name !== 'string' ||
    typeof roll_number !== 'string' ||
    typeof email !== 'string' ||
    typeof parent_name !== 'string' ||
    typeof parent_email !== 'string' ||
    !name.trim() ||
    !roll_number.trim() ||
    !email.trim() ||
    !batch_id
  ) {
    res.status(400).json({ error: 'Student name, roll number, email, batch, and parent details are required' });
    return;
  }

  const batchExists = db.prepare('SELECT id FROM batches WHERE id = ?').get(Number(batch_id));
  if (!batchExists) {
    res.status(400).json({ error: 'Selected batch does not exist' });
    return;
  }

  const duplicateRoll = db
    .prepare('SELECT id FROM students WHERE LOWER(roll_number) = LOWER(?)')
    .get(roll_number.trim());
  if (duplicateRoll) {
    res.status(409).json({ error: 'Roll number already exists' });
    return;
  }

  const duplicateEmail = db
    .prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)')
    .get(email.trim());
  if (duplicateEmail) {
    res.status(409).json({ error: 'Student email is already registered' });
    return;
  }

  try {
    const createdId = db.transaction(() => {
      // Find or create parent user + parent profile
      let parentRow = db
        .prepare('SELECT id FROM parents WHERE LOWER(email) = LOWER(?)')
        .get(parent_email.trim()) as { id: number } | undefined;

      if (!parentRow) {
        const existingParentUser = db
          .prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)')
          .get(parent_email.trim()) as { id: number } | undefined;

        const parentUserId = existingParentUser
          ? existingParentUser.id
          : Number(
              db
                .prepare(
                  `INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'parent')`
                )
                .run(parent_name.trim(), parent_email.trim(), hashPassword('Parent@123')).lastInsertRowid
            );

        const pId = Number(
          db
            .prepare(
              `INSERT INTO parents (user_id, name, phone, email, relation) VALUES (?, ?, ?, ?, ?)`
            )
            .run(
              parentUserId,
              parent_name.trim(),
              typeof parent_phone === 'string' ? parent_phone.trim() : '',
              parent_email.trim(),
              typeof parent_relation === 'string' && parent_relation.trim() ? parent_relation.trim() : 'Guardian'
            ).lastInsertRowid
        );
        parentRow = { id: pId };
      }

      const safePhoto =
        typeof photo_url === 'string' &&
        (photo_url === '' || photo_url.startsWith('/src/assets/') || photo_url.startsWith('data:image/'))
          ? photo_url
          : '';

      const studentUserId = Number(
        db
          .prepare(
            `INSERT INTO users (name, email, password_hash, role, avatar_url) VALUES (?, ?, ?, 'student', ?)`
          )
          .run(name.trim(), email.trim(), hashPassword('Student@123'), safePhoto).lastInsertRowid
      );

      return Number(
        db
          .prepare(
            `INSERT INTO students (user_id, roll_number, name, batch_id, parent_id, email, phone, photo_url, face_signature)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            studentUserId,
            roll_number.trim().toUpperCase(),
            name.trim(),
            Number(batch_id),
            parentRow.id,
            email.trim(),
            typeof phone === 'string' ? phone.trim() : '',
            safePhoto,
            `face-sig-${roll_number.trim().toLowerCase()}`
          ).lastInsertRowid
      );
    })();

    res.status(201).json({ id: createdId, message: 'Student added successfully' });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to add student' });
  }
});

studentsRouter.put('/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const { name, roll_number, batch_id, phone, photo_url, parent_name, parent_phone, parent_email } =
    req.body as Record<string, unknown>;

  const student = db.prepare('SELECT id, user_id, parent_id FROM students WHERE id = ?').get(id) as
    | { id: number; user_id: number; parent_id: number }
    | undefined;
  if (!student) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }

  db.transaction(() => {
    if (typeof name === 'string' && name.trim()) {
      db.prepare('UPDATE students SET name = ? WHERE id = ?').run(name.trim(), id);
      db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name.trim(), student.user_id);
    }
    if (typeof roll_number === 'string' && roll_number.trim()) {
      db.prepare('UPDATE students SET roll_number = ? WHERE id = ?').run(
        roll_number.trim().toUpperCase(),
        id
      );
    }
    if (batch_id) {
      db.prepare('UPDATE students SET batch_id = ? WHERE id = ?').run(Number(batch_id), id);
    }
    if (typeof phone === 'string') {
      db.prepare('UPDATE students SET phone = ? WHERE id = ?').run(phone.trim(), id);
    }
    if (
      typeof photo_url === 'string' &&
      (photo_url === '' || photo_url.startsWith('/src/assets/') || photo_url.startsWith('data:image/'))
    ) {
      db.prepare('UPDATE students SET photo_url = ? WHERE id = ?').run(photo_url, id);
      db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run(photo_url, student.user_id);
    }
    if (typeof parent_name === 'string' && parent_name.trim()) {
      db.prepare('UPDATE parents SET name = ? WHERE id = ?').run(parent_name.trim(), student.parent_id);
    }
    if (typeof parent_phone === 'string') {
      db.prepare('UPDATE parents SET phone = ? WHERE id = ?').run(parent_phone.trim(), student.parent_id);
    }
    if (typeof parent_email === 'string' && parent_email.trim()) {
      db.prepare('UPDATE parents SET email = ? WHERE id = ?').run(parent_email.trim(), student.parent_id);
    }
  })();

  res.json({ message: 'Student updated' });
});

studentsRouter.delete('/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const student = db.prepare('SELECT user_id FROM students WHERE id = ?').get(id) as
    | { user_id: number }
    | undefined;
  if (!student) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(student.user_id);
  res.json({ message: 'Student deleted' });
});

studentsRouter.post('/import-csv', requireAuth, requireRole('admin'), (req, res) => {
  const { rows } = req.body as {
    rows?: Array<{
      roll_number: string;
      name: string;
      batch_code: string;
      email: string;
      phone?: string;
      parent_name: string;
      parent_email: string;
      parent_phone?: string;
    }>;
  };

  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ error: 'CSV rows array is required' });
    return;
  }

  let imported = 0;
  const skipped: Array<{ roll_number: string; reason: string }> = [];

  const batchesByCode = new Map<string, number>();
  const batchRows = db.prepare('SELECT id, code FROM batches').all() as Array<{ id: number; code: string }>;
  for (const b of batchRows) batchesByCode.set(b.code.toUpperCase(), b.id);

  const studentDefaultHash = hashPassword('Student@123');
  const parentDefaultHash = hashPassword('Parent@123');

  db.transaction(() => {
    for (const r of rows) {
      const roll = String(r.roll_number || '').trim().toUpperCase();
      const name = String(r.name || '').trim();
      const batchCode = String(r.batch_code || '').trim().toUpperCase();
      const email = String(r.email || '').trim().toLowerCase();
      const parentName = String(r.parent_name || '').trim();
      const parentEmail = String(r.parent_email || '').trim().toLowerCase();

      if (!roll || !name || !batchCode || !email || !parentName || !parentEmail) {
        skipped.push({ roll_number: roll || '(blank)', reason: 'Missing required column(s)' });
        continue;
      }

      const batchId = batchesByCode.get(batchCode);
      if (!batchId) {
        skipped.push({ roll_number: roll, reason: `Unknown batch_code: ${batchCode}` });
        continue;
      }

      const exists = db
        .prepare('SELECT id FROM students WHERE roll_number = ? OR LOWER(email) = ?')
        .get(roll, email);
      if (exists) {
        skipped.push({ roll_number: roll, reason: 'Duplicate roll number or email' });
        continue;
      }

      let parentRow = db
        .prepare('SELECT id FROM parents WHERE LOWER(email) = ?')
        .get(parentEmail) as { id: number } | undefined;
      if (!parentRow) {
        const existingParentUser = db
          .prepare('SELECT id FROM users WHERE LOWER(email) = ?')
          .get(parentEmail) as { id: number } | undefined;
        const pUid = existingParentUser
          ? existingParentUser.id
          : Number(
              db
                .prepare(`INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'parent')`)
                .run(parentName, parentEmail, parentDefaultHash).lastInsertRowid
            );
        const pId = Number(
          db
            .prepare(`INSERT INTO parents (user_id, name, phone, email, relation) VALUES (?, ?, ?, ?, 'Guardian')`)
            .run(pUid, parentName, String(r.parent_phone || '').trim(), parentEmail).lastInsertRowid
        );
        parentRow = { id: pId };
      }

      const sUid = Number(
        db
          .prepare(`INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'student')`)
          .run(name, email, studentDefaultHash).lastInsertRowid
      );

      db.prepare(
        `INSERT INTO students (user_id, roll_number, name, batch_id, parent_id, email, phone, face_signature)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        sUid,
        roll,
        name,
        batchId,
        parentRow.id,
        email,
        String(r.phone || '').trim(),
        `face-sig-${roll.toLowerCase()}`
      );
      imported++;
    }
  })();

  res.json({ imported, skipped });
});
