// 管理端视图：总览看板 / 资料投喂 / 题库 / 考卷 / 复核 / 成员
import { api, esc, toast, modal, fmtTime, navigate } from './core.js';
import { render } from './app.js';
import { profilePage } from './views-teacher.js';

/* ============ 总览看板 ============ */
export async function adminHomePage() {
  const d = await api('/admin/overview');
  render(`
    <div class="page-title">管理台 · 团队总览</div>
    <div class="page-sub">新师培养进度与考核状态一览</div>
    <div class="grid c4">
      <div class="card stat-card"><b>${d.stats.teachers}</b><span>在训教师</span></div>
      <div class="card stat-card"><b>${d.stats.sessions}</b><span>累计陪练次数</span></div>
      <div class="card stat-card"><b>${d.stats.pendingReview}</b><span>待复核试卷</span></div>
      <div class="card stat-card"><b>${d.stats.resources}</b><span>资料库文档（${d.stats.chunks} 切片）</span></div>
    </div>
    ${d.stats.pendingReview > 0 ? `<div class="card" style="background:#fffbeb;border:1px solid #fde68a">
      ⏰ 有 <b>${d.stats.pendingReview}</b> 份含主观题的试卷等待复核 <button class="btn sm" style="margin-left:10px" onclick="location.hash='#/admin/review'">去复核</button>
    </div>` : ''}
    <div class="card">
      <h3>👥 成员进度</h3>
      <div class="tbl-wrap"><table class="tbl">
        <tr><th>成员</th><th>阶段</th><th>学习进度</th><th>陪练</th><th>最近考核</th><th></th></tr>
        ${d.users.map(u => `<tr>
          <td><b>${esc(u.name)}</b><div class="muted small">${esc(u.username)}</div></td>
          <td><span class="tag gray">${esc(u.stage)}</span></td>
          <td style="min-width:120px">
            <div class="small muted">${u.lessonsDone}/${u.totalLessons}</div>
            <div class="progress"><i style="width:${u.totalLessons ? u.lessonsDone / u.totalLessons * 100 : 0}%"></i></div>
          </td>
          <td>${u.practiceCount} 次${u.practiceAvg ? ` · 均 ${u.practiceAvg}` : ''}</td>
          <td class="small">${u.lastExam ? `${esc(u.lastExam.title.slice(0, 12))}…<br><b>${u.lastExam.score ?? '待复核'}</b>${u.lastExam.status === 'submitted' ? ' <span class="tag amber">待复核</span>' : ''}` : '<span class="muted">—</span>'}</td>
          <td><a href="#/admin/user/${u.id}">档案</a></td>
        </tr>`).join('')}
      </table></div>
    </div>
  `, 'admin');
}

export async function adminUserProfilePage({ id }) {
  await profilePage({}, id);
}

/* ============ 资料投喂 ============ */
export async function adminResourcesPage() {
  const list = await api('/admin/resources');
  render(`
    <div class="page-title">资料库 · 投喂窗口</div>
    <div class="page-sub">上传你的内部资料（docx / xlsx / md / txt / csv），自动解析入库，立即可被检索、问答引用 —— 系统随资料持续成长</div>
    <div class="grid c2">
      <div class="card">
        <h3>📤 上传文件</h3>
        <div class="upload-zone" id="up-zone">
          <div style="font-size:34px">📁</div>
          <div class="mt8">点击选择文件，或拖拽到此处</div>
          <div class="small mt8">支持 docx / xlsx / md / txt / csv，单个 ≤ 30MB</div>
          <input type="file" id="up-file" hidden accept=".docx,.xlsx,.xls,.md,.txt,.csv">
        </div>
        <label class="fld mt14"><span>资料分类（可选）</span><input class="input" id="up-cat" placeholder="如：续班攻略 / 话术库 / 学科资料"></label>
      </div>
      <div class="card">
        <h3>✍️ 直接粘贴文本</h3>
        <label class="fld"><span>标题</span><input class="input" id="tx-title" placeholder="如：2026春季续班沟通要点"></label>
        <label class="fld"><span>分类</span><input class="input" id="tx-cat" placeholder="如：续班攻略"></label>
        <label class="fld"><span>内容</span><textarea class="input" id="tx-content" rows="6" placeholder="粘贴资料内容（≥20字）…"></textarea></label>
        <button class="btn" id="tx-save">保存入库</button>
      </div>
    </div>
    <div class="card">
      <h3>📚 已入库资料（${list.length}）</h3>
      <div class="tbl-wrap"><table class="tbl">
        <tr><th>标题</th><th>分类</th><th>字数</th><th>切片</th><th>时间</th><th></th></tr>
        ${list.map(r => `<tr>
          <td><a href="javascript:void(0)" data-view="${r.id}">${esc(r.title)}</a></td>
          <td><span class="tag gray">${esc(r.category)}</span></td>
          <td class="small">${(r.size / 1000).toFixed(1)}k</td>
          <td class="small">${r.chunkCount}</td>
          <td class="muted small">${fmtTime(r.created_at)}</td>
          <td><button class="btn sm danger" data-del="${r.id}">删除</button></td>
        </tr>`).join('')}
      </table></div>
    </div>
  `, 'admin');

  const zone = document.getElementById('up-zone');
  const fileInput = document.getElementById('up-file');
  zone.addEventListener('click', () => fileInput.click());
  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag'));
  zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('drag'); if (e.dataTransfer.files[0]) uploadFile(e.dataTransfer.files[0]); });
  fileInput.addEventListener('change', () => { if (fileInput.files[0]) uploadFile(fileInput.files[0]); });

  async function uploadFile(f) {
    zone.firstElementChild.textContent = '⏳';
    const fd = new FormData();
    fd.append('file', f);
    fd.append('category', document.getElementById('up-cat').value.trim());
    try {
      const res = await api('/admin/resources/upload', { method: 'POST', body: fd });
      toast(`✓ 已入库：解析 ${res.chars} 字，生成 ${res.chunkCount} 个检索切片`);
      adminResourcesPage();
    } catch (e) { toast(e.message, true); zone.firstElementChild.textContent = '📁'; }
  }

  document.getElementById('tx-save').addEventListener('click', async () => {
    try {
      const res = await api('/admin/resources/text', { body: {
        title: document.getElementById('tx-title').value.trim(),
        category: document.getElementById('tx-cat').value.trim() || '未分类',
        content: document.getElementById('tx-content').value.trim(),
      }});
      toast(`✓ 已入库，生成 ${res.chunkCount} 个切片`);
      adminResourcesPage();
    } catch (e) { toast(e.message, true); }
  });

  document.querySelectorAll('[data-view]').forEach(a => a.addEventListener('click', async () => {
    const r = await api(`/admin/resources/${a.dataset.view}`);
    modal(`<h3>${esc(r.title)}</h3><div class="file-detail">${esc(r.content.slice(0, 8000))}${r.content.length > 8000 ? '\n\n……（仅预览前 8000 字）' : ''}</div>`);
  }));
  document.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('删除该资料及其检索切片？此操作不可恢复。')) return;
    await api(`/admin/resources/${b.dataset.del}`, { method: 'DELETE' });
    toast('已删除');
    adminResourcesPage();
  }));
}

/* ============ 题库管理 ============ */
export async function adminQuestionsPage() {
  const list = await api('/admin/questions');
  const cats = [...new Set(list.map(q => q.category))];
  const typeName = { single: '单选', multi: '多选', judge: '判断', text: '话术撰写', scene: '情景应答' };
  render(`
    <div class="page-title">题库管理</div>
    <div class="page-sub">共 ${list.length} 题 · 客观题自动判分，主观题按要点评分标准初评</div>
    <button class="btn mb8" id="q-add">＋ 新建题目</button>
    <div class="card">
      <div class="tbl-wrap"><table class="tbl">
        <tr><th>ID</th><th>类型</th><th>分类</th><th>题干</th><th>分值</th><th></th></tr>
        ${list.map(q => `<tr>
          <td class="muted">${q.id}</td>
          <td><span class="tag ${['text', 'scene'].includes(q.qtype) ? 'amber' : 'gray'}">${typeName[q.qtype]}</span></td>
          <td class="small">${esc(q.category)}</td>
          <td class="small">${esc(q.stem.slice(0, 46))}…</td>
          <td>${q.points}</td>
          <td><button class="btn sm danger" data-del="${q.id}">删除</button></td>
        </tr>`).join('')}
      </table></div>
    </div>
  `, 'admin');

  document.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('删除该题？已引用此题的考卷将自动跳过它。')) return;
    await api(`/admin/questions/${b.dataset.del}`, { method: 'DELETE' });
    toast('已删除');
    adminQuestionsPage();
  }));

  document.getElementById('q-add').addEventListener('click', () => {
    const m = modal(`<h3>新建题目</h3>
      <label class="fld"><span>题型</span>
        <select class="input" id="nq-type">
          <option value="single">单选题</option><option value="multi">多选题</option>
          <option value="judge">判断题</option><option value="text">话术撰写题</option>
        </select></label>
      <label class="fld"><span>分类</span><input class="input" id="nq-cat" placeholder="如：异议应对" list="cat-list">
        <datalist id="cat-list">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>
      <label class="fld"><span>题干</span><textarea class="input" id="nq-stem" rows="3"></textarea></label>
      <div id="nq-obj">
        <label class="fld"><span>选项（每行一个，判断题留空）</span><textarea class="input" id="nq-opts" rows="4" placeholder="选项A&#10;选项B&#10;选项C&#10;选项D"></textarea></label>
        <label class="fld"><span>答案（单选如 A；多选如 A,C；判断填 对/错）</span><input class="input" id="nq-ans"></label>
      </div>
      <div id="nq-sub" style="display:none">
        <label class="fld"><span>评分要点（每行一个要点，格式：要点说明 | 关键词1,关键词2,…）</span>
        <textarea class="input" id="nq-kps" rows="4" placeholder="先共情 | 理解,心疼,不容易&#10;给方案 | 专项,计划,训练"></textarea></label>
      </div>
      <label class="fld"><span>解析（可选）</span><textarea class="input" id="nq-ana" rows="2"></textarea></label>
      <label class="fld"><span>分值</span><input class="input" id="nq-pts" type="number" value="5"></label>
      <button class="btn block" id="nq-save">保存</button>`);
    const typeSel = m.querySelector('#nq-type');
    typeSel.addEventListener('change', () => {
      const sub = ['text', 'scene'].includes(typeSel.value);
      m.querySelector('#nq-obj').style.display = sub ? 'none' : '';
      m.querySelector('#nq-sub').style.display = sub ? '' : 'none';
    });
    m.querySelector('#nq-save').addEventListener('click', async () => {
      const qtype = typeSel.value;
      const body = {
        qtype, category: m.querySelector('#nq-cat').value.trim() || '自定义',
        stem: m.querySelector('#nq-stem').value.trim(),
        analysis: m.querySelector('#nq-ana').value.trim(),
        points: Number(m.querySelector('#nq-pts').value) || 5,
      };
      if (['single', 'multi', 'judge'].includes(qtype)) {
        body.options = qtype === 'judge' ? ['对', '错'] : m.querySelector('#nq-opts').value.split('\n').map(s => s.trim()).filter(Boolean);
        body.answer = m.querySelector('#nq-ans').value.trim();
      } else {
        const kps = m.querySelector('#nq-kps').value.split('\n').map(s => s.trim()).filter(Boolean).map(line => {
          const [label, keys] = line.split('|').map(x => x.trim());
          return { label, keys: (keys || '').split(/[,，]/).map(k => k.trim()).filter(Boolean), dim: 'solution', weight: 1, tip: '' };
        });
        if (!kps.length) return toast('主观题至少需要一个评分要点', true);
        body.rubric = { keypoints: kps, minLen: 30 };
      }
      try {
        await api('/admin/questions', { body });
        toast('已保存');
        m.remove();
        adminQuestionsPage();
      } catch (e) { toast(e.message, true); }
    });
  });
}

/* ============ 考卷管理 ============ */
export async function adminExamsPage() {
  const [exams, questions] = await Promise.all([api('/admin/exams'), api('/admin/questions')]);
  const typeName = { single: '单选', multi: '多选', judge: '判断', text: '撰写', scene: '情景' };
  render(`
    <div class="page-title">考卷管理</div>
    <div class="page-sub">组卷、设定及格线与时长 · 支持阶段考核与转正考核</div>
    <button class="btn mb8" id="e-add">＋ 新建考卷</button>
    ${exams.map(e => `
      <div class="card">
        <div class="flex between wrap">
          <div>
            <span class="tag ${e.etype === 'final' ? 'red' : 'amber'}">${e.etype === 'final' ? '转正考核' : e.etype === 'stage' ? '阶段考核' : '自定义'}</span>
            ${e.active ? '<span class="tag green">启用中</span>' : '<span class="tag gray">已停用</span>'}
            <h3 class="mt8">${esc(e.title)}</h3>
            <div class="muted small">${e.question_ids.length} 题 · ${e.minutes} 分钟 · ${e.pass_score} 分及格 · 已考 ${e.attemptCount} 人次</div>
          </div>
          <button class="btn sm plain" data-toggle="${e.id}" data-active="${e.active}">${e.active ? '停用' : '启用'}</button>
        </div>
      </div>`).join('')}
  `, 'admin');

  document.querySelectorAll('[data-toggle]').forEach(b => b.addEventListener('click', async () => {
    await api(`/admin/exams/${b.dataset.toggle}`, { method: 'PUT', body: { active: b.dataset.active !== '1' } });
    toast('已更新');
    adminExamsPage();
  }));

  document.getElementById('e-add').addEventListener('click', () => {
    const m = modal(`<h3>新建考卷</h3>
      <label class="fld"><span>考卷名称</span><input class="input" id="ne-title" placeholder="如：第三阶段考核 · 续班实战"></label>
      <label class="fld"><span>类型</span><select class="input" id="ne-type">
        <option value="stage">阶段考核</option><option value="final">转正考核</option><option value="custom">自定义</option></select></label>
      <label class="fld"><span>说明（考生可见）</span><input class="input" id="ne-desc"></label>
      <div class="flex">
        <label class="fld" style="flex:1"><span>及格分</span><input class="input" id="ne-pass" type="number" value="80"></label>
        <label class="fld" style="flex:1"><span>时长（分钟）</span><input class="input" id="ne-min" type="number" value="45"></label>
      </div>
      <label class="fld"><span>勾选题目（已选 <b id="ne-count">0</b> 题）</span></label>
      <div style="max-height:280px;overflow-y:auto;border:1px solid var(--line);border-radius:10px">
        ${questions.map(q => `<label class="q-pick"><input type="checkbox" value="${q.id}">
          <span><span class="tag gray">${typeName[q.qtype]}</span> <span class="small muted">[${esc(q.category)}·${q.points}分]</span> ${esc(q.stem.slice(0, 44))}…</span></label>`).join('')}
      </div>
      <button class="btn block mt14" id="ne-save">创建考卷</button>`);
    const boxes = m.querySelectorAll('input[type=checkbox]');
    boxes.forEach(b => b.addEventListener('change', () => {
      m.querySelector('#ne-count').textContent = [...boxes].filter(x => x.checked).length;
    }));
    m.querySelector('#ne-save').addEventListener('click', async () => {
      const ids = [...boxes].filter(x => x.checked).map(x => Number(x.value));
      try {
        await api('/admin/exams', { body: {
          title: m.querySelector('#ne-title').value.trim(),
          etype: m.querySelector('#ne-type').value,
          description: m.querySelector('#ne-desc').value.trim(),
          passScore: Number(m.querySelector('#ne-pass').value) || 80,
          minutes: Number(m.querySelector('#ne-min').value) || 45,
          questionIds: ids,
        }});
        toast('考卷已创建');
        m.remove();
        adminExamsPage();
      } catch (e) { toast(e.message, true); }
    });
  });
}

/* ============ 复核中心 ============ */
export async function adminReviewPage() {
  const list = await api('/admin/review');
  render(`
    <div class="page-title">复核中心</div>
    <div class="page-sub">主观题人工复核 · 复核后出最终成绩</div>
    <div class="card">
      ${list.length ? `<div class="tbl-wrap"><table class="tbl">
        <tr><th>状态</th><th>成员</th><th>考卷</th><th>系统初评</th><th>提交时间</th><th></th></tr>
        ${list.map(r => `<tr>
          <td>${r.status === 'submitted' ? '<span class="tag amber">待复核</span>' : '<span class="tag green">已复核</span>'}</td>
          <td>${esc(r.user_name)}</td>
          <td class="small">${esc(r.exam_title)}</td>
          <td><b>${r.auto_score}</b></td>
          <td class="muted small">${fmtTime(r.submitted_at || '')}</td>
          <td><a href="#/admin/review/${r.id}">${r.status === 'submitted' ? '去复核' : '查看'}</a></td>
        </tr>`).join('')}
      </table></div>` : '<div class="empty">暂无需要复核的试卷</div>'}
    </div>
  `, 'admin');
}

export async function adminReviewDetailPage({ id }) {
  const d = await api(`/admin/review/${id}`);
  const subjective = d.detail.filter(x => x.needsReview);
  render(`
    <a href="#/admin/review" class="small">← 返回复核中心</a>
    <div class="page-title mt8">复核：${esc(d.user.name)} · ${esc(d.exam.title)}</div>
    <div class="page-sub">系统初评 ${d.autoScore} 分 · 及格线 ${d.exam.passScore} 分 ${d.finalScore != null ? `· 已复核最终分 ${d.finalScore}` : ''}</div>
    <div class="card">
      <h3>客观题（自动判分，无需复核）</h3>
      ${d.detail.filter(x => !x.needsReview).map((x, i) => `
        <div class="result-q ${x.correct ? 'ok' : 'no'}">
          <div class="small"><b>${esc(x.stem.slice(0, 60))}…</b></div>
          <div class="ans-line small">答：${esc(String(x.answer || '未作答'))} · 标准答案：${esc(x.answerKey || '')} · 得分 ${x.got}</div>
        </div>`).join('')}
    </div>
    <div class="card">
      <h3>主观题复核（${subjective.length} 题）</h3>
      ${subjective.map(x => `
        <div class="result-q pend" data-review-q="${x.questionId}">
          <div class="stem small">${esc(x.stem)}</div>
          <div class="card" style="background:#f8fafc;margin:8px 0"><div class="small" style="white-space:pre-wrap">${esc(String(x.answer || '（未作答）'))}</div></div>
          <div class="small" style="color:var(--ok)">✓ 系统识别命中：${x.hits?.length ? x.hits.map(esc).join('、') : '无'}</div>
          <div class="small" style="color:var(--warn)">△ 缺失要点：${x.misses?.length ? x.misses.map(m => esc(m.label)).join('、') : '无'}</div>
          ${x.redlines?.length ? `<div class="small" style="color:var(--bad)">⚠️ 红线：${x.redlines.map(esc).join('、')}</div>` : ''}
          ${x.rubric?.keypoints ? `<details class="small mt8"><summary class="muted">查看评分要点</summary>
            ${x.rubric.keypoints.map(k => `<div class="mt8">· ${esc(k.label)}（权重${k.weight || 1}）${k.tip ? `：${esc(k.tip)}` : ''}</div>`).join('')}</details>` : ''}
          <div class="flex mt8">
            <span class="small">调整得分（满分 ${x.points}，初评 ${x.autoGot ?? x.got}）：</span>
            <input class="input" style="width:90px" type="number" min="0" max="${x.points}" step="0.5" value="${x.got}" data-score-input="${x.questionId}">
          </div>
        </div>`).join('')}
      <label class="fld mt14"><span>综合评语（考生可见）</span>
        <textarea class="input" id="rv-comment" rows="3" placeholder="给这位老师的话术点评与改进方向…">${esc(d.reviewComment || '')}</textarea></label>
      <button class="btn block" id="rv-save">确认复核，出最终成绩</button>
    </div>
  `, 'admin');

  document.getElementById('rv-save').addEventListener('click', async () => {
    const adjustments = {};
    document.querySelectorAll('[data-score-input]').forEach(i => adjustments[i.dataset.scoreInput] = Number(i.value));
    const res = await api(`/admin/review/${id}`, { body: { adjustments, comment: document.getElementById('rv-comment').value.trim() } });
    toast(`复核完成，最终成绩 ${res.finalScore} 分`);
    navigate('/admin/review');
  });
}

/* ============ 成员管理 ============ */
export async function adminUsersPage() {
  const users = await api('/admin/users');
  const stages = ['第一阶段', '第二阶段', '第三阶段', '待转正', '已转正'];
  render(`
    <div class="page-title">成员管理</div>
    <div class="page-sub">新增账号、调整培养阶段、重置密码</div>
    <button class="btn mb8" id="u-add">＋ 新增成员</button>
    <div class="card">
      <div class="tbl-wrap"><table class="tbl">
        <tr><th>姓名</th><th>账号</th><th>角色</th><th>阶段</th><th>状态</th><th>操作</th></tr>
        ${users.map(u => `<tr>
          <td><b>${esc(u.name)}</b></td>
          <td class="muted">${esc(u.username)}</td>
          <td>${u.role === 'admin' ? '<span class="tag">管理员</span>' : '<span class="tag gray">教师</span>'}</td>
          <td>
            <select class="input" style="width:110px;padding:5px 8px" data-stage="${u.id}">
              ${[u.stage, ...stages.filter(s => s !== u.stage)].map(s => `<option>${esc(s)}</option>`).join('')}
            </select>
          </td>
          <td>${u.active ? '<span class="tag green">启用</span>' : '<span class="tag red">停用</span>'}</td>
          <td class="small" style="white-space:nowrap">
            <button class="btn sm plain" data-pwd="${u.id}">重置密码</button>
            <button class="btn sm ${u.active ? 'danger' : 'ghost'}" data-act="${u.id}" data-cur="${u.active}">${u.active ? '停用' : '启用'}</button>
          </td>
        </tr>`).join('')}
      </table></div>
    </div>
  `, 'admin');

  document.querySelectorAll('[data-stage]').forEach(s => s.addEventListener('change', async () => {
    await api(`/admin/users/${s.dataset.stage}`, { method: 'PUT', body: { stage: s.value } });
    toast('阶段已更新');
  }));
  document.querySelectorAll('[data-pwd]').forEach(b => b.addEventListener('click', async () => {
    const pwd = prompt('输入新密码（至少6位）：');
    if (!pwd || pwd.length < 6) return pwd !== null && toast('密码至少6位', true);
    await api(`/admin/users/${b.dataset.pwd}`, { method: 'PUT', body: { password: pwd } });
    toast('密码已重置');
  }));
  document.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', async () => {
    await api(`/admin/users/${b.dataset.act}`, { method: 'PUT', body: { active: b.dataset.cur !== '1' } });
    toast('已更新');
    adminUsersPage();
  }));
  document.getElementById('u-add').addEventListener('click', () => {
    const m = modal(`<h3>新增成员</h3>
      <label class="fld"><span>姓名</span><input class="input" id="nu-name" placeholder="如：王小明"></label>
      <label class="fld"><span>登录账号</span><input class="input" id="nu-user" placeholder="如：wangxm"></label>
      <label class="fld"><span>初始密码（至少6位）</span><input class="input" id="nu-pwd" value="123456"></label>
      <label class="fld"><span>角色</span><select class="input" id="nu-role"><option value="teacher">教师</option><option value="admin">管理员</option></select></label>
      <button class="btn block" id="nu-save">创建</button>`);
    m.querySelector('#nu-save').addEventListener('click', async () => {
      try {
        await api('/admin/users', { body: {
          name: m.querySelector('#nu-name').value.trim(),
          username: m.querySelector('#nu-user').value.trim(),
          password: m.querySelector('#nu-pwd').value,
          role: m.querySelector('#nu-role').value,
        }});
        toast('成员已创建');
        m.remove();
        adminUsersPage();
      } catch (e) { toast(e.message, true); }
    });
  });
}

/* ============ 系统设置：大模型接入 ============ */
export async function adminSettingsPage() {
  const s = await api('/admin/settings');
  const enabled = s.provider === 'anthropic' && s.hasKey;
  render(`
    <div class="page-title">系统设置</div>
    <div class="page-sub">大模型接入 —— 填入密钥后，AI 陪练家长动态回复、智能评语、资料库智能问答自动启用</div>

    <div class="card">
      <div class="flex between wrap">
        <h3>🤖 AI 能力状态</h3>
        ${enabled
          ? '<span class="tag green">已启用大模型（' + esc(s.model) + '）</span>'
          : '<span class="tag gray">规则版运行中（未接入大模型）</span>'}
      </div>
      <p class="muted small mt8">规则版已可完整使用学习、陪练、考核全部功能。接入大模型后，陪练家长会由 AI 即兴扮演、评语更个性化、问答基于资料库智能归纳。调用失败会自动回退规则版，不影响使用。</p>
    </div>

    <div class="card">
      <h3>接入配置</h3>
      <label class="fld"><span>运行模式</span>
        <select class="input" id="st-provider">
          <option value="rule" ${s.provider !== 'anthropic' ? 'selected' : ''}>规则版（免费，无需密钥）</option>
          <option value="anthropic" ${s.provider === 'anthropic' ? 'selected' : ''}>Claude 大模型（需 API 密钥）</option>
        </select></label>
      <div id="st-anthropic" style="${s.provider === 'anthropic' ? '' : 'display:none'}">
        <label class="fld"><span>API 密钥（Anthropic）</span>
          <input class="input" id="st-key" type="password" placeholder="${s.hasKey ? '已保存：' + esc(s.keyMasked) + '（留空则不修改）' : 'sk-ant-xxxx'}"></label>
        <label class="fld"><span>模型</span>
          <input class="input" id="st-model" value="${esc(s.model)}" list="model-list">
          <datalist id="model-list">
            <option value="claude-sonnet-5"><option value="claude-opus-4-8"><option value="claude-haiku-4-5-20251001">
          </datalist></label>
        <label class="fld"><span>API 地址（默认官方，如用代理可修改）</span>
          <input class="input" id="st-baseurl" value="${esc(s.baseUrl)}" placeholder="https://api.anthropic.com"></label>
        ${s.hasKey ? '<button class="btn sm danger mb8" id="st-clear">清除已保存的密钥</button>' : ''}
      </div>
      <div class="flex">
        <button class="btn" id="st-save">保存设置</button>
        <button class="btn ghost" id="st-test">测试连接</button>
      </div>
      <div id="st-result" class="mt14"></div>
    </div>

    <div class="card">
      <h3>💡 密钥安全说明</h3>
      <p class="muted small">密钥仅保存在本机数据库（data/app.db），不会上传到任何第三方；桌面版保存在系统用户数据目录。若在公用服务器部署，建议改用环境变量方式配置。</p>
    </div>
  `, 'admin-settings');

  const provSel = document.getElementById('st-provider');
  provSel.addEventListener('change', () => {
    document.getElementById('st-anthropic').style.display = provSel.value === 'anthropic' ? '' : 'none';
  });

  const save = async () => {
    const body = { provider: provSel.value };
    if (provSel.value === 'anthropic') {
      body.model = document.getElementById('st-model').value.trim();
      body.baseUrl = document.getElementById('st-baseurl').value.trim();
      const key = document.getElementById('st-key').value.trim();
      if (key) body.apiKey = key;
    }
    await api('/admin/settings', { method: 'PUT', body });
    toast('设置已保存');
    adminSettingsPage();
  };
  document.getElementById('st-save').addEventListener('click', save);

  document.getElementById('st-clear')?.addEventListener('click', async () => {
    if (!confirm('确定清除已保存的 API 密钥？清除后将回退规则版。')) return;
    await api('/admin/settings', { method: 'PUT', body: { provider: 'rule', apiKey: '__CLEAR__' } });
    toast('已清除密钥');
    adminSettingsPage();
  });

  // 测试连接：先静默保存当前表单（不重渲染），再调用测试接口
  document.getElementById('st-test').addEventListener('click', async () => {
    const box = document.getElementById('st-result');
    const body = { provider: provSel.value };
    if (provSel.value === 'anthropic') {
      body.model = document.getElementById('st-model').value.trim();
      body.baseUrl = document.getElementById('st-baseurl').value.trim();
      const key = document.getElementById('st-key').value.trim();
      if (key) body.apiKey = key;
    }
    box.innerHTML = '<span class="muted small">正在保存并测试连接…</span>';
    try {
      await api('/admin/settings', { method: 'PUT', body });
      const res = await api('/admin/settings/test', { method: 'POST', body: {} });
      box.innerHTML = res.ok
        ? `<div class="tag green">✓ ${esc(res.message)}</div>`
        : `<div class="tag red">✕ ${esc(res.message)}</div>`;
    } catch (e) { box.innerHTML = `<div class="tag red">✕ ${esc(e.message)}</div>`; }
  });
}
