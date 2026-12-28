#!/usr/bin/env node
/**
 * 补齐 public/images 中缺失的图片。
 *
 * 做法：扫描 src/content/blog 下所有文章里引用的 /images/<stem>.webp，
 * 若 public/images 下没有，就到 ../feishu-download 里按同名文件查找原图
 * （同名文件内容一致，取第一个命中），用 cwebp -q 82 转成 WebP 落盘。
 *
 * 用法：
 *   node scripts/fetch-missing-images.mjs            # 转换缺失图片
 *   node scripts/fetch-missing-images.mjs --dry-run  # 只列出缺失项
 */

import { readdir, readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const CONTENT_DIR = path.resolve(ROOT, 'src/content/blog');
const IMAGE_DIR = path.resolve(ROOT, 'public/images');
const SOURCE_ROOT = path.resolve(ROOT, '../feishu-download');
const dryRun = process.argv.includes('--dry-run');

const REF_RE = /\/images\/([A-Za-z0-9._-]+)\.webp/g;

// 递归收集 feishu-download 下所有文件名 -> 绝对路径（取第一个命中即可，同名同内容）
async function collectSourceImages(dir, map = new Map()) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await collectSourceImages(full, map);
    else {
      const stem = e.name.replace(/\.[^.]+$/, '');
      if (!map.has(stem)) map.set(stem, full);
    }
  }
  return map;
}

function toWebp(src, dest) {
  if (src.endsWith('.webp')) {
    // 源文件已是 webp，直接复制更稳妥
    execFileSync('cp', [src, dest]);
  } else {
    execFileSync('cwebp', ['-q', '82', '-quiet', src, '-o', dest]);
  }
}

const missing = new Set();
for (const f of await readdir(CONTENT_DIR)) {
  if (!f.endsWith('.md')) continue;
  const text = await readFile(path.join(CONTENT_DIR, f), 'utf8');
  for (const m of text.matchAll(REF_RE)) {
    const stem = m[1];
    if (!existsSync(path.join(IMAGE_DIR, `${stem}.webp`))) missing.add(stem);
  }
}

if (!missing.size) {
  console.log('图片齐全，无需补齐。');
  process.exit(0);
}

console.log(`缺失 ${missing.size} 张：`);
if (!SOURCE_ROOT || !existsSync(SOURCE_ROOT)) {
  console.error(`找不到源目录：${SOURCE_ROOT}`);
  process.exit(1);
}
const sourceMap = await collectSourceImages(SOURCE_ROOT);

await mkdir(IMAGE_DIR, { recursive: true });
let ok = 0;
const unresolved = [];
for (const stem of missing) {
  const src = sourceMap.get(stem);
  if (!src) {
    unresolved.push(stem);
    continue;
  }
  console.log(`  ${stem} <- ${path.relative(ROOT, src)}`);
  if (!dryRun) toWebp(src, path.join(IMAGE_DIR, `${stem}.webp`));
  ok++;
}

if (unresolved.length) console.log(`未找到源文件 ${unresolved.length} 张：${unresolved.join(', ')}`);
console.log(dryRun ? `演练：可补 ${ok} 张` : `已补 ${ok} 张 WebP`);
