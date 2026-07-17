// AI 能力抽象层 —— 当前为规则版（AI_PROVIDER=rule），预留大模型升级窗口。
//
// 升级方式：设置环境变量
//   AI_PROVIDER=anthropic
//   ANTHROPIC_API_KEY=sk-ant-xxxx
// 之后以下三个能力将自动切换为大模型实现（失败时自动回退规则版）：
//   1) parentReply  —— 陪练中家长的动态回复（更真实的对话体验）
//   2) enhanceFeedback —— 对话/主观题的智能评语与指导
//   3) answerQuestion  —— 基于资料库（RAG）的智能问答
//
// 资料投喂已按"切片入库"设计，切片即为未来 RAG 的检索单元，无需改动数据结构。

const PROVIDER = process.env.AI_PROVIDER || 'rule';
const API_KEY = process.env.ANTHROPIC_API_KEY || '';
const MODEL = process.env.AI_MODEL || 'claude-sonnet-5';

export function aiEnabled() {
  return PROVIDER === 'anthropic' && !!API_KEY;
}

async function callClaude(system, userText, maxTokens = 600) {
  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: userText }],
    }),
  });
  if (!resp.ok) throw new Error(`Claude API ${resp.status}`);
  const data = await resp.json();
  return data.content?.[0]?.text || '';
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
