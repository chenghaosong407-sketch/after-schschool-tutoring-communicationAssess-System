import { Router } from 'express';
import { db, jget } from '../db.js';
import { DIMENSIONS } from '../scoring.js';

const r = Router();

// 成长档案聚合（自己或管理员查看指定成员）
export function buildProfile(userId) {
  const user = db.prepare('SELECT id, username, name, role, stage, created_at FROM users WHERE id = ?').get(userId);
  if (!user) return null;

  const totalLessons = db.prepare('SELECT COUNT(*) n FROM lessons').get().n;
  const doneLessons = db.prepare('SELECT COUNT(*) n FROM lesson_progress WHERE user_id = ?').get(userId).n;

  const courses = db.prepare('SELECT id, title FROM courses ORDER BY sort, id').all().map(c => {
    const total = db.prepare('SELECT COUNT(*) n FROM lessons WHERE course_id = ?').get(c.id).n;
    const done = db.prepare(`
      SELECT COUNT(*) n FROM lesson_progress p JOIN lessons l ON l.id = p.lesson_id
      WHERE p.user_id = ? AND l.course_id = ?`).get(userId, c.id).n;
    return { ...c, total, done };
  });

  const sessions = db.prepare(`
    SELECT p.id, p.total, p.dim_scores, p.created_at, s.title FROM practice_sessions p
    JOIN scenarios s ON s.id = p.scenario_id
    WHERE p.user_id = ? AND p.status = 'finished' ORDER BY p.id DESC`).all(userId);
  const dimAgg = {};
  for (const s of sessions) {
    const dims = jget(s, 'dim_scores', {});
    for (const [k, v] of Object.entries(dims)) (dimAgg[k] = dimAgg[k] || []).push(v);
  }
  const dimAvg = Object.fromEntries(
    Object.entries(dimAgg).map(([k, arr]) => [k, Math.round(arr.reduce((a, b) => a + b, 0) / arr.length)])
  );

  const attempts = db.prepare(`
    SELECT a.id, a.exam_id, a.status, a.auto_score, a.final_score, a.submitted_at, e.title, e.pass_score, e.etype
    FROM exam_attempts a JOIN exams e ON e.id = a.exam_id
    WHERE a.user_id = ? AND a.status != 'ongoing' ORDER BY a.id DESC`).all(userId);

  // 薄弱维度 → 学习建议
  const dimNames = { empathy: '共情承接', data: '数据支撑', solution: '方案落地', value: '价值引导', norm: '表达规范' };
  const suggestions = Object.entries(dimAvg).filter(([, v]) => v < 70)
    .map(([k]) => ({
      dim: dimNames[k],
      advice: {
        empathy: '复习《家校沟通方法论》中"热恋期以情动人 / 情绪承接"章节，多练习先共情后方案的表达顺序。',
        data: '复习《续班底层逻辑》数据化运营部分：沟通中引用入门测、作业、课堂等具体学情数据。',
        solution: '复习《全学期服务时间线》：给家长的每次回复都要落到可执行方案（时段、动作、资料）。',
        value: '复习《续班实战》：学会自然渗透下阶段课程大纲、知识连贯性与长期规划。',
        norm: '重读沟通红线清单：不贬低机构与竞品、不否定孩子、不过度承诺、不硬性施压。',
      }[k],
    }));

  return {
    user,
    learning: { totalLessons, doneLessons, courses },
    practice: {
      count: sessions.length,
      avg: sessions.length ? Math.round(sessions.reduce((s, x) => s + x.total, 0) / sessions.length) : 0,
      best: sessions.length ? Math.max(...sessions.map(s => s.total)) : 0,
      dims: dimAvg, dimNames: DIMENSIONS,
      recent: sessions.slice(0, 10).map(s => ({ id: s.id, title: s.title, total: s.total, at: s.created_at })),
    },
    exams: attempts.map(a => ({
      id: a.id, title: a.title, etype: a.etype, status: a.status,
      score: a.final_score ?? a.auto_score, passScore: a.pass_score,
      passed: a.final_score != null ? a.final_score >= a.pass_score : null,
      at: a.submitted_at,
    })),
    suggestions,
  };
}

r.get('/', (req, res) => res.json(buildProfile(req.user.id)));

export default r;
