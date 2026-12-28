#!/usr/bin/env node
/**
 * 笔记迁移脚本：把飞书导出的 Markdown 清洗成博客内容集合。
 *
 * 规则：
 *  1. 按源目录归入 5 个栏目（Java 后端 / AI 应用开发 / 算法与面试 / 工具与环境 / 关于）
 *  2. 生成 frontmatter：title、description、pubDate、category、tags、draft
 *  3. 重写图片引用：源目录中的本地图片路径改为对象存储前缀
 *  4. 跳过超大文件与明显的重复合集目录
 *
 * 用法：node scripts/migrate-notes.mjs [--dry-run] [--limit N]
 */

import { readFile, writeFile, mkdir, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const SOURCE_ROOT = process.env.SOURCE_ROOT
  || path.resolve(process.cwd(), '../feishu-download');
const OUT_DIR = path.resolve(process.cwd(), 'src/content/blog');
const IMAGE_BASE = process.env.IMAGE_BASE || '/images';

// 单文件上限：超过 800KB 的多为图片型合集，不适合做单篇文章
const MAX_FILE_BYTES = 800 * 1024;

// 栏目映射：源目录关键词 → 栏目名
const CATEGORY_RULES = [
  { category: 'AI 应用开发', keywords: ['AI项目', 'AI智能办公', 'InterviewAgent', 'DevSupport', '大模型面试题', 'Asyncflow', 'CAPS', '后端+AI'] },
  { category: 'Java 后端', keywords: ['Java', 'Redis', '秒杀', '短链', '分布式', '消息队列', 'Kafka', '定时微服务', '活动抽奖', '消息推送', 'MsgMate', '计数服务', '扫码登陆', '订单系统', '简版抖音', '海量数据', '线上问题排查'] },
  { category: '算法与面试', keywords: ['面试题', '题库', '算法', '操作系统', '计算机网络'] },
  { category: '工具与环境', keywords: ['Golang', 'C++'] },
];

// 目录级排除：合集重复、素材目录
const EXCLUDE_DIRS = ['images', '算法学习路线+八股+面试实战+images', '消息队列学习与面试（Kafka）-完整合集'];

function matchCategory(relPath) {
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((kw) => relPath.includes(kw))) return rule.category;
  }
  return '算法与面试';
}

// 从正文推断标签：按关键词出现频次打分，取分数最高的几个
const TAG_RULES = [
  ['并发', ['线程池', '并发', 'synchronized', 'volatile', 'CAS', 'AQS']],
  ['JVM', ['JVM', '垃圾回收', '类加载', 'GC 调优', '堆内存', 'Full GC']],
  ['Spring', ['Spring', 'AOP', 'Bean', '自动装配', '循环依赖']],
  ['MySQL', ['MySQL', '索引', 'B+ 树', '事务隔离', '慢查询', 'explain']],
  ['Redis', ['Redis', '持久化', '哨兵', 'Cluster', 'RDB', 'AOF']],
  ['消息队列', ['Kafka', 'RocketMQ', 'RabbitMQ', '消息队列', '消费位点', '死信队列']],
  ['分布式', ['分库分表', '分布式事务', '注册中心', '一致性哈希', '幂等', '分布式锁']],
  ['算法', ['二分图', '动态规划', '贪心', '动态', '排序算法', '动态规划']],
  ['系统设计', ['秒杀', '短链', '库存扣减', '抽奖', 'IM 系统', '订单状态机']],
  ['网络', ['TCP', 'HTTP', 'DNS', '三次握手', '拥塞控制']],
  ['操作系统', ['进程间通信', 'IO 模型', 'epoll', '内存管理', '虚拟内存']],
  ['RAG', ['RAG', '检索增强', 'Embedding', '向量库', '知识库', 'Milvus', '召回']],
  ['Agent', ['Agent', '智能体', '工具调用', 'MCP', 'Prompt', '工作流', 'ReAct']],
  ['大模型', ['大模型', 'LLM', 'GPT', 'Claude', '微调', '提示词', 'Function Call']],
];

function inferTags(text, category) {
  // 只统计前 3000 字的密度，避免文末"总结"章节的堆词干扰
  const sample = text.slice(0, 3000);
  const scored = [];
  for (const [tag, keywords] of TAG_RULES) {
    let score = 0;
    for (const kw of keywords) {
      const hits = sample.split(kw).length - 1;
      score += Math.min(hits, 5);
    }
    if (score >= 2) scored.push([tag, score]);
  }
  scored.sort((a, b) => b[1] - a[1]);
  const tags = scored.slice(0, 3).map(([tag]) => tag);
  if (tags.length === 0) {
    if (category === 'AI 应用开发') tags.push('Agent');
    else if (category === 'Java 后端') tags.push('Java');
    else tags.push('面试');
  }
  return tags;
}

// 取摘要：去掉标题行、HTML 标签与标记符号，截断到 120 字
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
  // 描述开头若与标题重复，去掉重复的那段
  const deduped = body.startsWith(title) ? body.slice(title.length).trim() : body;
  const final = deduped || body;
  return final.length > 120 ? `${final.slice(0, 118)}…` : final;
}

// 从正文里取标题：优先 Markdown 标题，其次首个非空行，最后回退到文件名
function extractTitle(text, fallback) {
  const heading = text.match(/^#{1,3}\s+(.+)$/m);
  if (heading) {
    const t = heading[1].trim().replace(/^\*+|\*+$/g, '').slice(0, 80);
    if (t && !/^什么是/.test(t)) return t;
  }
  // 正文首行常是「什么是 XXX」式的开头，不是标题，此时用文件名更准
  const firstLine = text.split('\n').find((l) => l.trim());
  if (firstLine && !/^什么是/.test(firstLine) && !firstLine.startsWith('**')) {
    const t = firstLine.replace(/^#+\s*/, '').replace(/^\*+|\*+$/g, '').trim().slice(0, 80);
    if (t.length > 3) return t;
  }
  return fallback.replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 80);
}

// 图片引用重写：源文件里的本地图片路径 → 站内图片目录
// 注意：飞书导出的一些图片行缺少右括号（如 `![desc](images/x.png` 就直接换行），
// 正则必须限定在同一行内匹配，否则会跨行吞掉后面的正文。
function rewriteImages(text) {
  return text.replace(/!\[((?:[^\]\\\n]|\\.)*)\]\(([^)\n]+)\)?/g, (match, alt, src) => {
    if (/^https?:\/\//.test(src)) return match;
    const stem = path.basename(src.trim()).replace(/\.[^.]+$/, '');
    return `![${alt}](${IMAGE_BASE}/${stem}.webp)`;
  });
}

async function collectMarkdown(dir, root = dir) {
  const out = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(root, full);
    if (entry.isDirectory()) {
      if (EXCLUDE_DIRS.includes(entry.name)) continue;
      out.push(...(await collectMarkdown(full, root)));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      out.push({ full, rel });
    }
  }
  return out;
}

// slug 生成：保留中文与字母数字，其余替换为短横线，避免 URL 编码后可读性差
function slugify(relPath, title) {
  const base = path.basename(relPath, '.md');
  const cleaned = base
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/[\s（）()【】\[\]]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  const safe = cleaned.length > 3 ? cleaned : title.slice(0, 30);
  return safe.replace(/^-|-$/g, '') || 'note';
}

// 各栏目首批配额：与建站方案里的内容结构一致（合计 40 篇）
const QUOTA = {
  'Java 后端': 14,
  'AI 应用开发': 12,
  '算法与面试': 8,
  '工具与环境': 4,
  '关于': 2,
};

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const limitIdx = args.indexOf('--limit');
  const limit = limitIdx >= 0 ? Number(args[limitIdx + 1]) : Infinity;
  const useQuota = args.includes('--quota');

  if (!existsSync(SOURCE_ROOT)) {
    console.error(`源目录不存在：${SOURCE_ROOT}`);
    console.error('请设置环境变量 SOURCE_ROOT 指向飞书导出目录。');
    process.exit(1);
  }

  const files = await collectMarkdown(SOURCE_ROOT);
  console.log(`扫描到 ${files.length} 个 Markdown 文件\n`);

  const stats = { total: 0, skippedLarge: 0, skippedDuplicate: 0, migrated: 0 };
  const byCategory = {};
  const seen = new Set();
  const quotaLeft = { ...QUOTA };

  for (const file of files) {
    if (stats.migrated >= limit) break;
    stats.total++;

    const info = await stat(file.full);
    if (info.size > MAX_FILE_BYTES) {
      stats.skippedLarge++;
      continue;
    }

    // 合集目录与源目录下的同名文件视为重复
    const dedupeKey = path.basename(file.full);
    if (seen.has(dedupeKey)) {
      stats.skippedDuplicate++;
      continue;
    }

    const raw = await readFile(file.full, 'utf8');
    if (raw.trim().length < 200) {
      stats.skippedDuplicate++;
      continue;
    }

    const category = matchCategory(file.rel);

    // 配额模式下，某栏目达到上限就跳过，转而填其他栏目
    if (useQuota) {
      if ((quotaLeft[category] ?? 0) <= 0) continue;
    }

    seen.add(dedupeKey);

    const title = extractTitle(raw, path.basename(file.rel, '.md'));
    const description = buildDescription(raw, title);
    const tags = inferTags(raw, category);
    const body = rewriteImages(raw).trim();

    const slug = slugify(file.rel, title);
    const frontmatter = [
      '---',
      `title: ${JSON.stringify(title)}`,
      `description: ${JSON.stringify(description)}`,
      'pubDate: 2026-12-22',
      `category: ${JSON.stringify(category)}`,
      `tags: [${tags.join(', ')}]`,
      'draft: true',
      '---',
      '',
    ].join('\n');

    byCategory[category] = (byCategory[category] ?? 0) + 1;
    quotaLeft[category] = (quotaLeft[category] ?? 0) - 1;
    stats.migrated++;

    if (dryRun) {
      console.log(`[${category}] ${title.slice(0, 40)} ← ${file.rel.slice(0, 60)}`);
      continue;
    }

    await mkdir(OUT_DIR, { recursive: true });
    await writeFile(path.join(OUT_DIR, `${slug}.md`), frontmatter + body, 'utf8');
  }

  console.log(`\n处理 ${stats.total} 个文件：迁移 ${stats.migrated}，跳过超大 ${stats.skippedLarge}，跳过重复或过短 ${stats.skippedDuplicate}`);
  console.log('\n栏目分布：');
  for (const [cat, count] of Object.entries(byCategory).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${cat.padEnd(14, '　')} ${count}`);
  }
  if (dryRun) console.log('\n试运行结束，未写入文件。');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
