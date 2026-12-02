#!/usr/bin/env node
/**
 * v1.78 用户可见文案守卫：
 *  - 禁止再出现「快照」（备份域「启动前快照 / 备份快照」除外）；
 *  - 禁止在页面/接口回执中出现「父级」（代码注释与 console 日志除外）。
 * 用法：node scripts/qa-wording.mjs
 *
 * 规则：
 *  1. 注释行（// * /* <!--）与 console.* 日志不算用户可见文案；
 *  2. 「快照」额外放行「启动前」「备份快照」；
 *  3. 「父级」无白名单，只允许出现在注释/日志中；
 *  4. 任一违规以退出码 1 失败。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = ['public/index.html', 'public/login.html', 'server.js'];
const RULES = [
  { word: '快照', extraAllowed: (line) => /启动前|备份快照/.test(line), hits: 0, violations: [] },
  { word: '父级', extraAllowed: () => false, hits: 0, violations: [] },
];
const isTechnical = (line) => /^\s*(\/\/|\*|\/\*|<!--)/.test(line)
  || /console\.(log|warn|error|info)\(/.test(line);

for (const rel of files) {
  const full = path.join(root, rel);
  const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const rule of RULES) {
      if (line.indexOf(rule.word) < 0) continue;
      rule.hits += 1;
      if (isTechnical(line) || rule.extraAllowed(line)) continue;
      rule.violations.push({ file: rel, line: index + 1, text: line.trim().slice(0, 160) });
    }
  });
}

for (const rule of RULES) {
  for (const v of rule.violations) console.log(`[qa-wording] 「${rule.word}」${v.file}:${v.line} ${v.text}`);
}
const summary = RULES.map((r) => `含「${r.word}」行 ${r.hits} 条，白名单外 ${r.violations.length} 条`).join('；');
console.info(`[qa-wording] ${summary}`);
process.exit(RULES.every((r) => r.violations.length === 0) ? 0 : 1);
