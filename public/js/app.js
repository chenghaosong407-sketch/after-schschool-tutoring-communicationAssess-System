// 应用主入口：登录、布局壳、路由表
import { api, esc, state, route, dispatch, navigate, toast, modal } from './core.js';
import * as T from './views-teacher.js';
import * as A from './views-admin.js';

const NAV_TEACHER = [
  { hash: '#/', key: 'home', icon: '🏠', label: '首页' },
  { hash: '#/learn', key: 'learn', icon: '📚', label: '学习' },
  { hash: '#/library', key: 'library', icon: '📖', label: '百科' },
  { hash: '#/practice', key: 'practice', icon: '🎭', label: '陪练' },
  { hash: '#/exams', key: 'exams', icon: '📝', label: '考核' },
  { hash: '#/profile', key: 'profile', icon: '👤', label: '档案' },
];
const NAV_ADMIN = [
  { hash: '#/admin', key: 'admin', icon: '📊', label: '管理台' },
  { hash: '#/admin/resources', key: 'admin-res', icon: '📥', label: '资料投喂' },
  { hash: '#/admin/review', key: 'admin-review', icon: '✅', label: '复核' },
  { hash: '#/admin/exams', key: 'admin-exams', icon: '🗂', label: '考卷' },
  { hash: '#/admin/questions', key: 'admin-q', icon: '❓', label: '题库' },
  { hash: '#/admin/users', key: 'admin-users', icon: '👥', label: '成员' },
  { hash: '#/admin/settings', key: 'admin-settings', icon: '⚙️', label: '设置' },
];

// 渲染页面主体（含布局壳）；activeKey 高亮导航
export function render(bodyHtml, activeKey = '') {
  const app = document.getElementById('app');
  const u = state.user;
  if (!u) { app.innerHTML = bodyHtml; return; }
  const isAdmin = u.role === 'admin';
  const navs = isAdmin ? [...NAV_ADMIN, ...NAV_TEACHER] : NAV_TEACHER;
  const navHtml = (list) => list.map(n =>
    `<a href="${n.hash}" class="${n.key === activeKey ? 'active' : ''}"><span>${n.icon}</span>${n.label}</a>`).join('');
  // 移动端底栏最多 6 项：管理员取管理台+投喂+复核+百科+档案
  const mobileNavs = isAdmin
    ? [NAV_ADMIN[0], NAV_ADMIN[1], NAV_ADMIN[2], NAV_TEACHER[2], NAV_TEACHER[5]]
    : NAV_TEACHER;

  app.innerHTML = `
    <div class="mobile-top">
      <span>🎓 课后服务培训系统</span>
      <span class="mt-user">${esc(u.name)} · <a href="javascript:void(0)" id="m-logout" style="color:#b6bdd9">退出</a></span>
    </div>
    <div class="shell">
      <aside class="sidebar">
        <div class="logo">🎓 课后服务培训系统<small>沟通学习 · 陪练 · 考核一体化</small></div>
        <nav>
          ${isAdmin ? `<div class="group">管理</div>${navHtml(NAV_ADMIN)}<div class="group">教师端</div>` : ''}
          ${navHtml(NAV_TEACHER)}
        </nav>
        <div class="userbox">
          <b>${esc(u.name)}</b>
          <span class="muted">${esc(u.stage)}</span>
          <div class="mt8">
            <button id="btn-pwd">改密码</button> ·
            <button id="btn-logout">退出登录</button>
          </div>
        </div>
      </aside>
      <main class="main">${bodyHtml}</main>
    </div>
    <div class="tabbar">
      ${mobileNavs.map(n => `<a href="${n.hash}" class="${n.key === activeKey ? 'active' : ''}"><span class="ti">${n.icon}</span>${n.label}</a>`).join('')}
    </div>`;

  const doLogout = async () => { await api('/auth/logout', { method: 'POST', body: {} }); state.user = null; navigate('/login'); };
  document.getElementById('btn-logout')?.addEventListener('click', doLogout);
  document.getElementById('m-logout')?.addEventListener('click', doLogout);
  document.getElementById('btn-pwd')?.addEventListener('click', () => {
    const m = modal(`<h3>修改密码</h3>
      <label class="fld"><span>原密码</span><input class="input" type="password" id="pw-old"></label>
      <label class="fld"><span>新密码（至少6位）</span><input class="input" type="password" id="pw-new"></label>
      <button class="btn block" id="pw-save">确认修改</button>`);
    m.querySelector('#pw-save').addEventListener('click', async () => {
      try {
        await api('/auth/password', { body: { oldPassword: m.querySelector('#pw-old').value, newPassword: m.querySelector('#pw-new').value } });
        toast('密码已修改'); m.remove();
      } catch (e) { toast(e.message, true); }
    });
  });
}

/* ---------- 登录页 ---------- */
function loginPage() {
  document.getElementById('app').innerHTML = `
    <div class="login-wrap"><div class="login-card">
      <h1>🎓 课后服务沟通培训与考核系统</h1>
      <div class="sub">学习话术 · 情景陪练 · 阶段考核 · 持续成长</div>
      <label class="fld"><span>账号</span><input class="input" id="lg-user" placeholder="输入账号" autocomplete="username"></label>
      <label class="fld"><span>密码</span><input class="input" id="lg-pwd" type="password" placeholder="输入密码" autocomplete="current-password"></label>
      <button class="btn block" id="lg-go" style="padding:12px">登 录</button>
      <div class="login-tip">💡 初始账号由管理员分配。<br>首次部署默认管理员：admin / admin123（登录后请立即修改密码）</div>
    </div></div>`;
  const go = async () => {
    const btn = document.getElementById('lg-go');
    btn.disabled = true;
    try {
      const u = await api('/auth/login', { body: {
        username: document.getElementById('lg-user').value.trim(),
        password: document.getElementById('lg-pwd').value,
      }});
      state.user = u;
      navigate(u.role === 'admin' ? '/admin' : '/');
    } catch (e) { toast(e.message, true); btn.disabled = false; }
  };
  document.getElementById('lg-go').addEventListener('click', go);
  document.getElementById('lg-pwd').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  document.getElementById('lg-user').focus();
}

/* ---------- 路由表 ---------- */
route('/login', async () => { if (state.user) return navigate('/'); loginPage(); });
route('/', guard(T.homePage));
route('/learn', guard(T.learnPage));
route('/learn/:id', guard(T.coursePage));
route('/lesson/:id', guard(T.lessonPage));
route('/library', guard(T.libraryPage));
route('/script/:id', guard(T.scriptPage));
route('/chunk/:id', guard(T.chunkPage));
route('/practice', guard(T.practicePage));
route('/practice/session/:id', guard(T.practiceSessionPage));
route('/exams', guard(T.examsPage));
route('/exam/take/:id', guard(T.examTakePage));
route('/exam/result/:id', guard(T.examResultPage));
route('/profile', guard(T.profilePage));
route('/admin', guardAdmin(A.adminHomePage));
route('/admin/resources', guardAdmin(A.adminResourcesPage));
route('/admin/questions', guardAdmin(A.adminQuestionsPage));
route('/admin/exams', guardAdmin(A.adminExamsPage));
route('/admin/review', guardAdmin(A.adminReviewPage));
route('/admin/review/:id', guardAdmin(A.adminReviewDetailPage));
route('/admin/users', guardAdmin(A.adminUsersPage));
route('/admin/user/:id', guardAdmin(A.adminUserProfilePage));
route('/admin/settings', guardAdmin(A.adminSettingsPage));

function guard(fn) {
  return async params => {
    if (!state.user) return navigate('/login');
    await fn(params);
  };
}
function guardAdmin(fn) {
  return async params => {
    if (!state.user) return navigate('/login');
    if (state.user.role !== 'admin') return navigate('/');
    await fn(params);
  };
}

/* ---------- 启动 ---------- */
window.addEventListener('hashchange', dispatch);
(async () => {
  try { state.user = await api('/auth/me'); } catch { state.user = null; }
  if (!location.hash || location.hash === '#') {
    location.hash = state.user ? (state.user.role === 'admin' ? '#/admin' : '#/') : '#/login';
  }
  dispatch();
})();
