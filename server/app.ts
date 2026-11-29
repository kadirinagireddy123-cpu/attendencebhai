import 'dotenv/config';
import express from 'express';
import { seedDatabaseIfEmpty } from './seed.ts';
import { authRouter } from './routes/auth.ts';
import { studentsRouter } from './routes/students.ts';
import { batchesRouter } from './routes/batches.ts';
import { sessionsRouter } from './routes/sessions.ts';
import { attendanceRouter } from './routes/attendance.ts';
import { leavesRouter } from './routes/leaves.ts';
import { reportsRouter } from './routes/reports.ts';
import { adminRouter } from './routes/admin.ts';

/**
 * Builds and returns the configured Express application with all API routes
 * and automatic idempotent database seeding.
 */
export function createApiApp() {
  seedDatabaseIfEmpty(false);

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/students', studentsRouter);
  app.use('/api/batches', batchesRouter);
  app.use('/api/sessions', sessionsRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/leaves', leavesRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api', adminRouter);

  return app;
}
