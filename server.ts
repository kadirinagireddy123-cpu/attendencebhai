import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { seedDatabaseIfEmpty } from './server/seed.ts';
import { authRouter } from './server/routes/auth.ts';
import { studentsRouter } from './server/routes/students.ts';
import { batchesRouter } from './server/routes/batches.ts';
import { sessionsRouter } from './server/routes/sessions.ts';
import { attendanceRouter } from './server/routes/attendance.ts';
import { leavesRouter } from './server/routes/leaves.ts';
import { reportsRouter } from './server/routes/reports.ts';
import { adminRouter } from './server/routes/admin.ts';

async function startServer() {
  seedDatabaseIfEmpty(false);

  const app = express();
  const PORT = 3000;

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

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart Attendance Monitoring System running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
