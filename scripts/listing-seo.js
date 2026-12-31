/* global hexo */

'use strict';

const { escapeHTML, prettyUrls } = require('hexo-util');

// Tag and category pages with fewer posts than this are kept out of search
// results. sitemap_template.xml uses the same number.
const MIN_POSTS = 2;

const pageTitles = new Map();

const sampleTitles = posts =>
  posts.toArray().slice(0, 3).map(post => post.title).join('、');

const canonicalOf = (url, config) =>
  prettyUrls(url || '', config.pretty_urls);

hexo.extend.filter.register('before_generate', () => {
  pageTitles.clear();
});

// Give listing, archive, and paginated pages unique titles and descriptions,
// and keep thin or deep paginated listings out of search results.
hexo.extend.filter.register('template_locals', locals => {
  const { page, site, config } = locals;
  const canonical = canonicalOf(locals.url, config);
  const pageSuffix = page.current > 1 ? `（第 ${page.current} 頁）` : '';

  if (page.__index && page.current > 1) {
    const baseTitle = config.subtitle ? `${config.title} - ${config.subtitle}` : config.title;
    page.title = `${config.title}${pageSuffix}`;
    page.description = `${config.description}（第 ${page.current} 頁，共 ${page.total} 頁）`;
    page.noindex = true;
    pageTitles.set(canonical, `${baseTitle}${pageSuffix}`);
    return locals;
  }

  if (page.archive) {
    const titles = sampleTitles(page.posts);
    let label;
    let desc;

    if (page.year && page.month) {
      const ym = `${page.year} 年 ${String(page.month).padStart(2, '0')} 月`;
      label = `${ym}歸檔${pageSuffix}`;
      desc = `${ym}發布的文章歸檔${pageSuffix}，包含：${titles}`;
      page.noindex = true;
    } else if (page.year) {
      label = `${page.year} 年歸檔${pageSuffix}`;
      desc = `${page.year} 年發布的文章歸檔${pageSuffix}，包含：${titles}`;
      if (page.current > 1) page.noindex = true;
    } else {
      label = `歸檔${pageSuffix}`;
      desc = `${config.title} 的文章時間軸歸檔，共 ${site.posts.length} 篇文章${pageSuffix}，包含：${titles}`;
      if (page.current > 1) page.noindex = true;
    }

    page.title = label;
    page.description = desc;
    pageTitles.set(canonical, `${label} | ${config.title}`);
    return locals;
  }

  if (!page.tag && !page.category) return locals;

  // Look up by path: different categories can share a name (Backend/Oracle, Database/Oracle)
  const group = (page.tag ? site.tags : site.categories).toArray().find(({ path }) => path === page.base);
  if (!group) return locals;

  const kind = page.tag ? '標籤' : '分類';
  const name = page.tag || page.category;
  const titles = sampleTitles(page.posts);

  page.title = `${kind}：${name}${pageSuffix}`;
  page.description = `${kind}「${name}」共有 ${group.length} 篇文章${pageSuffix}，包含：${titles}`;
  if (group.length < MIN_POSTS || page.current > 1) page.noindex = true;
  if (page.current > 1) {
    pageTitles.set(canonical, `${kind}: ${name}${pageSuffix} | ${config.title}`);
  }

  return locals;
});

// Replace <title> on listing/archive/paginated pages where NexT's templates
// omit the year, month, or page number.
hexo.extend.filter.register('after_render:html', html => {
  const match = html.match(/<link rel="canonical" href="([^"]+)">/);
  if (!match) return html;
  const title = pageTitles.get(match[1]);
  if (!title) return html;
  return html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHTML(title)}</title>`);
});
