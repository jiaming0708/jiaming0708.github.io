/* global hexo */

'use strict';

// Tag and category pages with fewer posts than this are kept out of search
// results. sitemap_template.xml uses the same number.
const MIN_POSTS = 2;

// Give every tag and category page its own description, and mark the ones with
// too few posts as noindex. The theme and the open_graph helper print both.
hexo.extend.filter.register('template_locals', locals => {
  const { page, site } = locals;
  if (!page.tag && !page.category) return locals;

  // Look up by path: different categories can share a name (Backend/Oracle, Database/Oracle)
  const group = (page.tag ? site.tags : site.categories).toArray().find(({ path }) => path === page.base);
  if (!group) return locals;

  const kind = page.tag ? '標籤' : '分類';
  const pageNumber = page.current > 1 ? `（第 ${page.current} 頁）` : '';
  const titles = page.posts.toArray().slice(0, 3).map(post => post.title).join('、');

  page.description = `${kind}「${page.tag || page.category}」共有 ${group.length} 篇文章${pageNumber}，包含：${titles}`;
  if (group.length < MIN_POSTS) page.noindex = true;

  return locals;
});
