#!/usr/bin/env node
/**
 * 修复迁移遗留的正文问题（配合 scripts/source-map.json 使用）。
 *
 * 背景：第一版迁移的图片正则 `[^)]+` 会跨行匹配，飞书导出中有部分图片行缺右括号，
 * 导致正文被吞进图片地址里。本脚本用修正后的单行正则，从源文件重新生成正文，
 * 只替换 frontmatter 之后的正文部分，标题/摘要/标签/草稿状态保持不变。
 *
 * 用法：
 *   node scripts/repair-bodies.mjs            # 写入
 *   node scripts/repair-bodies.mjs --dry-run  # 只打印差异摘要
 */

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { existsSync } from 'node:fs';

const ROOT = path.resolve(process.cwd());
const SOURCE_ROOT = path.resolve(ROOT, '../feishu-download');
const MAP_FILE = path.resolve(ROOT, 'scripts/source-map.json');
const CONTENT_DIR = path.resolve(ROOT, 'src/content/blog');

// 带版权声明（请勿外传）的文章不参与修复与图片上传
const COPYRIGHT_MARK = '请勿外传';

const IMAGE_BASE = process.env.IMAGE_BASE || '/images';
const dryRun = process.argv.includes('--dry-run');

function rewriteImages(text) {
  return text.replace(/!\[((?:[^\]\\\n]|\\.)*)\]\(([^)\n]+)\)?/g, (match, alt, src) => {
    if (/^https?:\/\//.test(src)) return match;
    const stem = path.basename(src.trim()).replace(/\.[^.]+$/, '');
    return `![${alt}](${IMAGE_BASE}/${stem}.webp)`;
  });
}

// 清理飞书导出残留的 HTML 标签
function cleanFeishu(text) {
  let t = text;
  // 只读块
  t = t.replace(/<readonly-block[^>]*>\s*<\/readonly-block>\n?/g, '');
  // 引用：保留可读的 title 文本
  t = t.replace(/<cite[^>]*title="([^"]*)"[^>]*><\/cite>/g, '$1');
  t = t.replace(/<cite[^>]*><\/cite>/g, '');
  // 顶部 <title> 标签与 frontmatter 的 title 重复
  t = t.replace(/^\s*<title>[^<]*<\/title>\s*\n?/m, '');
  return t;
}

function buildDescription(text, title) {
  const withoutHtml = text.replace(/<[^>]+>/g, ' ');
  const lines = withoutHtml
    .split('\n')
    .filter((l) => l.trim() && !l.trim().startsWith('![') && !l.startsWith('#') && !/^[-*_]{3,}$/.test(l.trim()));
  const body = lines
    .join(' ')
    .replace(/[*_`>#\[\]()]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!body) return `${title} 的学习笔记。`;
  const deduped = body.startsWith(title) ? body.slice(title.length).trim() : body;
  const final = deduped || body;
  return final.length > 120 ? `${final.slice(0, 118)}…` : final;
}

function splitFrontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { fm: '', body: text };
  return { fm: m[1], body: text.slice(m[0].length), header: m[0] };
}

async function main() {
  if (!existsSync(MAP_FILE)) {
    console.error(`缺少映射文件：${MAP_FILE}`);
    process.exit(1);
  }
  if (!existsSync(SOURCE_ROOT)) {
    console.error(`源目录不存在：${SOURCE_ROOT}`);
    process.exit(1);
  }

  const map = JSON.parse(await readFile(MAP_FILE, 'utf8'));
  const stats = { ok: 0, skippedCopyright: 0, changed: 0, fixedDesc: 0 };
  let fixedDescList = [];
  let changedList = [];

  for (const [slug, rel] of Object.entries(map)) {
    const srcPath = path.join(SOURCE_ROOT, rel);
    const dstPath = path.join(CONTENT_DIR, slug);
    const raw = await readFile(srcPath, 'utf8');

    if (raw.includes(COPYRIGHT_MARK)) {
      stats.skippedCopyright++;
      continue;
    }

    const current = await readFile(dstPath, 'utf8');
    const { fm, header, body: oldBody } = splitFrontmatter(current);

    // 重新生成正文
    let newBody = cleanFeishu(rewriteImages(raw)).trim();

    // 摘要若被图片 alt 污染（含 `!图片` 或 `图片展示`），用修正后的逻辑重算
    let newFm = fm;
    const titleMatch = fm.match(/^title:\s*(.*)$/m);
    const title = titleMatch ? JSON.parse(titleMatch[1]) : (slug.replace(/\.md$/, ''));
    if (/^description:.*(图片展示|!图片)/m.test(fm)) {
      const desc = buildDescription(raw, title);
      newFm = fm.replace(/^description:.*$/m, `description: ${JSON.stringify(desc)}`);
      stats.fixedDesc++;
      fixedDescList.push(slug);
    }

    const newContent = `---\n${newFm}\n---\n${newBody}\n`;
    const changed = newContent !== current;
    if (changed) {
      stats.changed++;
      changedList.push(slug);
      if (!dryRun) await writeFile(dstPath, newContent, 'utf8');
    } else {
      stats.ok++;
    }
  }

  console.log(`处理完成：改动 ${stats.changed} 篇，无变化 ${stats.ok} 篇，跳过版权文章 ${stats.skippedCopyright} 篇`);
  console.log(`修复被污染的摘要 ${stats.fixedDesc} 篇：${fixedDescList.join(', ') || '无'}`);
  if (dryRun) {
    console.log('\n[dry-run] 将改动的文章：');
    for (const s of changedList) console.log('  ' + s);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
