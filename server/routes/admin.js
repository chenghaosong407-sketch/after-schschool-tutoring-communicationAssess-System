import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { db, jget, getSetting, setSetting, UPLOAD_DIR } from '../db.js';
import { hashPassword } from '../auth.js';
import { extractText, saveResource, deleteResource } from '../ingest.js';
import { buildProfile } from './profile.js';
import { aiConfig, testConnection } from '../ai.js';

const r = Router();
const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: 30 * 1024 * 1024 },
});

/* ---------- 系统设置：大模型接入 ---------- */
r.get('/settings', (req, res) => {
  const c = aiConfig();
  const key = c.apiKey || '';
  res.json({
    provider: c.provider,
    model: c.model,
    baseUrl: c.baseUrl,
    hasKey: !!key,
    keyMasked: key ? key.slice(0, 6) + '••••••' + key.slice(-4) : '',
  });
});
r.put('/settings', (req, res) => {
  const { provider, model, baseUrl, apiKey } = req.body || {};
  if (provider !== undefined) setSetting('ai_provider', provider === 'anthropic' ? 'anthropic' : 'rule');
  if (model !== undefined && model) setSetting('ai_model', String(model).trim());
  if (baseUrl !== undefined) setSetting('ai_base_url', String(baseUrl).trim() || 'https://api.anthropic.com');
  // apiKey 仅在传入非空时更新；传入特殊值 '__CLEAR__' 时清空
  if (apiKey === '__CLEAR__') setSetting('ai_api_key', '');
  else if (apiKey) setSetting('ai_api_key', String(apiKey).trim());
  res.json({ ok: true });
});
r.post('/settings/test', async (req, res) => {
  res.json(await testConnection());
});

/* ---------- 总览看板 ---------- */
r.get('/overview', (req, res) => {
  const teachers = db.prepare("SELECT COUNT(*) n FROM users WHERE role='teacher' AND active=1").get().n;
  const resources = db.prepare('SELECT COUNT(*) n FROM resources').get().n;
  const chunks = db.prepare('SELECT COUNT(*) n FROM chunks').get().n;
  const sessions = db.prepare("SELECT COUNT(*) n FROM practice_sessions WHERE status='finished'").get().n;
  const pendingReview = db.prepare("SELECT COUNT(*) n FROM exam_attempts WHERE status='submitted'").get().n;
  const questions = db.prepare('SELECT COUNT(*) n FROM questions').get().n;

  const totalLessons = db.prepare('SELECT COUNT(*) n FROM lessons').get().n;
  const users = db.prepare("SELECT id, name, username, stage FROM users WHERE role='teacher' AND active=1 ORDER BY id").all()
    .map(u => {
      const done = db.prepare('SELECT COUNT(*) n FROM lesson_progress WHERE user_id=?').get(u.id).n;
      const pr = db.prepare("SELECT COUNT(*) n, AVG(total) avg FROM practice_sessions WHERE user_id=? AND status='finished'").get(u.id);
      const ex = db.prepare(`SELECT COUNT(*) n FROM exam_attempts WHERE user_id=? AND status!='ongoing'`).get(u.id).n;
      const lastExam = db.prepare(`
        SELECT e.title, a.final_score, a.auto_score, a.status FROM exam_attempts a JOIN exams e ON e.id=a.exam_id
        WHERE a.user_id=? AND a.status!='ongoing' ORDER BY a.id DESC LIMIT 1`).get(u.id);
      return {
        ...u, lessonsDone: done, totalLessons,
        practiceCount: pr.n, practiceAvg: pr.avg ? Math.round(pr.avg) : null,
        examCount: ex,
        lastExam: lastExam ? { title: lastExam.title, score: lastExam.final_score ?? lastExam.auto_score, status: lastExam.status } : null,
      };
    });
  res.json({ stats: { teachers, resources, chunks, sessions, pendingReview, questions }, users });
});

r.get('/users/:id/profile', (req, res) => {
  const p = buildProfile(Number(req.params.id));
  if (!p) return res.status(404).json({ error: '成员不存在' });
  res.json(p);
});

/* ---------- 成员管理 ---------- */
r.get('/users', (req, res) => {
  res.json(db.prepare('SELECT id, username, name, role, stage, active, created_at FROM users ORDER BY id').all());
});
r.post('/users', (req, res) => {
  const { username, password, name, role = 'teacher', stage = '第一阶段' } = req.body || {};
  if (!username || !password || !name) return res.status(400).json({ error: '用户名、密码、姓名必填' });
  if (db.prepare('SELECT 1 FROM users WHERE username=?').get(username)) return res.status(400).json({ error: '用户名已存在' });
  const { salt, hash } = hashPassword(String(password));
  const info = db.prepare('INSERT INTO users (username, pass_hash, salt, name, role, stage) VALUES (?,?,?,?,?,?)')
    .run(String(username).trim(), hash, salt, String(name).trim(), role === 'admin' ? 'admin' : 'teacher', stage);
  res.json({ id: Number(info.lastInsertRowid) });
});
r.put('/users/:id', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
  if (!u) return res.status(404).json({ error: '成员不存在' });
  const { name, stage, active, password, role } = req.body || {};
  if (name !== undefined) db.prepare('UPDATE users SET name=? WHERE id=?').run(String(name), u.id);
  if (stage !== undefined) db.prepare('UPDATE users SET stage=? WHERE id=?').run(String(stage), u.id);
  if (role !== undefined && u.id !== req.user.id) db.prepare('UPDATE users SET role=? WHERE id=?').run(role === 'admin' ? 'admin' : 'teacher', u.id);
  if (active !== undefined && u.id !== req.user.id) db.prepare('UPDATE users SET active=? WHERE id=?').run(active ? 1 : 0, u.id);
  if (password) {
    const { salt, hash } = hashPassword(String(password));
    db.prepare('UPDATE users SET salt=?, pass_hash=? WHERE id=?').run(salt, hash, u.id);
  }
  res.json({ ok: true });
});

/* ---------- 资料投喂 ---------- */
r.get('/resources', (req, res) => {
  const rows = db.prepare(`
    SELECT r.id, r.title, r.category, r.filename, r.created_at, LENGTH(r.content) size,
      (SELECT COUNT(*) FROM chunks c WHERE c.resource_id = r.id) chunkCount
    FROM resources r ORDER BY r.id DESC`).all();
  res.json(rows);
});
r.post('/resources/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: '请选择文件' });
    // 文件名编码兜底：仅当原始名看似被 latin1 误解码（不含中文且转换后出现中文）时才转换，避免双重解码乱码
    let original = req.file.originalname;
    const decoded = Buffer.from(original, 'latin1').toString('utf8');
    if (!/[一-鿿]/.test(original) && /[一-鿿]/.test(decoded) && !decoded.includes('�')) original = decoded;
    const ext = path.extname(original).toLowerCase();
    if (!['.docx', '.xlsx', '.xls', '.md', '.txt', '.csv'].includes(ext)) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: `暂不支持 ${ext || '该'} 格式，支持：docx / xlsx / md / txt / csv` });
    }
    const content = await extractText(req.file.path, original);
    fs.unlinkSync(req.file.path);
    if (!content || content.trim().length < 20) return res.status(400).json({ error: '文件内容为空或过短，未能提取有效文本' });
    const title = (req.body.title || '').trim() || original.replace(/\.[^.]+$/, '');
    const { resourceId, chunkCount } = saveResource({
      title, category: (req.body.category || '未分类').trim(), filename: original,
      content, createdBy: req.user.id,
    });
    res.json({ id: resourceId, chunkCount, chars: content.length });
  } catch (e) {
    if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(500).json({ error: '解析失败：' + e.message });
  }
});
r.post('/resources/text', (req, res) => {
  const { title, category = '未分类', content } = req.body || {};
  if (!title || !content || content.trim().length < 20) return res.status(400).json({ error: '标题必填，内容不少于 20 字' });
  const { resourceId, chunkCount } = saveResource({ title: title.trim(), category: category.trim(), content: content.trim(), createdBy: req.user.id });
  res.json({ id: resourceId, chunkCount });
});
r.get('/resources/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM resources WHERE id=?').get(req.params.id);
  if (!row) return res.status(404).json({ error: '资料不存在' });
  res.json(row);
});
r.delete('/resources/:id', (req, res) => { deleteResource(Number(req.params.id)); res.json({ ok: true }); });

/* ---------- 题库管理 ---------- */
r.get('/questions', (req, res) => {
  const { cat = '', qtype = '' } = req.query;
  let rows = db.prepare('SELECT * FROM questions ORDER BY id').all();
  if (cat) rows = rows.filter(q => q.category === cat);
  if (qtype) rows = rows.filter(q => q.qtype === qtype);
  res.json(rows.map(q => ({ ...q, options: JSON.parse(q.options || '[]') })));
});
r.post('/questions', (req, res) => {
  const { qtype, category = '', stem, options = [], answer = '', analysis = '', rubric = '', points = 5, difficulty = 1 } = req.body || {};
  if (!qtype || !stem) return res.status(400).json({ error: '题型与题干必填' });
  if (['single', 'multi'].includes(qtype) && (!options.length || !answer)) return res.status(400).json({ error: '选择题需要选项与答案' });
  const info = db.prepare(`INSERT INTO questions (qtype, category, stem, options, answer, analysis, rubric, points, difficulty)
    VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(qtype, category, stem, JSON.stringify(options), answer, analysis,
         typeof rubric === 'string' ? rubric : JSON.stringify(rubric), points, difficulty);
  res.json({ id: Number(info.lastInsertRowid) });
});
r.put('/questions/:id', (req, res) => {
  const q = db.prepare('SELECT * FROM questions WHERE id=?').get(req.params.id);
  if (!q) return res.status(404).json({ error: '题目不存在' });
  const b = req.body || {};
  db.prepare(`UPDATE questions SET qtype=?, category=?, stem=?, options=?, answer=?, analysis=?, rubric=?, points=?, difficulty=? WHERE id=?`)
    .run(b.qtype ?? q.qtype, b.category ?? q.category, b.stem ?? q.stem,
         JSON.stringify(b.options ?? JSON.parse(q.options || '[]')), b.answer ?? q.answer,
         b.analysis ?? q.analysis,
         b.rubric !== undefined ? (typeof b.rubric === 'string' ? b.rubric : JSON.stringify(b.rubric)) : q.rubric,
         b.points ?? q.points, b.difficulty ?? q.difficulty, q.id);
  res.json({ ok: true });
});
r.delete('/questions/:id', (req, res) => {
  db.prepare('DELETE FROM questions WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

/* ---------- 考卷管理 ---------- */
r.get('/exams', (req, res) => {
  res.json(db.prepare('SELECT * FROM exams ORDER BY id').all().map(e => ({
    ...e, question_ids: JSON.parse(e.question_ids),
    attemptCount: db.prepare("SELECT COUNT(*) n FROM exam_attempts WHERE exam_id=? AND status!='ongoing'").get(e.id).n,
  })));
});
r.post('/exams', (req, res) => {
  const { title, etype = 'custom', description = '', questionIds = [], passScore = 80, minutes = 30, active = 1 } = req.body || {};
  if (!title || !questionIds.length) return res.status(400).json({ error: '标题与题目必填' });
  const info = db.prepare(`INSERT INTO exams (title, etype, description, question_ids, pass_score, minutes, active, created_by)
    VALUES (?,?,?,?,?,?,?,?)`)
    .run(title, etype, description, JSON.stringify(questionIds), passScore, minutes, active ? 1 : 0, req.user.id);
  res.json({ id: Number(info.lastInsertRowid) });
});
r.put('/exams/:id', (req, res) => {
  const e = db.prepare('SELECT * FROM exams WHERE id=?').get(req.params.id);
  if (!e) return res.status(404).json({ error: '考卷不存在' });
  const b = req.body || {};
  db.prepare(`UPDATE exams SET title=?, etype=?, description=?, question_ids=?, pass_score=?, minutes=?, active=? WHERE id=?`)
    .run(b.title ?? e.title, b.etype ?? e.etype, b.description ?? e.description,
         JSON.stringify(b.questionIds ?? JSON.parse(e.question_ids)),
         b.passScore ?? e.pass_score, b.minutes ?? e.minutes,
         b.active !== undefined ? (b.active ? 1 : 0) : e.active, e.id);
  res.json({ ok: true });
});

/* ---------- 主观题人工复核 ---------- */
r.get('/review', (req, res) => {
  const rows = db.prepare(`
    SELECT a.id, a.auto_score, a.submitted_at, a.status, u.name AS user_name, e.title AS exam_title, e.pass_score
    FROM exam_attempts a JOIN users u ON u.id=a.user_id JOIN exams e ON e.id=a.exam_id
    WHERE a.status IN ('submitted','reviewed') ORDER BY (a.status='submitted') DESC, a.id DESC LIMIT 100`).all();
  res.json(rows);
});
r.get('/review/:attemptId', (req, res) => {
  const at = db.prepare('SELECT * FROM exam_attempts WHERE id=?').get(req.params.attemptId);
  if (!at) return res.status(404).json({ error: '记录不存在' });
  const exam = db.prepare('SELECT * FROM exams WHERE id=?').get(at.exam_id);
  const user = db.prepare('SELECT name, username, stage FROM users WHERE id=?').get(at.user_id);
  const qids = JSON.parse(exam.question_ids);
  const qMap = {};
  for (const q of db.prepare(`SELECT * FROM questions WHERE id IN (${qids.map(() => '?').join(',')})`).all(...qids)) qMap[q.id] = q;
  const detail = jget(at, 'detail', []).map(d => {
    const q = qMap[d.questionId] || {};
    return { ...d, stem: q.stem, qtype: q.qtype, points: q.points, answerKey: q.answer, analysis: q.analysis, rubric: q.rubric ? JSON.parse(q.rubric) : null };
  });
  res.json({
    id: at.id, user, exam: { title: exam.title, passScore: exam.pass_score },
    autoScore: at.auto_score, finalScore: at.final_score, status: at.status,
    reviewComment: at.review_comment, detail,
  });
});
r.post('/review/:attemptId', (req, res) => {
  const at = db.prepare('SELECT * FROM exam_attempts WHERE id=?').get(req.params.attemptId);
  if (!at) return res.status(404).json({ error: '记录不存在' });
  const { adjustments = {}, comment = '' } = req.body || {};
  const exam = db.prepare('SELECT * FROM exams WHERE id=?').get(at.exam_id);
  const qids = JSON.parse(exam.question_ids);
  const qMap = {};
  for (const q of db.prepare(`SELECT * FROM questions WHERE id IN (${qids.map(() => '?').join(',')})`).all(...qids)) qMap[q.id] = q;
  const detail = jget(at, 'detail', []).map(d => {
    if (adjustments[d.questionId] !== undefined) {
      const max = qMap[d.questionId]?.points ?? 0;
      const v = Math.max(0, Math.min(max, Number(adjustments[d.questionId])));
      return { ...d, got: v, reviewed: true };
    }
    return d;
  });
  const totalPoints = qids.reduce((s, id) => s + (qMap[id]?.points || 0), 0);
  const got = detail.reduce((s, d) => s + (d.got || 0), 0);
  const final = totalPoints > 0 ? Math.round((got / totalPoints) * 1000) / 10 : 0;
  db.prepare(`UPDATE exam_attempts SET detail=?, final_score=?, status='reviewed', review_comment=?, reviewed_by=? WHERE id=?`)
    .run(JSON.stringify(detail), final, String(comment), req.user.id, at.id);
  res.json({ ok: true, finalScore: final });
});

export default r;
