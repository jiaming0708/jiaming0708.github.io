/* global hexo */

'use strict';

const { stripHTML } = require('hexo-util');

const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ' };

const decodeEntities = text =>
  text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (match, hex, dec, name) => {
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    if (dec) return String.fromCodePoint(parseInt(dec, 10));
    return NAMED_ENTITIES[name.toLowerCase()] || match;
  });

const summaryOf = post => {
  const raw = post.description || post.excerpt || post.content || '';
  const text = decodeEntities(stripHTML(raw)).replace(/\s+/g, ' ').trim();
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
};

const mdUrl = (siteUrl, post) => `${siteUrl}/${post.path}index.md`;

// Generate /llms.txt following the llmstxt.org convention so AI agents and
// retrieval tools can discover the site's topics, series, and Markdown sources.
hexo.extend.generator.register('llms-txt', locals => {
  const { config } = hexo;
  const siteUrl = config.url.replace(/\/+$/, '');
  const posts = locals.posts.sort('-date').toArray();

  const lines = [
    `# ${config.title}`,
    '',
    `> ${config.subtitle ? `${config.subtitle} — ` : ''}${config.description}`,
    '',
    `- Author: ${config.author} (${siteUrl}/about/)`,
    `- Language: ${config.language}`,
    `- Total Posts: ${posts.length}`,
    `- Markdown Sources: Every article is available in clean Markdown at \`<article-url>index.md\`.`,
    '',
    '## Core Pages',
    '',
    `- [首頁](${siteUrl}/): 最新技術文章列表`,
    `- [關於我](${siteUrl}/about/): 作者 Jimmy Ho 的技術專長與社群演講紀錄`,
    `- [系列文章](${siteUrl}/serials/): Blazor 元件測試、Gitea 架設、圖片裁切等專題系列`,
    `- [文章歸檔](${siteUrl}/archives/): 全部 ${posts.length} 篇文章的時間軸索引`,
    `- [Atom Feed](${siteUrl}/atom.xml): 最新 20 篇文章完整內容訂閱`,
    ''
  ];

  // Curated series grouped by `series` front-matter
  const seriesMap = new Map();
  posts.slice().reverse().forEach(post => {
    if (!post.series) return;
    if (!seriesMap.has(post.series)) seriesMap.set(post.series, []);
    seriesMap.get(post.series).push(post);
  });

  if (seriesMap.size) {
    lines.push('## Series', '');
    for (const [seriesName, items] of seriesMap.entries()) {
      lines.push(`### ${seriesName}`, '');
      items.forEach(post => {
        const desc = summaryOf(post);
        lines.push(`- [${post.title}](${mdUrl(siteUrl, post)})${desc ? `: ${desc}` : ''}`);
      });
      lines.push('');
    }
  }

  // Recent posts (latest 30)
  lines.push('## Recent Posts', '');
  posts.slice(0, 30).forEach(post => {
    const date = post.date ? post.date.format('YYYY-MM-DD') : '';
    const desc = summaryOf(post);
    lines.push(`- [${post.title}](${mdUrl(siteUrl, post)}) (${date})${desc ? `: ${desc}` : ''}`);
  });
  lines.push('');

  // Top categories with at least 2 posts
  const categories = locals.categories
    .toArray()
    .filter(cat => cat.length >= 2)
    .sort((a, b) => b.length - a.length);

  if (categories.length) {
    lines.push('## Topics', '');
    categories.slice(0, 20).forEach(cat => {
      lines.push(`- [${cat.name}](${cat.permalink}): ${cat.length} 篇文章`);
    });
    lines.push('');
  }

  lines.push(
    '## Optional',
    '',
    `- [所有標籤](${siteUrl}/tags/): 依標籤瀏覽全站文章`,
    `- [所有分類](${siteUrl}/categories/): 依分類瀏覽全站文章`,
    `- [Sitemap](${siteUrl}/sitemap.xml): 全站可索引頁面清單`,
    ''
  );

  return {
    path: 'llms.txt',
    data: lines.join('\n')
  };
});
