// AI 能力抽象层 —— 默认规则版，可在【管理台 · 系统设置】中填入大模型密钥后无缝升级。
//
// 配置优先级：数据库设置（管理台可视化填写） > 环境变量 > 默认值。
// 相关设置键：ai_provider(rule|anthropic) / ai_api_key / ai_model / ai_base_url
// 升级后自动生效（调用失败自动回退规则版）：
//   1) parentReply    —— 陪练中家长的动态回复（更真实的对话体验）
//   2) enhanceFeedback —— 对话/主观题的智能评语与指导
//   3) answerQuestion  —— 基于资料库（RAG）的智能问答
//
// 资料投喂已按"切片入库"设计，切片即为未来 RAG 的检索单元，无需改动数据结构。
import { getSetting } from './db.js';

// 运行时读取配置（每次调用都读，改设置后立即生效，无需重启）
export function aiConfig() {
  return {
    provider: getSetting('ai_provider', process.env.AI_PROVIDER || 'rule'),
    apiKey: getSetting('ai_api_key', process.env.ANTHROPIC_API_KEY || ''),
    model: getSetting('ai_model', process.env.AI_MODEL || 'claude-sonnet-5'),
    baseUrl: (getSetting('ai_base_url', process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com') || '').replace(/\/+$/, ''),
  };
}

export function aiEnabled() {
  const c = aiConfig();
  return c.provider === 'anthropic' && !!c.apiKey;
}

async function callClaude(system, userText, maxTokens = 600) {
  const c = aiConfig();
  const resp = await fetch(`${c.baseUrl}/v1/messages`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': c.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: c.model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: userText }],
    }),
  });
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    throw new Error(`Claude API ${resp.status} ${detail.slice(0, 200)}`);
  }
  const data = await resp.json();
  return data.content?.[0]?.text || '';
}

// 测试连接：供管理台"测试"按钮调用，返回 {ok, message}
export async function testConnection() {
  const c = aiConfig();
  if (c.provider !== 'anthropic') return { ok: false, message: '当前为规则版（未启用大模型）' };
  if (!c.apiKey) return { ok: false, message: '未填写 API 密钥' };
  try {
    const txt = await callClaude('你是连接测试助手。', '请只回复两个字：正常', 20);
    return { ok: true, message: `连接成功，模型 ${c.model} 已就绪（返回：${txt.trim().slice(0, 20)}）` };
  } catch (e) {
    return { ok: false, message: '连接失败：' + e.message };
  }
}

// 陪练：让大模型扮演家长，基于剧本人设 + 对话历史生成下一句（规则版返回 null，走剧本）
export async function parentReply({ persona, background, history }) {
  if (!aiEnabled()) return null;
  try {
    const system = `你在教培机构的教师陪练系统中扮演一位家长。人设：${persona}。孩子情况：${background}。请自然、口语化地回应老师，保持家长立场与情绪，每次不超过80字。`;
    const dialog = history.map(h => `${h.role === 'teacher' ? '老师' : '家长'}：${h.text}`).join('\n');
    return await callClaude(system, dialog + '\n（请给出家长的下一句话）', 200);
  } catch { return null; }
}

// 智能评语增强（规则版返回 null，走 buildFeedback）
export async function enhanceFeedback({ transcript, ruleFeedback }) {
  if (!aiEnabled()) return null;
  try {
    const system = '你是教培机构资深培训师，请针对新教师与家长的模拟沟通给出简洁、可执行的点评与改进建议（200字内），语气专业友善。';
    return await callClaude(system, `对话记录：\n${transcript}\n\n规则引擎初评：\n${ruleFeedback}`, 400);
  } catch { return null; }
}

// 智能问答增强：将检索到的资料交给大模型归纳作答（规则版返回 null，直接展示检索结果）
export async function answerQuestion({ question, contexts }) {
  if (!aiEnabled()) return null;
  try {
    const system = '你是教培机构课后服务与续班沟通专家。请仅依据提供的内部资料回答老师的问题，给出可直接使用的话术建议；资料中没有的内容不要编造。';
    const ctx = contexts.map((c, i) => `【资料${i + 1}】${c.title}\n${c.content}`).join('\n\n');
    return await callClaude(system, `内部资料：\n${ctx}\n\n老师的问题：${question}`, 800);
  } catch { return null; }
}
