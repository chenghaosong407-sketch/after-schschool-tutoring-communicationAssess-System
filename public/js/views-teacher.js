// 教师端视图：仪表盘 / 学习中心 / 话术百科 / 情景陪练 / 考核中心 / 成长档案
import { api, esc, md, toast, state, scoreClass, radarSVG, fmtTime, navigate } from './core.js';
import { render } from './app.js';

/* ============ 仪表盘 ============ */
export async function homePage() {
  const [courses, examData, profile] = await Promise.all([
    api('/learn/courses'), api('/exams'), api('/profile'),
  ]);
  const totalL = courses.reduce((s, c) => s + c.total, 0);
  const doneL = courses.reduce((s, c) => s + c.doneCount, 0);
  const pct = totalL ? Math.round(doneL / totalL * 100) : 0;
  const nextCourse = courses.find(c => c.doneCount < c.total);
  const pendingExams = examData.exams.filter(e => !e.myAttempts.some(a => a.status !== 'ongoing'));

  render(`
    <div class="page-title">你好，${esc(state.user.name)} 👋</div>
    <div class="page-sub">当前阶段：${esc(state.user.stage)} · 坚持每天进步一点点</div>
    <div class="grid c3">
      <div class="card stat-card"><b>${pct}%</b><span>课程学习进度（${doneL}/${totalL}）</span></div>
      <div class="card stat-card"><b>${profile.practice.count}</b><span>陪练次数 · 平均 ${profile.practice.avg || '-'} 分</span></div>
      <div class="card stat-card"><b>${profile.exams.length}</b><span>已完成考核 · 待考 ${pendingExams.length}</span></div>
    </div>
    <div class="card">
      <h3>📚 继续学习</h3>
      ${nextCourse ? `
        <div class="flex between wrap">
          <div>
            <div style="font-weight:600">${esc(nextCourse.title)}</div>
            <div class="muted small mt8">${nextCourse.doneCount}/${nextCourse.total} 节完成</div>
          </div>
          <button class="btn" onclick="location.hash='#/learn/${nextCourse.id}'">继续 →</button>
        </div>
        <div class="progress mt8"><i style="width:${nextCourse.total ? nextCourse.doneCount / nextCourse.total * 100 : 0}%"></i></div>`
      : '<div class="muted">🎉 全部课程已学完！可以去陪练和考核检验成果了。</div>'}
    </div>
    <div class="grid c2">
      <div class="card">
        <h3>🎭 情景陪练</h3>
        <p class="muted small">和虚拟家长实战对话，练完即时评分与指导</p>
        <button class="btn ghost mt8" onclick="location.hash='#/practice'">开始陪练 →</button>
      </div>
      <div class="card">
        <h3>📝 我的考核</h3>
        ${pendingExams.length
          ? pendingExams.slice(0, 2).map(e => `<div class="flex between mt8"><span class="small">${esc(e.title)}</span><button class="btn sm" onclick="location.hash='#/exams'">去考试</button></div>`).join('')
          : '<p class="muted small">暂无待完成的考核</p>'}
      </div>
    </div>
    ${profile.suggestions.length ? `
    <div class="card">
      <h3>💡 针对你的提升建议</h3>
      ${profile.suggestions.map(s => `<div class="mt8 small">· <b>${esc(s.dim)}</b>：${esc(s.advice)}</div>`).join('')}
    </div>` : ''}
  `, 'home');
}

/* ============ 学习中心 ============ */
export async function learnPage() {
  const courses = await api('/learn/courses');
  render(`
    <div class="page-title">学习中心</div>
    <div class="page-sub">六阶段体系化课程 · 从认知到实战</div>
    <div class="grid c2">
      ${courses.map(c => `
        <div class="card course-card" onclick="location.hash='#/learn/${c.id}'">
          <div class="stage">${esc(c.stage)}</div>
          <h3 class="mt8">${esc(c.title)}</h3>
          <p class="muted small">${esc(c.subtitle)}</p>
          <div class="flex between mt14">
            <span class="small muted">${c.doneCount}/${c.total} 节</span>
            <span class="tag ${c.doneCount === c.total ? 'green' : ''}">${c.doneCount === c.total ? '已完成' : '进行中'}</span>
          </div>
          <div class="progress mt8"><i style="width:${c.total ? c.doneCount / c.total * 100 : 0}%"></i></div>
        </div>`).join('')}
    </div>
  `, 'learn');
}

export async function coursePage({ id }) {
  const courses = await api('/learn/courses');
  const c = courses.find(x => x.id === Number(id));
  if (!c) return navigate('/learn');
  render(`
    <a href="#/learn" class="small">← 返回学习中心</a>
    <div class="page-title mt8">${esc(c.title)}</div>
    <div class="page-sub">${esc(c.subtitle)}</div>
    <div class="card">
      ${c.lessons.map((l, i) => `
        <div class="lesson-item ${l.done ? 'done' : ''}" onclick="location.hash='#/lesson/${l.id}'">
          <div class="st">${l.done ? '✓' : i + 1}</div>
          <div style="flex:1">
            <div style="font-weight:500">${esc(l.title)}</div>
            <div class="muted small">约 ${l.minutes} 分钟</div>
          </div>
          <span class="muted">›</span>
        </div>`).join('')}
    </div>
  `, 'learn');
}

export async function lessonPage({ id }) {
  const l = await api(`/learn/lessons/${id}`);
  const idx = l.siblings.findIndex(s => s.id === l.id);
  const prev = l.siblings[idx - 1], next = l.siblings[idx + 1];
  render(`
    <a href="#/learn/${l.course.id}" class="small">← ${esc(l.course.title)}</a>
    <div class="page-title mt8">${esc(l.title)}</div>
    <div class="page-sub">约 ${l.minutes} 分钟 · 第 ${idx + 1}/${l.siblings.length} 节</div>
    <div class="card md">${md(l.content)}</div>
    <div class="flex between wrap">
      <div>${prev ? `<button class="btn plain" onclick="location.hash='#/lesson/${prev.id}'">← 上一节</button>` : ''}</div>
      <div class="flex">
        ${l.done ? '<span class="tag green">✓ 已完成</span>' : `<button class="btn" id="btn-done">标记完成</button>`}
        ${next ? `<button class="btn ghost" onclick="location.hash='#/lesson/${next.id}'">下一节 →</button>` : ''}
      </div>
    </div>
  `, 'learn');
  document.getElementById('btn-done')?.addEventListener('click', async () => {
    await api(`/learn/lessons/${id}/complete`, { method: 'POST', body: {} });
    toast('已完成本节学习 ✓');
    next ? navigate(`/lesson/${next.id}`) : lessonPage({ id });
  });
}

/* ============ 话术百科 ============ */
let libTab = 'scripts', libCat = '', libQ = '';
export async function libraryPage() {
  const cats = await api('/library/categories');
  const body = `
    <div class="page-title">话术百科</div>
    <div class="page-sub">话术速查 · 资料检索 · 智能问答（资料库持续投喂成长）</div>
    <div class="tabs">
      <button data-tab="scripts" class="${libTab === 'scripts' ? 'active' : ''}">📖 话术库</button>
      <button data-tab="search" class="${libTab === 'search' ? 'active' : ''}">🔍 资料检索</button>
      <button data-tab="ask" class="${libTab === 'ask' ? 'active' : ''}">💬 智能问答</button>
    </div>
    <div id="lib-body"></div>`;
  render(body, 'library');
  document.querySelectorAll('.tabs button').forEach(b =>
    b.addEventListener('click', () => { libTab = b.dataset.tab; libraryPage(); }));

  const el = document.getElementById('lib-body');
  if (libTab === 'scripts') {
    el.innerHTML = `
      <div class="searchbar">
        <input class="input" id="lib-q" placeholder="搜话术：如 压力大 / 竞品 / 退费 / 拖拉…" value="${esc(libQ)}">
        <button class="btn" id="lib-go">搜索</button>
      </div>
      <div class="cat-chips">
        <button data-c="" class="${libCat === '' ? 'active' : ''}">全部</button>
        ${cats.map(c => `<button data-c="${esc(c.category)}" class="${libCat === c.category ? 'active' : ''}">${esc(c.category)}（${c.n}）</button>`).join('')}
      </div>
      <div id="script-list" class="grid c2"></div>`;
    const load = async () => {
      const list = await api(`/library/scripts?cat=${encodeURIComponent(libCat)}&q=${encodeURIComponent(libQ)}`);
      document.getElementById('script-list').innerHTML = list.length ? list.map(s => `
        <div class="card script-item" onclick="location.hash='#/script/${s.id}'">
          <span class="tag">${esc(s.category)}</span>
          <h3 class="mt8">${esc(s.title)}</h3>
          ${s.question ? `<div class="q">「${esc(s.question.slice(0, 60))}${s.question.length > 60 ? '…' : ''}」</div>` : ''}
        </div>`).join('') : '<div class="empty">没有匹配的话术，试试其他关键词</div>';
    };
    document.getElementById('lib-go').addEventListener('click', () => { libQ = document.getElementById('lib-q').value.trim(); load(); });
    document.getElementById('lib-q').addEventListener('keydown', e => { if (e.key === 'Enter') { libQ = e.target.value.trim(); load(); } });
    el.querySelectorAll('.cat-chips button').forEach(b =>
      b.addEventListener('click', () => { libCat = b.dataset.c; libraryPage(); }));
    await load();
  } else if (libTab === 'search') {
    el.innerHTML = `
      <div class="searchbar">
        <input class="input" id="s-q" placeholder="在全部投喂资料中检索：如 四轮跟进 / 三色分级 / 家长会…">
        <button class="btn" id="s-go">检索</button>
      </div>
      <div id="s-res"><div class="empty">输入关键词，在资料库全文检索</div></div>`;
    const doSearch = async () => {
      const q = document.getElementById('s-q').value.trim();
      if (!q) return;
      const res = await api(`/library/search?q=${encodeURIComponent(q)}`);
      document.getElementById('s-res').innerHTML = res.length ? res.map(r => `
        <div class="card script-item" onclick="location.hash='#/chunk/${r.id}'">
          <div class="flex between wrap"><h3>${esc(r.title)}</h3><span class="tag gray">${esc(r.category)}</span></div>
          <div class="muted small mt8">${esc(r.snippet)}</div>
          <div class="small mt8" style="color:var(--brand)">来源：${esc(r.resourceTitle)}</div>
        </div>`).join('') : '<div class="empty">未检索到相关内容</div>';
    };
    document.getElementById('s-go').addEventListener('click', doSearch);
    document.getElementById('s-q').addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });
  } else {
    el.innerHTML = `
      <div class="card">
        <p class="small muted mb8">像问带教师傅一样提问，系统从话术库与资料库中为你找答案。例如：「家长嫌贵怎么回」「续班周每天该做什么」「孩子抵触上课怎么沟通」</p>
        <div class="searchbar" style="margin-bottom:0">
          <input class="input" id="ask-q" placeholder="输入你的问题…">
          <button class="btn" id="ask-go">提问</button>
        </div>
      </div>
      <div id="ask-res"></div>`;
    const doAsk = async () => {
      const q = document.getElementById('ask-q').value.trim();
      if (!q) return;
      document.getElementById('ask-res').innerHTML = '<div class="empty">正在检索资料库…</div>';
      const res = await api('/library/ask', { body: { q } });
      let html = '';
      if (res.aiAnswer) html += `<div class="card"><h3>🤖 智能回答</h3><div class="md">${md(res.aiAnswer)}</div></div>`;
      if (res.scripts.length) html += `<div class="card"><h3>📖 匹配到的话术</h3>${res.scripts.map(s => `
        <div class="mt14"><div class="flex between wrap"><b>${esc(s.title)}</b><span class="tag">${esc(s.category)}</span></div>
        <div class="md mt8">${md(s.answer)}</div></div>`).join('<hr style="border:none;border-top:1px solid var(--line);margin:14px 0">')}</div>`;
      if (res.chunks.length) html += `<div class="card"><h3>📄 相关资料片段</h3>${res.chunks.map(c => `
        <div class="script-item mt8" onclick="location.hash='#/chunk/${c.id}'">
          <b class="small">${esc(c.title)}</b><span class="muted small">（${esc(c.resourceTitle)}）</span>
          <div class="muted small">${esc(c.snippet)}</div></div>`).join('')}</div>`;
      document.getElementById('ask-res').innerHTML = html || '<div class="empty">没找到相关内容。换个说法试试，或联系管理员补充资料。</div>';
    };
    document.getElementById('ask-go').addEventListener('click', doAsk);
    document.getElementById('ask-q').addEventListener('keydown', e => { if (e.key === 'Enter') doAsk(); });
  }
}

export async function scriptPage({ id }) {
  const s = await api(`/library/scripts/${id}`);
  render(`
    <a href="#/library" class="small">← 返回话术百科</a>
    <div class="mt8"><span class="tag">${esc(s.category)}</span></div>
    <div class="page-title mt8">${esc(s.title)}</div>
    ${s.question ? `<div class="card" style="background:#fffbeb"><b class="small">家长场景：</b><span class="small">${esc(s.question)}</span></div>` : ''}
    <div class="card md">${md(s.answer)}</div>
    ${s.source ? `<div class="muted small">出处：${esc(s.source)}</div>` : ''}
  `, 'library');
}

export async function chunkPage({ id }) {
  const c = await api(`/library/chunks/${id}`);
  render(`
    <a href="#/library" class="small">← 返回话术百科</a>
    <div class="page-title mt8">${esc(c.title || c.resource_title)}</div>
    <div class="page-sub">来源：${esc(c.resource_title)} · ${esc(c.category)}</div>
    <div class="card"><div class="file-detail">${esc(c.content)}</div></div>
  `, 'library');
}

/* ============ 情景陪练 ============ */
export async function practicePage() {
  const [scenarios, history] = await Promise.all([api('/practice/scenarios'), api('/practice/history')]);
  const diffTag = d => d >= 3 ? '<span class="tag red">困难</span>' : d === 2 ? '<span class="tag amber">中等</span>' : '<span class="tag green">入门</span>';
  render(`
    <div class="page-title">情景陪练</div>
    <div class="page-sub">系统扮演家长，你来应对 · 练完即时评分 + 逐条指导</div>
    <div class="grid c2">
      ${scenarios.map(s => `
        <div class="card scenario-card" onclick="window.__startPractice(${s.id})">
          <div class="diff">${diffTag(s.difficulty)}</div>
          <span class="tag gray">${esc(s.category)}</span>
          <h3 class="mt8">${esc(s.title)}</h3>
          <p class="muted small mt8">👤 ${esc(s.persona.slice(0, 42))}…</p>
          <p class="muted small">🎯 ${esc(s.goal)}</p>
          ${s.best !== null ? `<div class="mt8 small">历史最佳：<b style="color:var(--brand)">${s.best} 分</b></div>` : '<div class="mt8 small muted">尚未挑战</div>'}
        </div>`).join('')}
    </div>
    ${history.length ? `
    <div class="card">
      <h3>📜 最近陪练记录</h3>
      <div class="tbl-wrap"><table class="tbl">
        <tr><th>场景</th><th>得分</th><th>时间</th><th></th></tr>
        ${history.slice(0, 8).map(h => `<tr>
          <td>${esc(h.title)}</td>
          <td>${h.status === 'finished' ? `<b class="${scoreClass(h.total)}" style="color:${h.total >= 80 ? 'var(--ok)' : h.total >= 60 ? 'var(--warn)' : 'var(--bad)'}">${h.total}</b>` : '<span class="tag gray">未完成</span>'}</td>
          <td class="muted small">${fmtTime(h.created_at)}</td>
          <td><a href="#/practice/session/${h.id}">查看</a></td>
        </tr>`).join('')}
      </table></div>
    </div>` : ''}
  `, 'practice');
  window.__startPractice = async sid => {
    const data = await api('/practice/sessions', { body: { scenarioId: sid } });
    sessionStore = { ...data, transcript: [{ role: 'parent', text: data.parent }], lastEval: null, finished: false, result: null };
    navigate(`/practice/session/${data.sessionId}`);
  };
}

let sessionStore = null;
export async function practiceSessionPage({ id }) {
  // 若无进行中的本地会话（如刷新/查看历史），从服务器取回放
  if (!sessionStore || String(sessionStore.sessionId) !== String(id)) {
    const s = await api(`/practice/sessions/${id}`);
    if (s.status === 'finished') return renderPracticeResult(s);
    sessionStore = {
      sessionId: s.id, scenario: s.scenario,
      transcript: s.transcript, hint: '', turnIndex: s.transcript.filter(t => t.role === 'parent').length - 1,
      turnCount: 99, finished: false, lastEval: null,
    };
  }
  renderPracticeChat();
}

function renderPracticeChat() {
  const s = sessionStore;
  const chatHtml = s.transcript.map(t => {
    if (t.role === 'parent') return `<div class="bubble parent"><div class="who">👩 家长</div>${esc(t.text)}</div>`;
    let evalHtml = '';
    if (t.eval) {
      evalHtml = `<div class="eval-card">
        <span class="sc" style="color:${t.eval.score >= 80 ? 'var(--ok)' : t.eval.score >= 60 ? 'var(--warn)' : 'var(--bad)'}">本轮 ${t.eval.score} 分</span>
        ${t.eval.hits?.length ? `<span class="hit"> · 命中：${t.eval.hits.map(esc).join('、')}</span>` : ''}
        ${t.eval.redlines?.length ? `<div class="red">⚠️ 触碰红线：${t.eval.redlines.map(esc).join('、')}</div>` : ''}
      </div>`;
    }
    return `<div class="bubble teacher"><div class="who">🧑‍🏫 我</div>${esc(t.text)}</div>${evalHtml}`;
  }).join('');

  render(`
    <a href="#/practice" class="small">← 退出陪练</a>
    <div class="page-title mt8">${esc(s.scenario.title)}</div>
    <div class="card small" style="background:#f8fafc">
      <b>👤 家长人设：</b>${esc(s.scenario.persona)}<br>
      <b>📋 学员背景：</b>${esc(s.scenario.background)}<br>
      <b>🎯 沟通目标：</b>${esc(s.scenario.goal)}
    </div>
    <div class="chat">${chatHtml}</div>
    <div id="last-feedback"></div>
    ${!s.finished ? `
      ${s.hint ? `<div class="hintbox">💡 提示：${esc(s.hint)} <a href="javascript:void(0)" onclick="this.parentElement.remove()" style="float:right">收起</a></div>` : ''}
      <div class="replybox"><div class="inner">
        <textarea class="input" id="reply-text" placeholder="输入你对家长的回复…（像真实微信/电话沟通一样作答）"></textarea>
        <button class="btn" id="reply-send">发送</button>
      </div></div>` : ''}
  `, 'practice');

  const ta = document.getElementById('reply-text');
  ta?.focus();
  document.getElementById('reply-send')?.addEventListener('click', sendReply);
  ta?.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) sendReply(); });
  window.scrollTo(0, document.body.scrollHeight);
}

async function sendReply() {
  const ta = document.getElementById('reply-text');
  const text = ta.value.trim();
  if (!text) return toast('请输入回复内容', true);
  document.getElementById('reply-send').disabled = true;
  const s = sessionStore;
  try {
    const res = await api(`/practice/sessions/${s.sessionId}/reply`, { body: { text } });
    s.transcript.push({ role: 'teacher', text, eval: { score: res.evaluation.score, hits: res.evaluation.hits.map(h => h.label), redlines: res.evaluation.redlineHits.map(r => r.label) } });
    if (res.finished) {
      s.finished = true;
      const full = await api(`/practice/sessions/${s.sessionId}`);
      full.freshFeedback = res.result.feedback;
      renderPracticeResult(full, res.result);
    } else {
      s.transcript.push({ role: 'parent', text: res.parent });
      s.hint = res.hint;
      renderPracticeChat();
      if (res.evaluation.misses.length) {
        const fb = document.getElementById('last-feedback');
        if (fb) fb.innerHTML = `<div class="eval-card" style="margin-bottom:12px">
          <b>上一轮可补强：</b>${res.evaluation.misses.slice(0, 3).map(m => `<div class="miss mt8">· ${esc(m.label)}${m.tip ? `——${esc(m.tip)}` : ''}</div>`).join('')}
        </div>`;
      }
    }
  } catch (e) { toast(e.message, true); document.getElementById('reply-send').disabled = false; }
}

function renderPracticeResult(full, justFinished = null) {
  sessionStore = null;
  const total = full.total, dims = full.dims, names = full.dimNames || {};
  const fb = justFinished?.feedback || full.freshFeedback || '';
  render(`
    <a href="#/practice" class="small">← 返回陪练列表</a>
    <div class="card">
      <div class="score-hero">
        <div class="muted small mb8">${esc(full.scenario.title)} · 陪练成绩</div>
        <div class="num ${scoreClass(total)}">${total}</div>
        <div class="muted small mt8">${total >= 90 ? '优秀！已具备独立带班沟通水准' : total >= 75 ? '良好，框架成型，细节再打磨' : total >= 60 ? '合格边缘，回炉课程后再战' : '未达标，建议先完成对应课程学习'}</div>
      </div>
      <div class="radar-wrap">${radarSVG(dims, names)}</div>
      <div class="dims">
        ${Object.entries(dims).map(([k, v]) => `<div class="dim-item"><b style="color:${v >= 80 ? 'var(--ok)' : v >= 60 ? 'var(--warn)' : 'var(--bad)'}">${v}</b>${esc(names[k] || k)}</div>`).join('')}
      </div>
    </div>
    ${fb ? `<div class="card"><h3>👨‍🏫 教练点评</h3><div class="feedback-box">${esc(fb)}</div></div>` : ''}
    ${full.references?.length ? `<div class="card"><h3>📖 各轮参考话术（对照复盘）</h3>
      ${full.references.map((r, i) => `<div class="mt14"><b class="small">第 ${i + 1} 轮参考：</b><div class="md small">${md(r)}</div></div>`).join('')}
    </div>` : ''}
    <div class="card"><h3>💬 完整对话回放</h3><div class="chat">
      ${full.transcript.map(t => t.role === 'parent'
        ? `<div class="bubble parent"><div class="who">👩 家长</div>${esc(t.text)}</div>`
        : `<div class="bubble teacher"><div class="who">🧑‍🏫 我${t.eval ? `（${t.eval.score}分）` : ''}</div>${esc(t.text)}</div>`).join('')}
    </div></div>
    <div class="flex">
      <button class="btn" onclick="location.hash='#/practice'">再练一个场景</button>
      <button class="btn ghost" onclick="location.hash='#/profile'">查看成长档案</button>
    </div>
  `, 'practice');
  window.scrollTo(0, 0);
}

/* ============ 考核中心 ============ */
export async function examsPage() {
  const data = await api('/exams');
  const typeTag = t => t === 'final' ? '<span class="tag red">转正考核</span>' : t === 'stage' ? '<span class="tag amber">阶段考核</span>' : '<span class="tag">专项考核</span>';
  render(`
    <div class="page-title">考核中心</div>
    <div class="page-sub">阶段考核与转正考核 · 客观题即时出分，主观题由培训师复核</div>
    ${data.exams.map(e => {
      const done = e.myAttempts.filter(a => a.status !== 'ongoing');
      const best = done.length ? Math.max(...done.map(a => a.finalScore ?? a.autoScore)) : null;
      return `<div class="card">
        <div class="flex between wrap">
          <div style="flex:1;min-width:220px">
            ${typeTag(e.etype)}
            <h3 class="mt8">${esc(e.title)}</h3>
            <p class="muted small">${esc(e.description)}</p>
            <div class="exam-meta">
              <span>📄 ${e.questionCount} 题</span><span>⏱ ${e.minutes} 分钟</span><span>✅ ${e.passScore} 分及格</span>
            </div>
          </div>
          <div class="right">
            ${best !== null ? `<div class="small muted">最好成绩</div><div style="font-size:24px;font-weight:800;color:${best >= e.passScore ? 'var(--ok)' : 'var(--bad)'}">${best}</div>` : ''}
            <button class="btn mt8" onclick="window.__startExam(${e.id})">${done.length ? '再次挑战' : '开始考试'}</button>
          </div>
        </div>
        ${done.length ? `<div class="mt8 small muted">历史记录：${done.map(a => `<a href="#/exam/result/${a.id}">${a.finalScore != null ? a.finalScore + '分' : (a.status === 'submitted' ? '待复核' : a.autoScore + '分')}</a>`).join(' · ')}</div>` : ''}
      </div>`;
    }).join('')}
  `, 'exams');
  window.__startExam = async eid => {
    const { attemptId } = await api(`/exams/${eid}/start`, { method: 'POST', body: {} });
    navigate(`/exam/take/${attemptId}`);
  };
}

let examTimer = null;
export async function examTakePage({ id }) {
  clearInterval(examTimer);
  const data = await api(`/exams/attempts/${id}`);
  if (data.status !== 'ongoing') return navigate(`/exam/result/${id}`);
  const answers = {};
  const qHtml = data.questions.map((q, qi) => {
    const typeName = { single: '单选', multi: '多选', judge: '判断', text: '话术撰写', scene: '情景应答' }[q.qtype];
    if (['single', 'judge'].includes(q.qtype)) {
      const opts = q.qtype === 'judge' ? ['对', '错'] : q.options;
      return `<div class="card q-block" data-q="${q.id}">
        <div class="stem">${qi + 1}. 【${typeName}】${esc(q.stem)} <span class="pts">（${q.points}分）</span></div>
        ${opts.map((o, i) => {
          const val = q.qtype === 'judge' ? o : String.fromCharCode(65 + i);
          return `<div class="opt" data-q="${q.id}" data-v="${esc(val)}" data-mode="single"><span class="ol">${q.qtype === 'judge' ? '' : val + '.'}</span><span>${esc(o)}</span></div>`;
        }).join('')}
      </div>`;
    }
    if (q.qtype === 'multi') {
      return `<div class="card q-block" data-q="${q.id}">
        <div class="stem">${qi + 1}. 【多选】${esc(q.stem)} <span class="pts">（${q.points}分）</span></div>
        ${q.options.map((o, i) => `<div class="opt" data-q="${q.id}" data-v="${String.fromCharCode(65 + i)}" data-mode="multi"><span class="ol">${String.fromCharCode(65 + i)}.</span><span>${esc(o)}</span></div>`).join('')}
      </div>`;
    }
    return `<div class="card q-block" data-q="${q.id}">
      <div class="stem">${qi + 1}. 【${typeName}】${esc(q.stem)} <span class="pts">（${q.points}分）</span></div>
      <textarea class="input" rows="7" placeholder="在此撰写你的完整话术…" data-text-q="${q.id}"></textarea>
      <div class="muted small mt8">提示：按真实沟通场景完整作答；系统按要点自动初评，培训师将复核给出最终分。</div>
    </div>`;
  }).join('');

  render(`
    <div class="flex between wrap">
      <div>
        <div class="page-title">${esc(data.exam.title)}</div>
        <div class="page-sub">共 ${data.questions.length} 题 / ${data.totalPoints} 分 · ${data.exam.passScore} 分及格</div>
      </div>
      <div class="card" style="padding:10px 18px;margin:0"><span class="muted small">剩余时间</span> <span class="timer" id="timer">--:--</span></div>
    </div>
    ${qHtml}
    <button class="btn block" id="submit-exam" style="padding:14px">交 卷</button>
    <div class="muted small mt8" style="text-align:center">交卷后客观题立即出分；含主观题的试卷由培训师复核后出最终成绩</div>
  `, 'exams');

  document.querySelectorAll('.opt').forEach(o => o.addEventListener('click', () => {
    const qid = o.dataset.q, v = o.dataset.v;
    if (o.dataset.mode === 'single') {
      document.querySelectorAll(`.opt[data-q="${qid}"]`).forEach(x => x.classList.remove('sel'));
      o.classList.add('sel');
      answers[qid] = v;
    } else {
      o.classList.toggle('sel');
      const sels = [...document.querySelectorAll(`.opt[data-q="${qid}"].sel`)].map(x => x.dataset.v);
      answers[qid] = sels.join(',');
    }
  }));

  // 计时器
  const started = new Date(data.startedAt.replace(' ', 'T')).getTime();
  const deadline = started + data.exam.minutes * 60000;
  const tick = () => {
    const left = Math.max(0, deadline - Date.now());
    const m = Math.floor(left / 60000), s = Math.floor(left % 60000 / 1000);
    const el = document.getElementById('timer');
    if (el) el.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    if (left <= 0) { clearInterval(examTimer); doSubmit(true); }
  };
  examTimer = setInterval(tick, 1000); tick();

  const doSubmit = async (auto = false) => {
    document.querySelectorAll('[data-text-q]').forEach(t => { if (t.value.trim()) answers[t.dataset.textQ] = t.value.trim(); });
    const unanswered = data.questions.filter(q => !answers[q.id]).length;
    if (!auto && unanswered > 0 && !confirm(`还有 ${unanswered} 题未作答，确定交卷吗？`)) return;
    clearInterval(examTimer);
    const res = await api(`/exams/attempts/${id}/submit`, { method: 'POST', body: { answers } });
    toast(auto ? '时间到，已自动交卷' : '交卷成功');
    navigate(`/exam/result/${id}`);
  };
  document.getElementById('submit-exam').addEventListener('click', () => doSubmit(false));
}

export async function examResultPage({ id }) {
  clearInterval(examTimer);
  const d = await api(`/exams/attempts/${id}`);
  if (d.status === 'ongoing') return navigate(`/exam/take/${id}`);
  const score = d.finalScore ?? d.autoScore;
  const passed = d.finalScore != null ? d.finalScore >= d.exam.passScore : null;
  render(`
    <a href="#/exams" class="small">← 返回考核中心</a>
    <div class="card">
      <div class="score-hero">
        <div class="muted small mb8">${esc(d.exam.title)}</div>
        <div class="num ${scoreClass(score)}">${score}</div>
        <div class="mt8">
          ${d.status === 'submitted'
            ? '<span class="tag amber">主观题待培训师复核，当前为系统初评分</span>'
            : passed ? '<span class="tag green">✓ 通过</span>' : `<span class="tag red">未达 ${d.exam.passScore} 分及格线</span>`}
        </div>
        ${d.reviewComment ? `<div class="feedback-box mt14" style="text-align:left">👨‍🏫 培训师评语：${esc(d.reviewComment)}</div>` : ''}
      </div>
    </div>
    <div class="card">
      <h3>逐题回顾</h3>
      ${d.detail.map((x, i) => {
        const cls = x.needsReview && d.status === 'submitted' ? 'pend' : (x.correct === false ? 'no' : 'ok');
        return `<div class="result-q ${cls}">
          <div class="stem small"><b>${i + 1}.</b> ${esc(x.stem)}</div>
          <div class="ans-line">我的答案：<b>${esc(String(x.answer || '（未作答）')).slice(0, 400)}</b></div>
          ${x.correctAnswer !== undefined ? `<div class="ans-line">正确答案：<b style="color:var(--ok)">${esc(x.correctAnswer)}</b> · 得分 ${x.got}/${x.points}</div>` : `
            <div class="ans-line">得分：<b>${x.got}</b>/${x.points} ${x.needsReview && d.status === 'submitted' ? '<span class="tag amber">待复核</span>' : ''}</div>
            ${x.hits?.length ? `<div class="ans-line small" style="color:var(--ok)">✓ 命中要点：${x.hits.map(esc).join('、')}</div>` : ''}
            ${x.misses?.length ? `<div class="ans-line small" style="color:var(--warn)">△ 缺失要点：${x.misses.map(m => esc(m.label)).join('、')}</div>` : ''}
            ${x.redlines?.length ? `<div class="ans-line small" style="color:var(--bad)">⚠️ 红线：${x.redlines.map(esc).join('、')}</div>` : ''}`}
          ${x.analysis ? `<div class="analysis">📘 解析：${esc(x.analysis)}</div>` : ''}
        </div>`;
      }).join('')}
    </div>
  `, 'exams');
}

/* ============ 成长档案 ============ */
export async function profilePage(params, userIdOverride = null) {
  const p = userIdOverride ? await api(`/admin/users/${userIdOverride}/profile`) : await api('/profile');
  const backLink = userIdOverride ? '<a href="#/admin" class="small">← 返回管理台</a>' : '';
  render(`
    ${backLink}
    <div class="page-title mt8">${esc(p.user.name)} 的成长档案</div>
    <div class="page-sub">账号 ${esc(p.user.username)} · ${esc(p.user.stage)} · 入职 ${fmtTime(p.user.created_at).slice(0, 10)}</div>
    <div class="grid c3">
      <div class="card stat-card"><b>${p.learning.doneLessons}/${p.learning.totalLessons}</b><span>课程完成</span></div>
      <div class="card stat-card"><b>${p.practice.count}</b><span>陪练次数 · 均分 ${p.practice.avg || '-'}</span></div>
      <div class="card stat-card"><b>${p.exams.length}</b><span>考核完成次数</span></div>
    </div>
    <div class="grid c2">
      <div class="card">
        <h3>📚 各阶段学习进度</h3>
        ${p.learning.courses.map(c => `
          <div class="mt8 small flex between"><span>${esc(c.title.split('：')[0])}</span><span class="muted">${c.done}/${c.total}</span></div>
          <div class="progress mt8"><i style="width:${c.total ? c.done / c.total * 100 : 0}%"></i></div>`).join('')}
      </div>
      <div class="card">
        <h3>🎯 沟通能力五维画像</h3>
        ${Object.keys(p.practice.dims).length >= 3
          ? `<div class="radar-wrap">${radarSVG(p.practice.dims, p.practice.dimNames)}</div>`
          : '<div class="empty">完成陪练后生成能力画像</div>'}
      </div>
    </div>
    ${p.suggestions.length ? `<div class="card"><h3>💡 提升建议</h3>
      ${p.suggestions.map(s => `<div class="mt8 small">· <b>${esc(s.dim)}</b>：${esc(s.advice)}</div>`).join('')}</div>` : ''}
    <div class="card">
      <h3>📝 考核记录</h3>
      ${p.exams.length ? `<div class="tbl-wrap"><table class="tbl">
        <tr><th>考核</th><th>成绩</th><th>结果</th><th>时间</th></tr>
        ${p.exams.map(e => `<tr>
          <td>${esc(e.title)}</td>
          <td><b>${e.score}</b>${e.status === 'submitted' ? ' <span class="tag amber">待复核</span>' : ''}</td>
          <td>${e.passed === null ? '—' : e.passed ? '<span class="tag green">通过</span>' : '<span class="tag red">未通过</span>'}</td>
          <td class="muted small">${fmtTime(e.at || '')}</td>
        </tr>`).join('')}
      </table></div>` : '<div class="empty">暂无考核记录</div>'}
    </div>
    <div class="card">
      <h3>🎭 陪练记录</h3>
      ${p.practice.recent.length ? `<div class="tbl-wrap"><table class="tbl">
        <tr><th>场景</th><th>得分</th><th>时间</th></tr>
        ${p.practice.recent.map(r => `<tr><td>${esc(r.title)}</td><td><b>${r.total}</b></td><td class="muted small">${fmtTime(r.at)}</td></tr>`).join('')}
      </table></div>` : '<div class="empty">暂无陪练记录</div>'}
    </div>
  `, userIdOverride ? 'admin' : 'profile');
}
