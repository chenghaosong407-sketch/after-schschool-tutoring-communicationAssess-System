// 数据库初始化与表结构（使用 Node 22 内置 node:sqlite，零编译依赖）
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// 数据目录可由环境变量指定：桌面版会指向系统用户数据目录（可写），Web 版默认项目内 data/
export const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
export const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));
db.exec('PRAGMA journal_mode = WAL;');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
CREATE TABLE IF NOT EXISTS campuses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  pass_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'teacher',       -- admin | teacher
  stage TEXT NOT NULL DEFAULT '第一阶段',       -- 新师所处培养阶段
  campus_id INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS courses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  subtitle TEXT DEFAULT '',
  stage TEXT DEFAULT '',
  sort INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS lessons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,        -- markdown
  sort INTEGER DEFAULT 0,
  minutes INTEGER DEFAULT 10
);
CREATE TABLE IF NOT EXISTS lesson_progress (
  user_id INTEGER NOT NULL,
  lesson_id INTEGER NOT NULL,
  done_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  PRIMARY KEY (user_id, lesson_id)
);
CREATE TABLE IF NOT EXISTS scripts (              -- 话术库
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  question TEXT DEFAULT '',     -- 家长的问题/场景
  answer TEXT NOT NULL,         -- 应对话术（markdown）
  tags TEXT DEFAULT '',
  source TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS resources (            -- 投喂的资料
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  category TEXT DEFAULT '未分类',
  filename TEXT DEFAULT '',
  content TEXT NOT NULL,
  created_by INTEGER DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS chunks (               -- 资料切片（检索用）
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  resource_id INTEGER NOT NULL,
  title TEXT DEFAULT '',
  content TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS scenarios (            -- 情景陪练剧本
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  category TEXT DEFAULT '',
  persona TEXT NOT NULL,        -- 家长人设
  background TEXT NOT NULL,     -- 学员背景
  goal TEXT DEFAULT '',         -- 沟通目标
  difficulty INTEGER DEFAULT 2, -- 1-3
  turns TEXT NOT NULL,          -- JSON: [{parent, parentBad, hint, reference, keypoints:[{label,keys,dim,weight,tip}], redlines:[{label,keys,penalty}]}]
  active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS practice_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  scenario_id INTEGER NOT NULL,
  turn_index INTEGER DEFAULT 0,
  transcript TEXT DEFAULT '[]', -- JSON [{role:'parent'|'teacher'|'coach', text, eval?}]
  dim_scores TEXT DEFAULT '{}',
  total INTEGER DEFAULT 0,
  status TEXT DEFAULT 'ongoing', -- ongoing | finished
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  finished_at TEXT
);
CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  qtype TEXT NOT NULL,          -- single | multi | judge | text | scene
  category TEXT DEFAULT '',
  stem TEXT NOT NULL,
  options TEXT DEFAULT '[]',    -- JSON 数组
  answer TEXT DEFAULT '',       -- single: 'A'  multi:'A,B'  judge:'对'/'错'
  analysis TEXT DEFAULT '',
  rubric TEXT DEFAULT '',       -- text/scene 题评分标准 JSON {keypoints,redlines,minLen}
  points INTEGER DEFAULT 5,
  difficulty INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS exams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  etype TEXT DEFAULT 'stage',   -- stage 阶段考核 | final 转正考核 | custom
  description TEXT DEFAULT '',
  question_ids TEXT NOT NULL,   -- JSON [id,...]
  pass_score INTEGER DEFAULT 80,
  minutes INTEGER DEFAULT 30,
  active INTEGER DEFAULT 1,
  created_by INTEGER DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS exam_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  exam_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  started_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  submitted_at TEXT,
  answers TEXT DEFAULT '{}',    -- JSON {questionId: answer}
  detail TEXT DEFAULT '[]',     -- JSON 每题判分明细
  auto_score REAL DEFAULT 0,
  final_score REAL,
  status TEXT DEFAULT 'ongoing',-- ongoing | submitted | reviewed
  review_comment TEXT DEFAULT '',
  reviewed_by INTEGER
);
`);

export function jget(row, field, fallback) {
  try { return JSON.parse(row[field]); } catch { return fallback; }
}

// 系统设置读写（键值对，用于存储 AI 供应商/密钥/模型等运行时配置）
export function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}
export function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, value == null ? '' : String(value));
}
