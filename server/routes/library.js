import { Router } from 'express';
import { db } from '../db.js';
import { scoreMatch, makeSnippet } from '../search.js';
import { answerQuestion } from '../ai.js';

const r = Router();

r.get('/categories', (req, res) => {
  const cats = db.prepare('SELECT category, COUNT(*) n FROM scripts GROUP BY category ORDER BY MIN(id)').all();
  res.json(cats);
});

// 话术库：按分类 / 关键词
r.get('/scripts', (req, res) => {
  const { cat = '', q = '' } = req.query;
  let rows;
  if (cat) rows = db.prepare('SELECT * FROM scripts WHERE category = ? ORDER BY id').all(cat);
  else rows = db.prepare('SELECT * FROM scripts ORDER BY id').all();
  if (q) {
    rows = rows
      .map(s => ({ s, score: scoreMatch(q, s.title + ' ' + s.question + ' ' + s.tags, s.answer) }))
      .filter(x => x.score > 3)
      .sort((a, b) => b.score - a.score)
      .map(x => x.s);
  }
  res.json(rows.slice(0, 60));
});

r.get('/scripts/:id', (req, res) => {
  const s = db.prepare('SELECT * FROM scripts WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: '话术不存在' });
  res.json(s);
});

// 资料检索（切片级）
r.get('/search', (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json([]);
  const chunks = db.prepare(`
    SELECT c.id, c.title, c.content, c.resource_id, r.title AS resource_title, r.category
    FROM chunks c JOIN resources r ON r.id = c.resource_id
  `).all();
  const ranked = chunks
    .map(c => ({ c, score: scoreMatch(q, c.title + ' ' + c.resource_title, c.content) }))
    .filter(x => x.score > 4)
    .sort((a, b) => b.score - a.score)
    .slice(0, 15)
    .map(({ c, score }) => ({
      id: c.id, title: c.title || c.resource_title, resourceTitle: c.resource_title,
      category: c.category, snippet: makeSnippet(c.content, q), score,
    }));
  res.json(ranked);
});

r.get('/chunks/:id', (req, res) => {
  const c = db.prepare(`
    SELECT c.*, r.title AS resource_title, r.category FROM chunks c
    JOIN resources r ON r.id = c.resource_id WHERE c.id = ?
  `).get(req.params.id);
  if (!c) return res.status(404).json({ error: '内容不存在' });
  res.json(c);
});

// 智能问答：话术库 + 资料库联合检索；接入大模型后自动 RAG 归纳
r.post('/ask', async (req, res) => {
  const q = String(req.body?.q || '').trim();
  if (!q) return res.status(400).json({ error: '请输入问题' });

  const scripts = db.prepare('SELECT * FROM scripts').all()
    .map(s => ({ s, score: scoreMatch(q, s.title + ' ' + s.question + ' ' + s.tags, s.answer) }))
    .filter(x => x.score > 4).sort((a, b) => b.score - a.score).slice(0, 3);

  const chunks = db.prepare(`
    SELECT c.id, c.title, c.content, r.title AS resource_title FROM chunks c
    JOIN resources r ON r.id = c.resource_id
  `).all()
    .map(c => ({ c, score: scoreMatch(q, c.title + ' ' + c.resource_title, c.content) }))
    .filter(x => x.score > 4).sort((a, b) => b.score - a.score).slice(0, 3);

  const contexts = [
    ...scripts.map(x => ({ title: x.s.title, content: x.s.answer })),
    ...chunks.map(x => ({ title: x.c.title || x.c.resource_title, content: x.c.content.slice(0, 800) })),
  ];
  const aiAnswer = contexts.length ? await answerQuestion({ question: q, contexts }) : null;

  res.json({
    aiAnswer,   // 规则版为 null，前端直接展示匹配结果
    scripts: scripts.map(x => x.s),
    chunks: chunks.map(x => ({
      id: x.c.id, title: x.c.title || x.c.resource_title,
      resourceTitle: x.c.resource_title, snippet: makeSnippet(x.c.content, q, 160),
    })),
  });
});

export default r;
