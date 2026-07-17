import { Router } from 'express';
import { db, jget } from '../db.js';
import { gradeObjective, gradeSubjective } from '../scoring.js';

const r = Router();

// 可参加的考核 + 我的记录
r.get('/', (req, res) => {
  const exams = db.prepare('SELECT id, title, etype, description, pass_score, minutes, question_ids FROM exams WHERE active = 1 ORDER BY id').all();
  const attempts = db.prepare('SELECT * FROM exam_attempts WHERE user_id = ? ORDER BY id DESC').all(req.user.id);
  res.json({
    exams: exams.map(e => ({
      id: e.id, title: e.title, etype: e.etype, description: e.description,
      passScore: e.pass_score, minutes: e.minutes,
      questionCount: JSON.parse(e.question_ids).length,
      myAttempts: attempts.filter(a => a.exam_id === e.id).map(a => ({
        id: a.id, status: a.status, autoScore: a.auto_score, finalScore: a.final_score,
        startedAt: a.started_at, submittedAt: a.submitted_at,
      })),
    })),
  });
});

// 开始考试
r.post('/:id/start', (req, res) => {
  const exam = db.prepare('SELECT * FROM exams WHERE id = ? AND active = 1').get(req.params.id);
  if (!exam) return res.status(404).json({ error: '考核不存在' });
  const ongoing = db.prepare(
    "SELECT id FROM exam_attempts WHERE exam_id = ? AND user_id = ? AND status = 'ongoing'"
  ).get(exam.id, req.user.id);
  const attemptId = ongoing
    ? ongoing.id
    : Number(db.prepare('INSERT INTO exam_attempts (exam_id, user_id) VALUES (?,?)').run(exam.id, req.user.id).lastInsertRowid);
  res.json({ attemptId });
});

// 取卷（脱敏：不下发答案与评分标准）
r.get('/attempts/:id', (req, res) => {
  const at = db.prepare('SELECT * FROM exam_attempts WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!at) return res.status(404).json({ error: '记录不存在' });
  const exam = db.prepare('SELECT * FROM exams WHERE id = ?').get(at.exam_id);
  const qids = JSON.parse(exam.question_ids);
  const qMap = {};
  for (const q of db.prepare(`SELECT * FROM questions WHERE id IN (${qids.map(() => '?').join(',')})`).all(...qids)) qMap[q.id] = q;
  const questions = qids.map(id => qMap[id]).filter(Boolean);

  if (at.status === 'ongoing') {
    // 剩余时间由服务器计算，避免客户端与服务器时区不一致导致计时错乱
    const elapsed = Math.max(0, (Date.now() - new Date(at.started_at.replace(' ', 'T')).getTime()) / 1000);
    const remainingSeconds = Math.max(0, Math.round(exam.minutes * 60 - elapsed));
    return res.json({
      attemptId: at.id, status: at.status, startedAt: at.started_at, remainingSeconds,
      exam: { id: exam.id, title: exam.title, minutes: exam.minutes, passScore: exam.pass_score, description: exam.description },
      questions: questions.map(q => ({
        id: q.id, qtype: q.qtype, category: q.category, stem: q.stem,
        options: JSON.parse(q.options || '[]'), points: q.points,
      })),
      totalPoints: questions.reduce((s, q) => s + q.points, 0),
    });
  }

  // 已提交：返回结果（若待复核，主观题显示"待培训师复核"）
  const detail = jget(at, 'detail', []);
  res.json({
    attemptId: at.id, status: at.status,
    exam: { id: exam.id, title: exam.title, passScore: exam.pass_score },
    autoScore: at.auto_score, finalScore: at.final_score,
    reviewComment: at.review_comment,
    submittedAt: at.submitted_at,
    totalPoints: questions.reduce((s, q) => s + q.points, 0),
    detail: detail.map(d => {
      const q = qMap[d.questionId] || {};
      return {
        ...d, stem: q.stem, qtype: q.qtype, options: JSON.parse(q.options || '[]'),
        points: q.points, analysis: q.analysis || '',
        correctAnswer: ['single', 'multi', 'judge'].includes(q.qtype) ? q.answer : undefined,
      };
    }),
  });
});

// 交卷 → 自动判分；含主观题则标记待复核
r.post('/attempts/:id/submit', (req, res) => {
  const at = db.prepare('SELECT * FROM exam_attempts WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!at) return res.status(404).json({ error: '记录不存在' });
  if (at.status !== 'ongoing') return res.status(400).json({ error: '已交卷，不能重复提交' });
  // 服务器端时限兜底：超时 5 分钟以上拒绝提交（留出交卷网络延迟的宽限）
  {
    const examRow = db.prepare('SELECT minutes FROM exams WHERE id = ?').get(at.exam_id);
    const elapsed = (Date.now() - new Date(at.started_at.replace(' ', 'T')).getTime()) / 1000;
    if (elapsed > examRow.minutes * 60 + 300) {
      return res.status(400).json({ error: '已超过考试时限，本次作答无效，请联系培训师重新安排' });
    }
  }
  const answers = req.body?.answers || {};
  const exam = db.prepare('SELECT * FROM exams WHERE id = ?').get(at.exam_id);
  const qids = JSON.parse(exam.question_ids);
  const qs = db.prepare(`SELECT * FROM questions WHERE id IN (${qids.map(() => '?').join(',')})`).all(...qids);

  let got = 0, hasSubjective = false;
  const detail = [];
  for (const q of qs) {
    const ans = answers[q.id] ?? '';
    if (['single', 'multi', 'judge'].includes(q.qtype)) {
      const g = gradeObjective(q, ans);
      got += g.got;
      detail.push({ questionId: q.id, answer: ans, got: g.got, correct: g.correct });
    } else {
      hasSubjective = true;
      const g = gradeSubjective(q, ans);
      got += g.got;
      detail.push({
        questionId: q.id, answer: ans, got: g.got, autoGot: g.got,
        hits: g.hits.map(h => h.label), misses: g.misses.map(m => ({ label: m.label, tip: m.tip })),
        redlines: g.redlineHits.map(h => h.label), needsReview: true,
      });
    }
  }
  const totalPoints = qs.reduce((s, q) => s + q.points, 0);
  const score100 = totalPoints > 0 ? Math.round((got / totalPoints) * 1000) / 10 : 0;
  const status = hasSubjective ? 'submitted' : 'reviewed'; // 纯客观题直接出最终成绩
  db.prepare(`UPDATE exam_attempts SET answers=?, detail=?, auto_score=?, final_score=?,
    status=?, submitted_at=datetime('now','localtime') WHERE id=?`)
    .run(JSON.stringify(answers), JSON.stringify(detail), score100,
         hasSubjective ? null : score100, status, at.id);
  res.json({ ok: true, autoScore: score100, needsReview: hasSubjective });
});

export default r;
