import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { sign, verify } from 'jsonwebtoken';
import { parse } from 'cookie';
import type { Request, Response } from 'express';
import { and, eq, gt, isNull, ne } from 'drizzle-orm';
import { DatabaseService, type Transaction } from '../database/database.service';
import { sessions, users } from '../database/schema';
import { digest, secretToken } from './tokens';
import { webOrigin } from './config';

const jwtOptions = { issuer: 'gather-api', audience: 'gather-web' };
const valid = () => and(isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date()));
const cookies = (req: Request) => parse(req.headers.cookie ?? '');

@Injectable()
export class SessionService {
  private readonly secret = process.env.AUTH_SECRET || secretToken();
  private readonly secure = webOrigin().startsWith('https://');
  constructor(private readonly database: DatabaseService) {
    if (process.env.NODE_ENV === 'production' && (!this.secure || (process.env.AUTH_SECRET?.length ?? 0) < 32)) {
      throw new Error('Set an HTTPS WEB_ORIGIN and a strong AUTH_SECRET for production.');
    }
  }

  async create(tx: Transaction, userId: string) {
    const refresh = secretToken();
    const [session] = await tx.insert(sessions).values({
      userId, expiresAt: new Date(Date.now() + 30 * 86400000), refreshDigest: digest(refresh),
    }).returning();
    return { session, refresh };
  }

  issue(res: Response, { session, refresh }: { session: Pick<typeof sessions.$inferSelect, 'id' | 'userId' | 'expiresAt'>; refresh: string }) {
    const access = sign({ sid: session.id }, this.secret, {
      ...jwtOptions, subject: session.userId, expiresIn: '15m', algorithm: 'HS256',
    });
    const options = { httpOnly: true, sameSite: 'lax' as const, secure: this.secure, path: '/api' };
    res.cookie('gather_access', access, { ...options, maxAge: 900000 });
    res.cookie('gather_refresh', refresh, { ...options, expires: session.expiresAt });
  }

  async current(req: Request, access: 'self' | 'member' | 'admin') {
    let payload;
    try {
      payload = verify(cookies(req).gather_access ?? '', this.secret, { ...jwtOptions, algorithms: ['HS256'] });
    } catch {
      throw new UnauthorizedException();
    }
    if (typeof payload === 'string' || !payload.sid || !payload.sub) throw new UnauthorizedException();
    const [result] = await this.database.db.select({ user: users }).from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.id, payload.sid), eq(users.id, payload.sub), valid()));
    if (!result) throw new UnauthorizedException();
    const { user } = result;
    if (user.status === 'suspended' || (access !== 'self' && user.status !== 'active') ||
      (access === 'admin' && !user.isAdmin)) throw new ForbiddenException();
    return { ...user, sessionId: payload.sid as string };
  }

  async currentByRefresh(req: Request) {
    const [result] = await this.database.db.select({ user: users, sessionId: sessions.id }).from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.refreshDigest, digest(cookies(req).gather_refresh ?? '')), valid()));
    if (!result || result.user.status !== 'active') throw new UnauthorizedException();
    return { ...result.user, sessionId: result.sessionId };
  }

  async rotate(req: Request, res: Response) {
    const refresh = secretToken();
    const [session] = await this.database.db.update(sessions)
      .set({ refreshDigest: digest(refresh) }).from(users)
      .where(and(eq(sessions.refreshDigest, digest(cookies(req).gather_refresh ?? '')),
        eq(sessions.userId, users.id), ne(users.status, 'suspended'), valid())).returning({
          id: sessions.id, userId: sessions.userId, expiresAt: sessions.expiresAt,
        });
    if (!session) throw new UnauthorizedException();
    this.issue(res, { session, refresh });
  }

  async logout(req: Request, res: Response) {
    await this.database.db.update(sessions).set({ revokedAt: new Date() })
      .where(eq(sessions.refreshDigest, digest(cookies(req).gather_refresh ?? '')));
    res.clearCookie('gather_access', { path: '/api' });
    res.clearCookie('gather_refresh', { path: '/api' });
  }
}
