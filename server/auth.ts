import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

export type UserRole = 'CUSTOMER' | 'STAFF' | 'SUPERVISOR' | 'OWNER';

export type StaffPermission =
  | 'manage_orders'
  | 'manage_menu'
  | 'manage_inventory'
  | 'manage_hygiene'
  | 'manage_safety'
  | 'manage_waste'
  | 'manage_feedback'
  | 'view_reports'
  | 'verify_records';

export const STANDARD_STAFF_PERMISSIONS: StaffPermission[] = [
  'manage_orders',
  'manage_menu',
  'manage_inventory',
  'manage_hygiene',
  'manage_safety',
  'manage_waste',
  'manage_feedback',
  'view_reports',
];

export const ALL_STAFF_PERMISSIONS: StaffPermission[] = [
  ...STANDARD_STAFF_PERMISSIONS,
  'verify_records',
];

export interface AuthTokenPayload {
  userId: number;
  email: string;
  name: string;
  role: UserRole;
  staff_code?: string;
  permissions: StaffPermission[];
  exp: number;
}

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function signToken(payload: Omit<AuthTokenPayload, 'exp'>): string {
  const fullPayload: AuthTokenPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  const data = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyToken(token: string): AuthTokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [data, sig] = parts;
    if (!data || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(data)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as AuthTokenPayload;
    if (!parsed || typeof parsed.userId !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthTokenPayload;
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (token) {
    const payload = verifyToken(token);
    if (payload) {
      req.authUser = payload;
    }
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid token' });
    return;
  }
  req.authUser = payload;
  next();
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'Insufficient role permissions' });
      return;
    }
    next();
  };
}

export function isSupervisorOrOwner(user: AuthTokenPayload | undefined): boolean {
  if (!user) return false;
  return user.role === 'SUPERVISOR' || user.role === 'OWNER';
}

export function requirePermission(permission: StaffPermission) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (req.authUser.role === 'OWNER') {
      next();
      return;
    }
    if (permission === 'verify_records') {
      if (req.authUser.role === 'SUPERVISOR') {
        next();
        return;
      }
      res.status(403).json({ error: 'Supervisor ID and password authentication required.' });
      return;
    }
    if (
      (req.authUser.role === 'SUPERVISOR' || req.authUser.role === 'STAFF') &&
      req.authUser.permissions.includes(permission)
    ) {
      next();
      return;
    }
    res.status(403).json({ error: `Permission "${permission}" is required` });
  };
}

export function requireSupervisor(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (isSupervisorOrOwner(req.authUser)) {
    next();
    return;
  }
  res.status(403).json({
    error: 'Supervisor Portal access denied: valid Supervisor ID and password required. Other staff cannot access Supervisor controls.',
  });
}
