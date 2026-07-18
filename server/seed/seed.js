// 初始化种子数据：账号、课程、话术、场景、题库、考卷、语料资料
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from '../db.js';
import { hashPassword } from '../auth.js';
import { saveResource } from '../ingest.js';
import { courses } from './courses.js';
import { scripts } from './scripts.js';
import { scenarios } from './scenarios.js';
import { questions } from './questions.js';
import { coursesV2, scriptsV2, scenariosV2, questionsV2, examsV2 } from './content-v2.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 语料同步：corpus 目录中尚未入库的文件自动入库（每次启动执行，新增语料无需重置数据）
export function syncCorpus() {
  const corpusDir = path.join(__dirname, 'corpus');
  if (!fs.existsSync(corpusDir)) return 0;
  const catMap = {
    '00': '培训手册', '01': '培训手册', '02': '深度解析', '03': '深度解析',
    '04': '续班攻略', '05': '政策与家庭教育', '06': '综合手册', '07': '交流问答', '08': '实战实录',
    '09': '专业知识库', '10': '专业知识库', '11': '专业知识库', '12': '专业知识库', '13': '专业知识库',
  };
  let added = 0;
  for (const f of fs.readdirSync(corpusDir).sort()) {
    if (!f.endsWith('.md')) continue;
    if (db.prepare('SELECT 1 FROM resources WHERE filename = ?').get(f)) continue;
    const content = fs.readFileSync(path.join(corpusDir, f), 'utf-8');
    const title = f.replace(/^\d+-/, '').replace(/\.md$/, '');
    saveResource({ title, category: catMap[f.slice(0, 2)] || '内部资料', filename: f, content, createdBy: 1 });
    added++;
  }
  if (added) console.log(`[corpus] 新增语料 ${added} 份已入库`);
  return added;
}

// 内容包同步：课程/话术/场景/题库/考卷 幂等导入（按标题或题干判重，每次启动执行）
export function syncContentV2() {
  let added = { lessons: 0, scripts: 0, scenarios: 0, questions: 0, exams: 0 };

  for (const c of coursesV2) {
    let course = db.prepare('SELECT id FROM courses WHERE title = ?').get(c.title);
    if (!course) {
      const maxSort = db.prepare('SELECT COALESCE(MAX(sort),0) m FROM courses').get().m;
      const info = db.prepare('INSERT INTO courses (title, subtitle, stage, sort) VALUES (?,?,?,?)')
        .run(c.title, c.subtitle, c.stage, maxSort + 1);
      course = { id: Number(info.lastInsertRowid) };
    }
    c.lessons.forEach((l, li) => {
      if (db.prepare('SELECT 1 FROM lessons WHERE course_id = ? AND title = ?').get(course.id, l.title)) return;
      db.prepare('INSERT INTO lessons (course_id, title, content, sort, minutes) VALUES (?,?,?,?,?)')
        .run(course.id, l.title, l.content, li, l.minutes || 10);
      added.lessons++;
    });
  }

  for (const s of scriptsV2) {
    if (db.prepare('SELECT 1 FROM scripts WHERE title = ?').get(s.title)) continue;
    db.prepare('INSERT INTO scripts (category, title, question, answer, tags, source) VALUES (?,?,?,?,?,?)')
      .run(s.category, s.title, s.question || '', s.answer, s.tags || '', s.source || '');
    added.scripts++;
  }

  for (const sc of scenariosV2) {
    if (db.prepare('SELECT 1 FROM scenarios WHERE title = ?').get(sc.title)) continue;
    db.prepare('INSERT INTO scenarios (title, category, persona, background, goal, difficulty, turns) VALUES (?,?,?,?,?,?,?)')
      .run(sc.title, sc.category, sc.persona, sc.background, sc.goal, sc.difficulty, JSON.stringify(sc.turns));
    added.scenarios++;
  }

  for (const q of questionsV2) {
    if (db.prepare('SELECT 1 FROM questions WHERE stem = ?').get(q.stem)) continue;
    db.prepare(`INSERT INTO questions (qtype, category, stem, options, answer, analysis, rubric, points, difficulty)
      VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(q.qtype, q.category, q.stem, JSON.stringify(q.options || []), q.answer || '',
           q.analysis || '', q.rubric ? JSON.stringify(q.rubric) : '', q.points, q.difficulty || 1);
    added.questions++;
  }

  for (const e of examsV2) {
    if (db.prepare('SELECT 1 FROM exams WHERE title = ?').get(e.title)) continue;
    const qids = e.questionStems
      .map(stem => db.prepare('SELECT id FROM questions WHERE stem = ?').get(stem)?.id)
      .filter(Boolean);
    if (!qids.length) continue;
    db.prepare('INSERT INTO exams (title, etype, description, question_ids, pass_score, minutes, created_by) VALUES (?,?,?,?,?,?,1)')
      .run(e.title, e.etype, e.description, JSON.stringify(qids), e.passScore, e.minutes);
    added.exams++;
  }

  const total = Object.values(added).reduce((a, b) => a + b, 0);
  if (total) console.log(`[content] 内容包同步: 课时+${added.lessons} 话术+${added.scripts} 场景+${added.scenarios} 题目+${added.questions} 考卷+${added.exams}`);
  return added;
}

export async function runSeed() {
  // 校区与账号
  db.prepare('INSERT INTO campuses (name) VALUES (?)').run('总校区');
  const admin = hashPassword('admin123');
  db.prepare('INSERT INTO users (username, pass_hash, salt, name, role, stage) VALUES (?,?,?,?,?,?)')
    .run('admin', admin.hash, admin.salt, '教学总监', 'admin', '管理员');
  const t1 = hashPassword('123456');
  db.prepare('INSERT INTO users (username, pass_hash, salt, name, role, stage) VALUES (?,?,?,?,?,?)')
    .run('teacher01', t1.hash, t1.salt, '李老师（演示）', 'teacher', '第一阶段');

  // 课程
  const insCourse = db.prepare('INSERT INTO courses (title, subtitle, stage, sort) VALUES (?,?,?,?)');
  const insLesson = db.prepare('INSERT INTO lessons (course_id, title, content, sort, minutes) VALUES (?,?,?,?,?)');
  courses.forEach((c, ci) => {
    const cid = Number(insCourse.run(c.title, c.subtitle, c.stage, ci).lastInsertRowid);
    c.lessons.forEach((l, li) => insLesson.run(cid, l.title, l.content, li, l.minutes || 10));
  });

  // 话术库
  const insScript = db.prepare('INSERT INTO scripts (category, title, question, answer, tags, source) VALUES (?,?,?,?,?,?)');
  for (const s of scripts) insScript.run(s.category, s.title, s.question || '', s.answer, s.tags || '', s.source || '');

  // 陪练场景
  const insScenario = db.prepare('INSERT INTO scenarios (title, category, persona, background, goal, difficulty, turns) VALUES (?,?,?,?,?,?,?)');
  for (const sc of scenarios) {
    insScenario.run(sc.title, sc.category, sc.persona, sc.background, sc.goal, sc.difficulty, JSON.stringify(sc.turns));
  }

  // 题库
  const insQ = db.prepare('INSERT INTO questions (qtype, category, stem, options, answer, analysis, rubric, points, difficulty) VALUES (?,?,?,?,?,?,?,?,?)');
  const qIds = { 底层逻辑: [], 沟通方法论: [], 服务节点: [], 异议应对: [], 续班流程: [], 政策与分年级: [], 话术撰写: [], 情景应答: [] };
  for (const q of questions) {
    const id = Number(insQ.run(
      q.qtype, q.category, q.stem, JSON.stringify(q.options || []), q.answer || '',
      q.analysis || '', q.rubric ? JSON.stringify(q.rubric) : '', q.points, q.difficulty || 1
    ).lastInsertRowid);
    (qIds[q.category] = qIds[q.category] || []).push({ id, qtype: q.qtype });
  }

  // 预置考卷
  const pick = (cat, n) => (qIds[cat] || []).slice(0, n).map(x => x.id);
  const insExam = db.prepare('INSERT INTO exams (title, etype, description, question_ids, pass_score, minutes, created_by) VALUES (?,?,?,?,?,?,1)');

  insExam.run(
    '第一阶段考核 · 基础认知（底层逻辑+沟通方法论）', 'stage',
    '入职第一阶段结业考核：检验对续班底层逻辑、三色分级、沟通方法论与红线的掌握。纯客观题，交卷即出分。',
    JSON.stringify([...pick('底层逻辑', 8), ...pick('沟通方法论', 10)]),
    80, 30
  );
  insExam.run(
    '第二阶段考核 · 服务与话术（节点动作+异议应对）', 'stage',
    '第二阶段结业考核：全学期服务节点、大考闭环、家校沙龙、高频异议应对策略 + 2 道话术撰写题（需培训师复核）。',
    JSON.stringify([
      ...pick('服务节点', 10), ...pick('异议应对', 8),
      qIds['话术撰写'][0].id, qIds['话术撰写'][1].id,
    ]),
    75, 45
  );
  insExam.run(
    '转正综合考核 · 全模块', 'final',
    '转正前综合大考：覆盖全部知识模块 + 话术撰写 + 情景应答。主观题由培训师复核后出最终成绩，并建议结合陪练成绩综合评定。',
    JSON.stringify([
      ...pick('底层逻辑', 4), ...pick('沟通方法论', 5), ...pick('服务节点', 5),
      ...pick('异议应对', 5), ...pick('续班流程', 6), ...pick('政策与分年级', 5),
      qIds['话术撰写'][2].id, qIds['话术撰写'][3].id,
      qIds['情景应答'][0].id, qIds['情景应答'][1].id,
    ]),
    80, 90
  );

  // 初始资料库（内部资料 + 专业知识库语料）与进阶内容包
  syncCorpus();
  syncContentV2();

  const counts = {
    课程: db.prepare('SELECT COUNT(*) n FROM lessons').get().n,
    话术: db.prepare('SELECT COUNT(*) n FROM scripts').get().n,
    场景: db.prepare('SELECT COUNT(*) n FROM scenarios').get().n,
    题目: db.prepare('SELECT COUNT(*) n FROM questions').get().n,
    考卷: db.prepare('SELECT COUNT(*) n FROM exams').get().n,
    资料: db.prepare('SELECT COUNT(*) n FROM resources').get().n,
    切片: db.prepare('SELECT COUNT(*) n FROM chunks').get().n,
  };
  console.log('[seed] 完成:', JSON.stringify(counts));
}

// 直接运行：node server/seed/seed.js
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const n = db.prepare('SELECT COUNT(*) n FROM users').get().n;
  if (n > 0) console.log('[seed] 数据库已有数据，跳过。如需重置请删除 data/app.db 后重试');
  else await runSeed();
}
