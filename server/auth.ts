import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

const TOKEN_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

export type UserRole = 'admin' | 'teacher' | 'student' | 'parent';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  avatar_url: string;
  teacher_id?: number;
  student_id?: number;
  parent_id?: number;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

/**
 * Hashes a plain password using scrypt with a per-user random 16-byte salt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Verifies a password against a stored `salt:hash` string in constant time.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const expectedBuffer = Buffer.from(keyHex, 'hex');
  const derivedBuffer = crypto.scryptSync(password, salt, 64);
  if (expectedBuffer.length !== derivedBuffer.length) return false;
  return crypto.timingSafeEqual(expectedBuffer, derivedBuffer);
}

/**
 * Creates a signed HMAC-SHA256 Bearer token valid for 12 hours.
 */
export function createAuthToken(userId: number, role: UserRole): string {
  const payload = {
    uid: userId,
    role,
    exp: Date.now() + 12 * 60 * 60 * 1000,
    jti: crypto.randomBytes(8).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

/**
 * Verifies and decodes an HMAC-SHA256 Bearer token.
 */
export function verifyAuthToken(token: string): { uid: number; role: UserRole } | null {
  try {
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) return null;
    const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      uid: number;
      role: UserRole;
      exp: number;
    };
    if (!payload.uid || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return { uid: payload.uid, role: payload.role };
  } catch {
    return null;
  }
}

/**
 * Loads full user context (including linked teacher/student/parent IDs).
 */
export function loadUserContext(userId: number): AuthUser | null {
  const userRow = db
    .prepare('SELECT id, name, email, role, avatar_url, is_active FROM users WHERE id = ?')
    .get(userId) as
    | { id: number; name: string; email: string; role: UserRole; avatar_url: string; is_active: number }
    | undefined;

  if (!userRow || !userRow.is_active) return null;

  const ctx: AuthUser = {
    id: userRow.id,
    name: userRow.name,
    email: userRow.email,
    role: userRow.role,
    avatar_url: userRow.avatar_url || '',
  };

  if (userRow.role === 'teacher') {
    const t = db.prepare('SELECT id FROM teachers WHERE user_id = ?').get(userRow.id) as
      | { id: number }
      | undefined;
    if (t) ctx.teacher_id = t.id;
  } else if (userRow.role === 'student') {
    const s = db.prepare('SELECT id FROM students WHERE user_id = ?').get(userRow.id) as
      | { id: number }
      | undefined;
    if (s) ctx.student_id = s.id;
  } else if (userRow.role === 'parent') {
    const p = db.prepare('SELECT id FROM parents WHERE user_id = ?').get(userRow.id) as
      | { id: number }
      | undefined;
    if (p) ctx.parent_id = p.id;
  }

  return ctx;
}

/**
 * Express middleware enforcing Bearer token authentication.
 */
export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const decoded = verifyAuthToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Invalid or expired session token' });
    return;
  }
  const user = loadUserContext(decoded.uid);
  if (!user) {
    res.status(401).json({ error: 'Account not found or inactive' });
    return;
  }
  req.user = user;
  next();
}

/**
 * Express middleware enforcing role-based access control.
 */
export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action' });
      return;
    }
    next();
  };
}
