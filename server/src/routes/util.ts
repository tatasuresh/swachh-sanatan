import type { Request, Response, NextFunction, RequestHandler } from 'express';
import crypto from 'node:crypto';
import { config } from '../config.js';

export const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) =>
    fn(req, res).catch(next);

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

export function cookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const sign = (v: string) => crypto.createHmac('sha256', config.sessionSecret).update(v).digest('hex');

export function adminToken(hours = 12) {
  const exp = String(Date.now() + hours * 3600_000);
  return `${exp}.${sign(exp)}`;
}

export function isAdmin(req: Request) {
  const tok = cookies(req).ss_admin;
  if (!tok) return false;
  const [exp, sig] = tok.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const expected = sign(exp);
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

export const requireAdmin: RequestHandler = (req, res, next) => {
  if (!isAdmin(req)) return void res.status(401).json({ error: 'Login required', code: 'AUTH' });
  next();
};

/** Small in-memory rate limiter to protect paid AI endpoints. */
export function rateLimit(perMinute: number): RequestHandler {
  const hits = new Map<string, { n: number; reset: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || 'x';
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.reset < now) hits.set(key, { n: 1, reset: now + 60_000 });
    else if (++h.n > perMinute) return void res.status(429).json({ error: 'Too many requests, please wait a moment.', code: 'RATE' });
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    next();
  };
}

export const str = (v: unknown, max = 5000) => (typeof v === 'string' ? v.slice(0, max) : '');
export const deviceOk = (v: unknown) => typeof v === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(v);
