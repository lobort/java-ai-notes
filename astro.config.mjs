import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// 站点地址：上线前替换为正式域名，canonical 与 sitemap 均以它为准
const SITE = process.env.SITE_URL || 'https://example.com';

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
