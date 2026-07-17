// 核心工具：API 封装、渲染助手、路由
export const state = { user: null };

export async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    headers: opts.body instanceof FormData ? {} : { 'content-type': 'application/json' },
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    body: opts.body instanceof FormData ? opts.body : opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401 && !path.startsWith('/auth/login')) {
    state.user = null;
    if (location.hash !== '#/login') { location.hash = '#/login'; }
    const d = await res.json().catch(() => ({}));
    throw new Error(d.error || '登录已过期，请重新登录');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `请求失败(${res.status})`);
  return data;
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function md(text) {
  try { return marked.parse(String(text || ''), { breaks: true }); }
  catch { return `<p>${esc(text)}</p>`; }
}

let toastTimer;
export function toast(msg, isErr = false) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = msg;
  el.className = 'show' + (isErr ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, 2600);
}

export function modal(html) {
  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.innerHTML = `<div class="modal">${html}</div>`;
  mask.addEventListener('click', e => { if (e.target === mask) mask.remove(); });
  document.body.appendChild(mask);
  return mask;
}

export function scoreClass(n) { return n >= 80 ? 'good' : n >= 60 ? 'mid' : 'low'; }
export function fmtTime(s) { return (s || '').slice(0, 16); }

// 五维雷达图（SVG）
export function radarSVG(dims, dimNames, size = 230) {
  const keys = Object.keys(dimNames).filter(k => dims[k] !== undefined);
  if (keys.length < 3) return '';
  const cx = size / 2, cy = size / 2, r = size / 2 - 34;
  const angle = i => -Math.PI / 2 + (2 * Math.PI * i) / keys.length;
  const pt = (i, ratio) => [cx + r * ratio * Math.cos(angle(i)), cy + r * ratio * Math.sin(angle(i))];
  const ring = ratio => keys.map((_, i) => pt(i, ratio).join(',')).join(' ');
  const dataPoly = keys.map((k, i) => pt(i, Math.max(0.04, (dims[k] || 0) / 100)).join(',')).join(' ');
  const labels = keys.map((k, i) => {
    const [x, y] = pt(i, 1.22);
    return `<text x="${x}" y="${y}" font-size="11" fill="#64748b" text-anchor="middle" dominant-baseline="middle">${esc(dimNames[k].slice(0, 5))}</text>
      <text x="${x}" y="${y + 13}" font-size="10.5" fill="#4f46e5" font-weight="700" text-anchor="middle">${dims[k]}</text>`;
  }).join('');
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    ${[0.25, 0.5, 0.75, 1].map(rr => `<polygon points="${ring(rr)}" fill="none" stroke="#e2e8f0"/>`).join('')}
    ${keys.map((_, i) => { const [x, y] = pt(i, 1); return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="#e2e8f0"/>`; }).join('')}
    <polygon points="${dataPoly}" fill="rgba(79,70,229,.22)" stroke="#4f46e5" stroke-width="2"/>
    ${labels}
  </svg>`;
}

/* ------- 路由 ------- */
const routes = [];
export function route(pattern, handler) { routes.push({ pattern, handler }); }
export function navigate(hash) { location.hash = hash; }

export async function dispatch() {
  const hash = location.hash.slice(1) || '/';
  for (const { pattern, handler } of routes) {
    const keys = [];
    const rx = new RegExp('^' + pattern.replace(/:[^/]+/g, m => { keys.push(m.slice(1)); return '([^/]+)'; }) + '$');
    const m = hash.match(rx);
    if (m) {
      const params = {};
      keys.forEach((k, i) => params[k] = decodeURIComponent(m[i + 1]));
      try { await handler(params); } catch (e) { toast(e.message, true); }
      return;
    }
  }
  navigate('/');
}
