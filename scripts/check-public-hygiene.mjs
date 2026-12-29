#!/usr/bin/env node
/**
 * 公开仓隐私与卫生扫描：
 * 1. 形状规则：本机绝对路径、私人邮箱、中国大陆手机号、真实学号形态、JWT/Bearer Token、Webhook、内网 IP、非预期图片截图
 * 2. 本机精确针（若存在 本地匹配表，自动加载且值不回显）
 * 3. 确认 /data/ 未被 git 跟踪
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('../', import.meta.url)));

const RULES = [
  { name: 'LOCAL_ABS_PATH', re: /(?:[A-Za-z]:\\Users\\|\/Users\/[A-Za-z0-9._-]+\/|\/home\/[A-Za-z0-9._-]+\/)/g },
  { name: 'STUDENT_ID', re: /\b20[12]\d\d{8}\b/g },
  { name: 'PERSONAL_EMAIL', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  { name: 'PHONE_CN', re: /(?<!\d)1[3-9]\d{9}(?!\d)/g },
  { name: 'JWT_TOKEN', re: /\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}\b/g },
  { name: 'BEARER_TOKEN', re: /\bBearer\s+[A-Za-z0-9._-]{20,}/gi },
  { name: 'WEBHOOK_URL', re: /https?:\/\/(?:qyapi\.weixin\.qq\.com|oapi\.dingtalk\.com|open\.feishu\.cn\/open-apis\/bot|discord\.com\/api\/webhooks)\/\S+/gi },
  { name: 'PRIVATE_IP', re: /\b(?:10\.(?:0|[1-9]\d{0,2})\.(?:0|[1-9]\d{0,2})\.(?:0|[1-9]\d{0,2})|172\.(?:1[6-9]|2\d|3[01])\.(?:0|[1-9]\d{0,2})\.(?:0|[1-9]\d{0,2})|192\.168\.(?:0|[1-9]\d{0,2})\.(?:0|[1-9]\d{0,2}))\b/g },
];

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const IGNORE_DIRS = new Set(['node_modules', '.git', 'data', '.local', 'target', 'test-results', 'playwright-report', 'hnu_query']);

function loadNeedles(relPath) {
  const full = path.join(process.env.HNU_CHECK_DIR || path.join(ROOT, 'data'), path.basename(relPath));
  if (!fs.existsSync(full)) return [];
  return fs
    .readFileSync(full, 'utf8')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.startsWith('#'));
}

function walk(dir, acc = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

const piiNeedles = loadNeedles('data/pii-needles.txt');
const kcidNeedles = loadNeedles('data/kcid-bare-values.txt');
const files = walk(ROOT);
const hits = [];
let scanned = 0;
for (const file of files) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  if (rel === 'scripts/check-public-hygiene.mjs') continue;
  const ext = path.extname(file).toLowerCase();
  if (IMAGE_EXTS.has(ext)) {
    hits.push(`${rel}: 非预期图片文件（公开仓禁止包含截图）`);
    continue;
  }
  scanned += 1;
  const text = fs.readFileSync(file, 'utf8');
  if (rel === 'index.html' || (rel.startsWith('dist/') && ext === '.html')) {
    if (rel !== 'index.html' && text !== fs.readFileSync(path.join(ROOT,'index.html'),'utf8')) {
      hits.push(rel + ': 分发文件与公开入口不一致');
    }
    const embedded = /<script id="catalog" type="application\/json">([\s\S]*?)<\/script>/.exec(text);
    if (!embedded) {
      hits.push(rel + ': 缺少课程目录数据');
    } else {
      let catalog;
      try { catalog = JSON.parse(embedded[1]); } catch { catalog = null; }
      if (!catalog || !Array.isArray(catalog.courses) || !catalog.courses.length) {
        hits.push(rel + ': 课程目录数据无效');
      }
    }
  }

  for (const needle of piiNeedles) {
    if (text.includes(needle)) {
      hits.push(`${rel}: [PII_NEEDLE] 命中本人敏感针（值已隐藏）`);
      break;
    }
  }
  for (const kcid of kcidNeedles) {
    if (text.includes(kcid)) {
      hits.push(`${rel}: [KCID_NEEDLE] 命中真站 kcid 针（值已隐藏）`);
      break;
    }
  }

  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    let m;
    while ((m = rule.re.exec(text)) !== null) {
      const val = m[0];
      if (rule.name === 'PERSONAL_EMAIL' && /(?:example\.com|noreply\.github\.com)$/i.test(val)) continue;
      hits.push(`${rel}: [${rule.name}] 命中（值已隐藏）`);
      break;
    }
  }
}

try {
  const trackedData = execSync('git ls-files -- data .local dist dist-extension "*.xls" "*.xlsx" "*.csv" "*.tsv" "*.har" "*catalog*.json" "*已选课程*.json"', { cwd: ROOT, encoding: 'utf8' }).trim();
  if (trackedData) hits.push(`git tracked local inputs: ${trackedData.split('\n')[0]}`);
} catch {
  if (fs.existsSync(path.join(ROOT, '.git'))) hits.push('无法核验 Git 文件列表');
}

if (hits.length > 0) {
  console.error(`[check-public] 发现 ${hits.length} 处隐患：\n` + hits.map((h) => `  - ${h}`).join('\n'));
  process.exit(1);
}

console.log(
  `[check-public] scanned=${scanned} piiNeedles=${piiNeedles.length} kcidNeedles=${kcidNeedles.length} hits=0 — 公开仓隐私与卫生通过`,
);
