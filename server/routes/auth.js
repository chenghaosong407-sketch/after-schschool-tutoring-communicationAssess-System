import { Router } from 'express';
import { db } from '../db.js';
import { verifyPassword, signToken, authRequired, hashPassword } from '../auth.js';

const r = Router();

r.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username || '').trim());
  if (!user || !user.active || !verifyPassword(String(password || ''), user.salt, user.pass_hash)) {
    return res.status(401).json({ error: '用户名或密码错误' });
  }
  res.cookie('token', signToken(user), { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 3600 * 1000 });
  res.json({ id: user.id, name: user.name, role: user.role, stage: user.stage });
});

r.post('/logout', (req, res) => { res.clearCookie('token'); res.json({ ok: true }); });

r.get('/me', authRequired, (req, res) => res.json(req.user));

r.post('/password', authRequired, (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!verifyPassword(String(oldPassword || ''), user.salt, user.pass_hash)) {
    return res.status(400).json({ error: '原密码不正确' });
  }
  if (String(newPassword || '').length < 6) return res.status(400).json({ error: '新密码至少 6 位' });
  const { salt, hash } = hashPassword(String(newPassword));
  db.prepare('UPDATE users SET salt = ?, pass_hash = ? WHERE id = ?').run(salt, hash, req.user.id);
  res.json({ ok: true });
});

export default r;
