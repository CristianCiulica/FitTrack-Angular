import type { NextFunction, Request, Response } from 'express';
import { getAuth } from '../config/firebase-admin';
import { AccountDeletion } from '../models/account-deletion.model';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  displayName: string;
  authTime: number;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function makeRequireAuth(
  dependencies = {
    auth: getAuth,
    deletionExists: (uid: string) => AccountDeletion.exists({ uid }),
  },
) {
  // Share only work still in flight. Every later request rechecks revocation.
  type Claims = Awaited<ReturnType<ReturnType<typeof getAuth>['verifyIdToken']>>;
  const pending = new Map<string, Promise<Claims>>();
  function verify(token: string) {
    const existing = pending.get(token);
    if (existing) return existing;
    const job = dependencies.auth().verifyIdToken(token, true).finally(() => pending.delete(token));
    pending.set(token, job);
    return job;
  }
  return async function requireAuth(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const header = req.headers.authorization ?? '';
      const match = header.match(/^Bearer (.+)$/i);
      if (!match) {
        res.status(401).json({ error: 'Missing Authorization Bearer token' });
        return;
      }

      const decoded = await verify(match[1]);
      const user: AuthenticatedUser = {
        uid: decoded.uid,
        email: decoded.email ?? '',
        displayName: (decoded.name as string | undefined) ?? '',
        authTime: decoded.auth_time ?? 0,
      };
      req.user = user;

      let pendingDeletion;
      try {
        pendingDeletion = await dependencies.deletionExists(user.uid);
      } catch (error) {
        next(error);
        return;
      }
      const retryDeletion =
        req.method === 'DELETE' && req.baseUrl === '/api/me' && req.path === '/';
      if (pendingDeletion && !retryDeletion) {
        res.status(403).json({ error: 'account-deletion-pending' });
        return;
      }

      next();
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code && ['auth/internal-error', 'app/network-error', 'app/network-timeout', 'auth/too-many-requests'].includes(code)) {
        res.status(503).json({ error: 'Authentication temporarily unavailable' });
        return;
      }
      res.status(401).json({ error: 'Invalid or expired token' });
    }
  };
}
export const requireAuth = makeRequireAuth();
