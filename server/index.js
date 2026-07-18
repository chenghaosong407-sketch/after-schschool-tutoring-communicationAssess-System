// 课后服务沟通培训与考核系统 —— 服务入口
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';
import { authRequired, adminRequired } from './auth.js';
import authRoutes from './routes/auth.js';
import learnRoutes from './routes/learn.js';
import libraryRoutes from './routes/library.js';
import practiceRoutes from './routes/practice.js';
import examRoutes from './routes/exams.js';
import profileRoutes from './routes/profile.js';
import adminRoutes from './routes/admin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());

// 首次启动自动初始化种子数据；每次启动同步新增语料
const userCount = db.prepare('SELECT COUNT(*) n FROM users').get().n;
if (userCount === 0) {
  console.log('[init] 数据库为空，正在导入初始内容（课程/话术/场景/题库/资料）……');
  const { runSeed } = await import('./seed/seed.js');
  await runSeed();
  console.log('[init] 初始化完成');
} else {
  const { syncCorpus, syncContentV2 } = await import('./seed/seed.js');
  syncCorpus();
  syncContentV2();
}

app.use('/api/auth', authRoutes);
app.use('/api/learn', authRequired, learnRoutes);
app.use('/api/library', authRequired, libraryRoutes);
app.use('/api/practice', authRequired, practiceRoutes);
app.use('/api/exams', authRequired, examRoutes);
app.use('/api/profile', authRequired, profileRoutes);
app.use('/api/admin', authRequired, adminRequired, adminRoutes);

// marked（markdown 渲染）从依赖直接提供给前端，避免外网 CDN 依赖
app.get('/vendor/marked.js', (req, res) => {
  res.type('application/javascript');
  res.send(fs.readFileSync(path.join(__dirname, '..', 'node_modules', 'marked', 'lib', 'marked.umd.js'), 'utf-8'));
});

const pub = path.join(__dirname, '..', 'public');
app.use(express.static(pub));
app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(pub, 'index.html')));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: '服务器内部错误' });
});

const PORT = process.env.PORT || 3000;
// 桌面版绑定 127.0.0.1（仅本机可访问）；Web 版默认 0.0.0.0
const HOST = process.env.HOST || (process.env.DESKTOP === '1' ? '127.0.0.1' : '0.0.0.0');
app.listen(PORT, HOST, () => {
  console.log(`✅ 课后服务培训考核系统已启动: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  if (process.send) process.send({ type: 'ready', port: PORT }); // 通知 Electron 主进程
});
