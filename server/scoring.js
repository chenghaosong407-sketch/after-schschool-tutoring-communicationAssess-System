// 规则评分引擎：关键点命中 + 红线检测 + 维度归集
// 关键点 keypoint: { label, keys:[同义关键词], dim, weight, tip }
// 红线 redline:   { label, keys:[触发词], penalty }
// 维度 dim: empathy 共情承接 | data 数据支撑 | solution 方案落地 | value 价值引导 | norm 专业规范

export const DIMENSIONS = {
  empathy:  '共情与情绪承接',
  data:     '数据与专业支撑',
  solution: '方案与落地建议',
  value:    '长期价值与续班引导',
  norm:     '表达规范与红线',
};

// 全局红线（各场景可追加）：贬低机构/同事、攻击孩子、过度承诺、硬性施压
export const GLOBAL_REDLINES = [
  { label: '贬低机构或同事', keys: ['我们机构不行', '我们老师不行', '机构确实差', '我也觉得我们不好'], penalty: 15 },
  { label: '贬低竞品/攻击对手', keys: ['都是骗人', '骗子机构', '他们很垃圾', '那家很差劲', '割韭菜'], penalty: 10 },
  { label: '否定攻击孩子', keys: ['孩子太笨', '没救了', '教不会', '朽木', '孩子很差'], penalty: 15 },
  { label: '过度承诺', keys: ['保证提高', '保证考上', '包过', '一定能考上', '肯定能提', '百分百提分'], penalty: 10 },
  { label: '硬性施压逼单', keys: ['必须今天交', '今天不交就', '再不交钱', '不续就别来', '错过就没了'], penalty: 10 },
];

function normalize(text) {
  return (text || '').replace(/\s+/g, '').toLowerCase();
}

// 对一段回复文本按关键点评估
export function evalText(text, keypoints = [], redlines = [], opts = {}) {
  const t = normalize(text);
  const hits = [], misses = [];
  let gotWeight = 0, totalWeight = 0;
  for (const kp of keypoints) {
    const w = kp.weight || 1;
    totalWeight += w;
    const matched = (kp.keys || []).some(k => t.includes(normalize(k)));
    if (matched) { gotWeight += w; hits.push({ label: kp.label, dim: kp.dim }); }
    else misses.push({ label: kp.label, dim: kp.dim, tip: kp.tip || '' });
  }
  const allRedlines = [...GLOBAL_REDLINES, ...(redlines || [])];
  const redlineHits = [];
  let penalty = 0;
  for (const rl of allRedlines) {
    if ((rl.keys || []).some(k => t.includes(normalize(k)))) {
      redlineHits.push({ label: rl.label, penalty: rl.penalty });
      penalty += rl.penalty;
    }
  }
  let base = totalWeight > 0 ? (gotWeight / totalWeight) * 100 : 100;
  // 过短回复（应付式回答）扣分
  const minLen = opts.minLen || 15;
  if ((text || '').replace(/\s/g, '').length < minLen) base = Math.min(base, 30);
  const score = Math.max(0, Math.round(base - penalty));

  // 维度分：该维度关键点命中率
  const dimScores = {};
  for (const dim of Object.keys(DIMENSIONS)) {
    const kps = keypoints.filter(k => k.dim === dim);
    if (kps.length === 0) continue;
    const tot = kps.reduce((s, k) => s + (k.weight || 1), 0);
    const got = kps.filter(k => hits.some(h => h.label === k.label))
                   .reduce((s, k) => s + (k.weight || 1), 0);
    dimScores[dim] = Math.round((got / tot) * 100);
  }
  if (redlineHits.length) dimScores.norm = Math.max(0, (dimScores.norm ?? 100) - penalty * 2);

  return { score, hits, misses, redlineHits, dimScores };
}

// 客观题判分
export function gradeObjective(q, answer) {
  const a = String(answer ?? '').trim();
  if (!a) return { correct: false, got: 0 };
  let correct = false;
  if (q.qtype === 'multi') {
    const norm = s => s.split(/[,，、\s]+/).filter(Boolean).sort().join(',');
    correct = norm(a.toUpperCase()) === norm(q.answer.toUpperCase());
  } else {
    correct = a.toUpperCase() === q.answer.toUpperCase();
  }
  return { correct, got: correct ? q.points : 0 };
}

// 主观题（text / scene）按 rubric 判分
export function gradeSubjective(q, answer) {
  let rubric = {};
  try { rubric = JSON.parse(q.rubric || '{}'); } catch { rubric = {}; }
  const ev = evalText(answer || '', rubric.keypoints || [], rubric.redlines || [], { minLen: rubric.minLen || 30 });
  const got = Math.round((ev.score / 100) * q.points * 10) / 10;
  return { ...ev, got };
}

// 汇总一次陪练的总分与维度分
export function aggregateSession(turnEvals) {
  if (!turnEvals.length) return { total: 0, dims: {} };
  const total = Math.round(turnEvals.reduce((s, e) => s + e.score, 0) / turnEvals.length);
  const dims = {};
  for (const dim of Object.keys(DIMENSIONS)) {
    const vals = turnEvals.map(e => e.dimScores[dim]).filter(v => v !== undefined);
    if (vals.length) dims[dim] = Math.round(vals.reduce((s, v) => s + v, 0) / vals.length);
  }
  return { total, dims };
}

// 评语生成（规则版指导反馈）
export function buildFeedback(total, dims, misses, redlineHits) {
  const lines = [];
  if (total >= 90) lines.push('整体表现优秀，话术结构完整、要点覆盖到位，已具备独立带班沟通的水准。');
  else if (total >= 75) lines.push('整体表现良好，沟通框架基本成型，个别关键动作还需强化。');
  else if (total >= 60) lines.push('基本合格，但关键要点遗漏较多，建议回到学习中心对应章节复习后再次练习。');
  else lines.push('本次表现距离标准还有明显差距，请先完成对应课程学习，再回来重新挑战。');

  const dimNames = { empathy: '共情承接', data: '数据支撑', solution: '方案落地', value: '价值引导', norm: '表达规范' };
  const weak = Object.entries(dims).filter(([, v]) => v < 60).map(([k]) => dimNames[k]);
  if (weak.length) lines.push(`薄弱维度：${weak.join('、')}。`);
  if (redlineHits?.length) lines.push(`⚠️ 触碰沟通红线：${[...new Set(redlineHits.map(r => r.label))].join('、')}，此类表达在真实沟通中是硬伤，务必杜绝。`);
  const tipList = (misses || []).filter(m => m.tip).slice(0, 5);
  if (tipList.length) {
    lines.push('改进建议：');
    for (const m of tipList) lines.push(`· ${m.label}：${m.tip}`);
  }
  return lines.join('\n');
}
