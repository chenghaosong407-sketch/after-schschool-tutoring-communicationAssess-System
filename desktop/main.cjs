// Electron 桌面版主进程
// 职责：以 Electron 内置 Node 启动本地 Express 服务（数据写入系统用户目录），
//       等待服务就绪后在应用窗口中打开。关闭应用时结束服务进程。
const { app, BrowserWindow, shell, dialog, Menu } = require('electron');
const { fork } = require('child_process');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');

let serverProcess = null;
let mainWindow = null;
let serverPort = 0;

const ROOT = path.join(__dirname, '..');

// 找一个空闲端口
function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

// 轮询等待 HTTP 服务就绪
function waitForServer(port, timeoutMs = 25000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const req = http.get({ host: '127.0.0.1', port, path: '/', timeout: 1500 }, res => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) reject(new Error('本地服务启动超时'));
        else setTimeout(tryOnce, 300);
      });
      req.on('timeout', () => {
        req.destroy();
        if (Date.now() - start > timeoutMs) reject(new Error('本地服务启动超时'));
        else setTimeout(tryOnce, 300);
      });
    };
    tryOnce();
  });
}

async function startServer() {
  const port = await getFreePort();
  const dataDir = path.join(app.getPath('userData'), 'data');
  const uploadDir = path.join(app.getPath('userData'), 'uploads');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(uploadDir, { recursive: true });

  serverProcess = fork(path.join(ROOT, 'server', 'index.js'), [], {
    cwd: ROOT,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1', // 用 Electron 内置 Node 运行服务（含 node:sqlite）
      NODE_NO_WARNINGS: '1',
      DESKTOP: '1',
      PORT: String(port),
      HOST: '127.0.0.1',
      DATA_DIR: dataDir,
      UPLOAD_DIR: uploadDir,
    },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  serverProcess.stdout && serverProcess.stdout.on('data', d => console.log('[server]', String(d).trim()));
  serverProcess.stderr && serverProcess.stderr.on('data', d => console.error('[server]', String(d).trim()));
  serverProcess.on('exit', code => {
    if (code && code !== 0 && !app.isQuitting) {
      dialog.showErrorBox('服务异常退出', `本地服务进程退出（代码 ${code}）。`);
    }
  });

  await waitForServer(port);
  serverPort = port;
  return port;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 360,
    minHeight: 640,
    title: '课后服务沟通培训与考核系统',
    autoHideMenuBar: true,
    backgroundColor: '#f5f6fa',
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  Menu.setApplicationMenu(null); // 隐藏默认菜单栏
  mainWindow.once('ready-to-show', () => mainWindow.show());
  // 外部链接用系统浏览器打开
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.loadURL(`http://127.0.0.1:${serverPort}/`);
}

function cleanup() {
  if (serverProcess) {
    try { serverProcess.kill(); } catch { /* ignore */ }
    serverProcess = null;
  }
}

app.whenReady().then(async () => {
  try {
    await startServer();
    createWindow();
  } catch (e) {
    dialog.showErrorBox('启动失败', String((e && e.message) || e));
    app.quit();
  }
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => {
  cleanup();
  if (process.platform !== 'darwin') app.quit();
});
app.on('before-quit', () => { app.isQuitting = true; cleanup(); });
app.on('quit', cleanup);
