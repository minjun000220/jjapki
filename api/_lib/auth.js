import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { redisConfigured } from './redis.js';

const scryptAsync = promisify(scrypt);
const TOKEN_DAYS = 180;

export const authConfigured = () => !!process.env.AUTH_SECRET && redisConfigured();

export function cors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.status(204).end(); return true; }
  return false;
}

export function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch { return {}; }
}

export async function hashPassword(password, saltHex = randomBytes(16).toString('hex')) {
  const key = await scryptAsync(password, saltHex, 64);
  return { salt: saltHex, hash: key.toString('hex') };
}

export async function checkPassword(password, user) {
  const { hash } = await hashPassword(password, user.salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(user.hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

const b64 = (s) => Buffer.from(s).toString('base64url');
const sign = (data) => createHmac('sha256', process.env.AUTH_SECRET).update(data).digest('base64url');

export function makeToken(user) {
  const payload = b64(JSON.stringify({ uid: user.id, u: user.username, exp: Date.now() + TOKEN_DAYS * 864e5 }));
  return `${payload}.${sign(payload)}`;
}

/** Returns { uid, u } from the Authorization header, or null. */
export function verifyToken(req) {
  if (!process.env.AUTH_SECRET) return null;
  const m = /^Bearer\s+([\w-]+)\.([\w-]+)$/.exec(req.headers.authorization || '');
  if (!m) return null;
  const want = Buffer.from(sign(m[1]));
  const got = Buffer.from(m[2]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(m[1], 'base64url').toString());
    return p.exp > Date.now() ? p : null;
  } catch { return null; }
}
