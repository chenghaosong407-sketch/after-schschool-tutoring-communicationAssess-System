// 资料投喂：解析 docx / xlsx / md / txt / csv → 文本 → 切片入库
import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { db } from './db.js';
import { chunkText } from './search.js';

export async function extractText(filePath, originalName) {
  const ext = path.extname(originalName || filePath).toLowerCase();
  if (ext === '.docx') {
    const { value } = await mammoth.extractRawText({ path: filePath });
    return value;
  }
  if (ext === '.xlsx' || ext === '.xls') {
    const wb = XLSX.readFile(filePath);
    const parts = [];
    for (const name of wb.SheetNames) {
      const csv = XLSX.utils.sheet_to_csv(wb.Sheets[name]);
      if (csv.trim()) parts.push(`【工作表：${name}】\n${csv}`);
    }
    return parts.join('\n\n');
  }
  // md / txt / csv 直接读取
  return fs.readFileSync(filePath, 'utf-8');
}

export function saveResource({ title, category = '未分类', filename = '', content, createdBy = 0 }) {
  const info = db.prepare(
    'INSERT INTO resources (title, category, filename, content, created_by) VALUES (?,?,?,?,?)'
  ).run(title, category, filename, content, createdBy);
  const resourceId = Number(info.lastInsertRowid);
  const chunks = chunkText(content);
  const ins = db.prepare('INSERT INTO chunks (resource_id, title, content) VALUES (?,?,?)');
  for (const c of chunks) ins.run(resourceId, c.title || title, c.content);
  return { resourceId, chunkCount: chunks.length };
}

export function deleteResource(id) {
  db.prepare('DELETE FROM chunks WHERE resource_id = ?').run(id);
  db.prepare('DELETE FROM resources WHERE id = ?').run(id);
}
