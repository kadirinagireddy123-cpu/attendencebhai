import crypto from 'crypto';
import { Router } from 'express';
import {
  type AuthenticatedRequest,
  createAuthToken,
  hashPassword,
  loadUserContext,
  requireAuth,
  verifyPassword,
} from '../auth.ts';
import { db } from '../db.ts';

export const authRouter = Router();

authRouter.post('/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }

  const row = db
    .prepare('SELECT id, password_hash, is_active FROM users WHERE LOWER(email) = LOWER(?)')
    .get(email.trim()) as { id: number; password_hash: string; is_active: number } | undefined;

  if (!row || !row.is_active || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const user = loadUserContext(row.id);
  if (!user) {
    res.status(401).json({ error: 'User profile unavailable' });
    return;
  }

  const token = createAuthToken(user.id, user.role);
  res.json({ token, user });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

authRouter.post('/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  const { currentPassword, newPassword } = req.body as {
    currentPassword?: string;
    newPassword?: string;
  };
  if (
    typeof currentPassword !== 'string' ||
    typeof newPassword !== 'string' ||
    newPassword.length < 6
  ) {
    res.status(400).json({ error: 'New password must be at least 6 characters' });
    return;
  }

  const row = db
    .prepare('SELECT password_hash FROM users WHERE id = ?')
    .get(req.user!.id) as { password_hash: string } | undefined;

  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect' });
    return;
  }

  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    hashPassword(newPassword),
    req.user!.id
  );
  res.json({ message: 'Password updated successfully' });
});

authRouter.post('/request-reset', (req, res) => {
  const { email } = req.body as { email?: string };
  if (typeof email !== 'string' || !email.trim()) {
    res.status(400).json({ error: 'Valid email is required' });
    return;
  }
  const user = db
    .prepare('SELECT id, name, email FROM users WHERE LOWER(email) = LOWER(?)')
    .get(email.trim()) as { id: number; name: string; email: string } | undefined;

  if (!user) {
    res.json({ message: 'If an account matches that email, a reset code has been generated.' });
    return;
  }

  const resetCode = crypto.randomInt(100000, 999999).toString();
  db.prepare('UPDATE users SET reset_token = ? WHERE id = ?').run(resetCode, user.id);

  // In mock mode, return the demo reset code directly so the local mini-project user can test it
  res.json({
    message: 'Reset code generated (Mock Email Mode).',
    demoResetCode: resetCode,
  });
});

authRouter.post('/confirm-reset', (req, res) => {
  const { email, resetCode, newPassword } = req.body as {
    email?: string;
    resetCode?: string;
    newPassword?: string;
  };
  if (
    typeof email !== 'string' ||
    typeof resetCode !== 'string' ||
    typeof newPassword !== 'string' ||
    newPassword.length < 6
  ) {
    res.status(400).json({ error: 'Email, reset code, and a 6+ char password are required' });
    return;
  }

  const user = db
    .prepare('SELECT id, reset_token FROM users WHERE LOWER(email) = LOWER(?)')
    .get(email.trim()) as { id: number; reset_token: string | null } | undefined;

  if (!user || !user.reset_token || user.reset_token !== resetCode.trim()) {
    res.status(400).json({ error: 'Invalid email or reset code' });
    return;
  }

  db.prepare('UPDATE users SET password_hash = ?, reset_token = NULL WHERE id = ?').run(
    hashPassword(newPassword),
    user.id
  );
  res.json({ message: 'Password has been reset. You can now sign in.' });
});
