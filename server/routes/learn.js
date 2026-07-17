import { Router } from 'express';
import { db } from '../db.js';

const r = Router();

// 课程列表 + 我的进度
r.get('/courses', (req, res) => {
  const courses = db.prepare('SELECT * FROM courses ORDER BY sort, id').all();
  const lessons = db.prepare('SELECT id, course_id, title, sort, minutes FROM lessons ORDER BY sort, id').all();
  const doneRows = db.prepare('SELECT lesson_id FROM lesson_progress WHERE user_id = ?').all(req.user.id);
  const done = new Set(doneRows.map(d => d.lesson_id));
  res.json(courses.map(c => {
    const ls = lessons.filter(l => l.course_id === c.id);
    return {
      ...c,
      lessons: ls.map(l => ({ ...l, done: done.has(l.id) })),
      total: ls.length,
      doneCount: ls.filter(l => done.has(l.id)).length,
    };
  }));
});

r.get('/lessons/:id', (req, res) => {
  const lesson = db.prepare('SELECT * FROM lessons WHERE id = ?').get(req.params.id);
  if (!lesson) return res.status(404).json({ error: '课程不存在' });
  const course = db.prepare('SELECT id, title FROM courses WHERE id = ?').get(lesson.course_id);
  const siblings = db.prepare('SELECT id, title, sort FROM lessons WHERE course_id = ? ORDER BY sort, id').all(lesson.course_id);
  const done = !!db.prepare('SELECT 1 FROM lesson_progress WHERE user_id = ? AND lesson_id = ?').get(req.user.id, lesson.id);
  res.json({ ...lesson, course, siblings, done });
});

r.post('/lessons/:id/complete', (req, res) => {
  const lesson = db.prepare('SELECT id FROM lessons WHERE id = ?').get(req.params.id);
  if (!lesson) return res.status(404).json({ error: '课程不存在' });
  db.prepare('INSERT OR IGNORE INTO lesson_progress (user_id, lesson_id) VALUES (?,?)').run(req.user.id, lesson.id);
  res.json({ ok: true });
});

export default r;
