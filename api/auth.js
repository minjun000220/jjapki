// POST /api/auth  { action: 'signup', username, password, name } | { action: 'login', username, password }
//   → { token, user: { id, username, name } }
// GET  /api/auth  → { auth, ai, user? }  (server capabilities; user when a valid token is sent)
import { randomBytes } from 'node:crypto';
import { pipe, cmd, redisConfigured, redisDiagnostics } from './_lib/redis.js';
import { proxyConfigured } from './_lib/proxy.js';
import { authConfigured, checkPassword, cors, hashPassword, makeToken, readBody, verifyToken } from './_lib/auth.js';

const USERNAME = /^[a-z0-9_]{4,20}$/;
const publicUser = (u) => ({ id: u.id, username: u.username, name: u.name });

export default async function handler(req, res) {
  if (cors(req, res)) return;
  const enabled = authConfigured();

  if (req.method === 'GET') {
    const info = { auth: enabled, ai: !!(proxyConfigured() || process.env.GEMINI_API_KEY || process.env.ANTHROPIC_API_KEY) };
    if (!enabled) {
      // tell the admin what is missing (names only, never values)
      info.missing = [...(process.env.AUTH_SECRET ? [] : ['AUTH_SECRET']), ...(redisConfigured() ? [] : ['REDIS'])];
      info.redisVars = redisDiagnostics().names;
    } else {
      try { await cmd('PING'); } catch (e) { info.auth = false; info.missing = ['REDIS_CONNECT']; info.redisError = String(e.message).slice(0, 120); }
    }
    const t = enabled && verifyToken(req);
    if (t) {
      const raw = await cmd('GET', `user:${t.u}`);
      if (raw) info.user = publicUser(JSON.parse(raw));
    }
    return res.status(200).json(info);
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST 만 받아요' });
  if (!enabled) return res.status(503).json({ error: '서버에 로그인 기능이 아직 설정되지 않았어요.' });

  const body = readBody(req);
  const username = String(body.username || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!USERNAME.test(username)) return res.status(400).json({ error: '아이디는 영어 소문자·숫자·_ 로 4~20자예요.' });
  if (password.length < 6 || password.length > 200) return res.status(400).json({ error: '비밀번호는 6자 이상이에요.' });

  try {
    if (body.action === 'signup') {
      const name = String(body.name || '').trim().slice(0, 20);
      if (!name) return res.status(400).json({ error: '이름을 적어 주세요.' });
      const user = { id: randomBytes(12).toString('hex'), username, name, created: Date.now(), ...(await hashPassword(password)) };
      const ok = await cmd('SET', `user:${username}`, JSON.stringify(user), 'NX');
      if (!ok) return res.status(409).json({ error: '이미 쓰고 있는 아이디예요.' });
      return res.status(200).json({ token: makeToken(user), user: publicUser(user) });
    }

    if (body.action === 'login') {
      const failKey = `fail:${username}`;
      const [raw, fails] = await pipe([['GET', `user:${username}`], ['GET', failKey]]);
      if (Number(fails) >= 10) return res.status(429).json({ error: '비밀번호를 여러 번 틀렸어요. 15분 뒤에 다시 해 주세요.' });
      const user = raw && JSON.parse(raw);
      if (!user || !(await checkPassword(password, user))) {
        await pipe([['INCR', failKey], ['EXPIRE', failKey, 900]]);
        return res.status(401).json({ error: '아이디 또는 비밀번호가 맞지 않아요.' });
      }
      await cmd('DEL', failKey);
      return res.status(200).json({ token: makeToken(user), user: publicUser(user) });
    }
    return res.status(400).json({ error: '알 수 없는 요청이에요.' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: '서버 오류가 났어요. 잠시 후 다시 해 주세요.' });
  }
}
