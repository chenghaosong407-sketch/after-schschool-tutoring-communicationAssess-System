// 中文检索引擎（规则版）：二元组重合度打分，无需分词库
// 将来接入大模型后，可在 ai.js 中替换为向量检索 + RAG

function bigrams(text) {
  const t = (text || '').replace(/[\s\p{P}]+/gu, '');
  const grams = new Set();
  for (let i = 0; i < t.length - 1; i++) grams.add(t.slice(i, i + 2));
  if (t.length === 1) grams.add(t);
  return grams;
}

export function scoreMatch(query, title, content) {
  const qGrams = bigrams(query);
  if (qGrams.size === 0) return 0;
  let score = 0;
  const titleN = (title || '');
  const contentN = (content || '');
  for (const g of qGrams) {
    if (titleN.includes(g)) score += 6;
    // 内容中出现次数（封顶，避免长文霸榜）
    let idx = 0, cnt = 0;
    while (cnt < 5 && (idx = contentN.indexOf(g, idx)) !== -1) { cnt++; idx += 1; }
    score += cnt;
  }
  // 完整词直接命中加权
  if (query.length >= 2) {
    if (titleN.includes(query)) score += 30;
    if (contentN.includes(query)) score += 12;
  }
  return score;
}

export function makeSnippet(content, query, len = 120) {
  const idx = content.indexOf(query);
  let start = 0;
  if (idx > -1) start = Math.max(0, idx - 30);
  else {
    // 找第一个二元组命中处
    for (const g of bigrams(query)) {
      const i = content.indexOf(g);
      if (i > -1) { start = Math.max(0, i - 30); break; }
    }
  }
  const snip = content.slice(start, start + len).replace(/\n+/g, ' ');
  return (start > 0 ? '…' : '') + snip + (start + len < content.length ? '…' : '');
}

// 资料切片：按标题/编号行切分，过长再按段落切
export function chunkText(text, maxLen = 1000) {
  const lines = (text || '').split(/\r?\n/);
  const isHeading = l => /^(#{1,4}\s|第[一二三四五六七八九十百]+[编部分章节篇]|[一二三四五六七八九十]+[、.]|\d+[、.]\s*[^\d]|（[一二三四五六七八九十]+）|\d+\.\d+\s)/.test(l.trim()) && l.trim().length < 60;
  const sections = [];
  let curTitle = '', buf = [];
  const flush = () => {
    const body = buf.join('\n').trim();
    if (body) sections.push({ title: curTitle, content: body });
    buf = [];
  };
  for (const line of lines) {
    if (isHeading(line)) { flush(); curTitle = line.trim().replace(/^#+\s*/, ''); }
    else buf.push(line);
  }
  flush();
  // 二次切分过长的段
  const chunks = [];
  for (const s of sections) {
    if (s.content.length <= maxLen) { chunks.push(s); continue; }
    const paras = s.content.split(/\n\n+/);
    let acc = '';
    for (const p of paras) {
      if ((acc + p).length > maxLen && acc) { chunks.push({ title: s.title, content: acc.trim() }); acc = ''; }
      acc += p + '\n\n';
    }
    if (acc.trim()) chunks.push({ title: s.title, content: acc.trim() });
  }
  return chunks.filter(c => c.content.length > 20);
}
