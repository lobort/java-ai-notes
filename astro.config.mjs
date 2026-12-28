import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// 站点地址：默认取当前线上地址，可用环境变量 SITE_URL 覆盖（换自定义域名时设它即可）
const SITE = process.env.SITE_URL || 'https://java-ai-notes.2102210041.workers.dev';

export default defineConfig({
  site: SITE,
  trailingSlash: 'never',
  integrations: [sitemap()],
  markdown: {
    shikiConfig: { theme: 'github-dark' },
  },
  vite: {
    build: {
      // 单文件体积上限，避免把大图打进产物
      assetsInlineLimit: 4096,
    },
  },
});
