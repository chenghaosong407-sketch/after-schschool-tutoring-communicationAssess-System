import { Router } from 'express';
import { db, jget } from '../db.js';
import { evalText, aggregateSession, buildFeedback, DIMENSIONS } from '../scoring.js';
import { parentReply, enhanceFeedback } from '../ai.js';

const r = Router();

r.get('/scenarios', (req, res) => {
  const rows = db.prepare('SELECT id, title, category, persona, background, goal, difficulty FROM scenarios WHERE active = 1 ORDER BY id').all();
  // 我的最好成绩
  const best = db.prepare(`
    SELECT scenario_id, MAX(total) best FROM practice_sessions
    WHERE user_id = ? AND status = 'finished' GROUP BY scenario_id
  `).all(req.user.id);
  const bestMap = Object.fromEntries(best.map(b => [b.scenario_id, b.best]));
  res.json(rows.map(s => ({ ...s, best: bestMap[s.id] ?? null })));
});

// 开始陪练
r.post('/sessions', (req, res) => {
  const sc = db.prepare('SELECT * FROM scenarios WHERE id = ? AND active = 1').get(req.body?.scenarioId);
  if (!sc) return res.status(404).json({ error: '场景不存在' });
  const turns = JSON.parse(sc.turns);
  const first = turns[0];
  const transcript = [{ role: 'parent', text: first.parent }];
  const info = db.prepare(
    'INSERT INTO practice_sessions (user_id, scenario_id, turn_index, transcript) VALUES (?,?,0,?)'
  ).run(req.user.id, sc.id, JSON.stringify(transcript));
  res.json({
    sessionId: Number(info.lastInsertRowid),
    scenario: { id: sc.id, title: sc.title, persona: sc.persona, background: sc.background, goal: sc.goal },
    parent: first.parent, hint: first.hint || '', turnCount: turns.length, turnIndex: 0,
  });
});

// 提交一轮回复
r.post('/sessions/:id/reply', async (req, res) => {
  const sess = db.prepare('SELECT * FROM practice_sessions WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!sess) return res.status(404).json({ error: '会话不存在' });
  if (sess.status !== 'ongoing') return res.status(400).json({ error: '本次陪练已结束' });
  const text = String(req.body?.text || '').trim();
  if (!text) return res.status(400).json({ error: '请输入回复内容' });

  const sc = db.prepare('SELECT * FROM scenarios WHERE id = ?').get(sess.scenario_id);
  const turns = JSON.parse(sc.turns);
  const turn = turns[sess.turn_index];
  const ev = evalText(text, turn.keypoints || [], turn.redlines || []);

  const transcript = jget(sess, 'transcript', []);
  transcript.push({ role: 'teacher', text, eval: { score: ev.score, hits: ev.hits.map(h => h.label), redlines: ev.redlineHits.map(h => h.label) } });

  const nextIndex = sess.turn_index + 1;
  const finished = nextIndex >= turns.length;

  if (!finished) {
    const next = turns[nextIndex];
    // 家长反应：得分低走消极分支（若剧本提供）；接入大模型后可动态生成
    let parentText = ev.score < 55 && next.parentBad ? next.parentBad : next.parent;
    const aiText = await parentReply({
      persona: sc.persona, background: sc.background,
      history: transcript.map(t => ({ role: t.role, text: t.text })),
    });
    if (aiText) parentText = aiText;
    transcript.push({ role: 'parent', text: parentText });
    db.prepare('UPDATE practice_sessions SET turn_index = ?, transcript = ? WHERE id = ?')
      .run(nextIndex, JSON.stringify(transcript), sess.id);
    return res.json({
      finished: false, turnIndex: nextIndex, turnCount: turns.length,
      evaluation: { score: ev.score, hits: ev.hits, misses: ev.misses, redlineHits: ev.redlineHits },
      reference: turn.reference || '', parent: parentText, hint: turns[nextIndex].hint || '',
    });
  }

  // 结束：汇总
  const evals = transcript.filter(t => t.role === 'teacher').map((t, i) => {
    const tn = turns[i];
    return evalText(t.text, tn?.keypoints || [], tn?.redlines || []);
  });
  const { total, dims } = aggregateSession(evals);
  const allMisses = evals.flatMap(e => e.misses);
  const allRed = evals.flatMap(e => e.redlineHits);
  let feedback = buildFeedback(total, dims, allMisses, allRed);
  const ai = await enhanceFeedback({
    transcript: transcript.map(t => `${t.role === 'parent' ? '家长' : '老师'}：${t.text}`).join('\n'),
    ruleFeedback: feedback,
  });
  if (ai) feedback = ai;

  db.prepare(`UPDATE practice_sessions SET transcript=?, dim_scores=?, total=?, status='finished',
    finished_at=datetime('now','localtime') WHERE id=?`)
    .run(JSON.stringify(transcript), JSON.stringify(dims), total, sess.id);

  res.json({
    finished: true,
    evaluation: { score: ev.score, hits: ev.hits, misses: ev.misses, redlineHits: ev.redlineHits },
    reference: turn.reference || '',
    result: { total, dims, dimNames: DIMENSIONS, feedback, references: turns.map(t => t.reference || '').filter(Boolean) },
  });
});

// 会话详情（复盘）
r.get('/sessions/:id', (req, res) => {
  const sess = db.prepare('SELECT * FROM practice_sessions WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!sess) return res.status(404).json({ error: '会话不存在' });
  const sc = db.prepare('SELECT id, title, persona, background, goal, turns FROM scenarios WHERE id = ?').get(sess.scenario_id);
  const turns = JSON.parse(sc.turns);
  res.json({
    id: sess.id, status: sess.status, total: sess.total,
    dims: jget(sess, 'dim_scores', {}), dimNames: DIMENSIONS,
    transcript: jget(sess, 'transcript', []),
    scenario: { id: sc.id, title: sc.title, persona: sc.persona, background: sc.background, goal: sc.goal },
    references: sess.status === 'finished' ? turns.map(t => t.reference || '').filter(Boolean) : [],
    created_at: sess.created_at,
  });
});

r.get('/history', (req, res) => {
  const rows = db.prepare(`
    SELECT p.id, p.total, p.status, p.created_at, p.finished_at, s.title
    FROM practice_sessions p JOIN scenarios s ON s.id = p.scenario_id
    WHERE p.user_id = ? ORDER BY p.id DESC LIMIT 50
  `).all(req.user.id);
  res.json(rows);
});

export default r;
