# 🖥️ 桌面版使用与打包指南

本系统同时支持 **Web 版**（浏览器访问）和 **桌面版**（Windows / macOS / Linux 本地应用）。桌面版本质是把本地服务 + 应用窗口封装成一个可安装程序，双击即用，数据全部保存在本机，**无需联网也能运行**（接入大模型除外）。

---

## 一、前置要求

在你自己的电脑上安装 **Node.js 22 或更高版本**（官网 https://nodejs.org 下载 LTS 版即可）。安装后在终端确认：

```bash
node -v      # 应显示 v22.x 或更高
```

> 系统数据库用的是 Node 22 内置的 SQLite，无需单独安装数据库软件。

---

## 二、开发/试运行（不打包，直接跑桌面窗口）

在项目根目录执行：

```bash
npm install        # 首次运行安装依赖（会下载 Electron，约几十~一百多 MB，请耐心等待）
npm run desktop    # 启动桌面应用窗口
```

窗口会自动打开系统界面。默认管理员账号 `admin / admin123`，请首次登录后修改密码。

---

## 三、打包成安装程序（生成 .exe / .dmg）

> **重要**：安装包必须在**对应的操作系统上打包**——Windows 的 `.exe` 要在 Windows 上打；macOS 的 `.dmg` 要在 Mac 上打。跨系统打包很不方便，建议在目标系统各打一次。

```bash
npm install            # 若还没装依赖
npm run desktop:build  # 打包，产物在 dist-desktop/ 目录
```

- **Windows**：`dist-desktop/` 下生成 `课后服务培训考核系统 Setup x.x.x.exe` 安装程序，双击安装，可选安装目录、自动创建桌面快捷方式。
- **macOS**：生成 `.dmg`，拖入"应用程序"即可。
- **Linux**：生成 `.AppImage`，赋予可执行权限后双击运行。

想先快速验证不生成安装包，可用：

```bash
npm run desktop:dir    # 只生成免安装的应用文件夹，在 dist-desktop/ 里直接运行
```

---

## 四、数据保存在哪里

- **Web 版**：数据库在项目目录的 `data/app.db`。
- **桌面版**：数据库自动保存在系统用户数据目录（避免安装目录只读问题）：
  - Windows：`C:\Users\你的用户名\AppData\Roaming\课后服务培训考核系统\data\`
  - macOS：`~/Library/Application Support/课后服务培训考核系统/data/`
  - Linux：`~/.config/课后服务培训考核系统/data/`

**备份数据**：直接复制该目录下的 `app.db` 即可；换电脑时把它拷到新机器同一位置即可迁移全部数据（学员、进度、成绩、投喂的资料）。

---

## 五、接入大模型（可选，随时可开关）

系统默认是"规则版"，学习、陪练、考核全部功能都可用。若想让 **AI 家长动态对话、智能评语、资料库智能问答** 更聪明：

1. 用管理员账号登录 → 左侧 **设置**（⚙️）
2. 运行模式选择"Claude 大模型" → 填入你的 API 密钥（Anthropic）→ 保存
3. 点"测试连接"确认可用

密钥只保存在本机数据库，不上传任何第三方。想关掉随时点"清除密钥"回到规则版。调用失败会自动回退规则版，不影响正常使用。

---

## 六、常见问题

- **打包时下载 Electron 很慢/失败**：Electron 首次下载走境外服务器较慢。可设置国内镜像后重试：
  ```bash
  # Windows(PowerShell): $env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
  # macOS/Linux:
  export ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
  npm install
  ```
- **杀毒软件/SmartScreen 拦截**：未做代码签名的安装包首次运行可能被拦，选择"仍要运行"即可；正式对外分发建议做代码签名。
- **端口占用**：桌面版每次自动挑选空闲端口，不会与其他程序冲突，无需配置。
- **想同时给多人用**：桌面版是单机应用；多人协作请用 Web 版部署到一台服务器（`npm start`，见 README）。
