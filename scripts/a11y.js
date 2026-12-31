/* global hexo */

'use strict';

const { escapeHTML, stripHTML } = require('hexo-util');

// Patch accessibility gaps in NexT's built-in templates without touching node_modules:
// 1. Add aria-label to icon-only role="button" controls (sidebar toggle, search close)
//    and tabindex="0" so custom role="button" elements are keyboard/agent focusable.
// 2. Add aria-label to the search input and <nav> landmarks.
// 3. Add concise aria-label to icon-only social links in the sidebar.
// 4. Give each "Read more" button on listing pages a distinct aria-label with the post title.
const labelReadMoreButtons = html =>
  html.replace(/<article\b[\s\S]*?<\/article>/g, article => {
    const titleMatch = article.match(/<h2 class="post-title[^"]*"[^>]*>([\s\S]*?)<\/h2>/);
    if (!titleMatch) return article;
    const title = stripHTML(titleMatch[1]).replace(/\s+/g, ' ').trim();
    if (!title) return article;
    const label = escapeHTML(`閱讀全文：${title}`);
    return article.replace(
      /(<div class="post-button">\s*<a\b[^>]*class="btn"[^>]*)(>)/,
      (match, open, close) => (open.includes('aria-label=') ? match : `${open} aria-label="${label}"${close}`)
    );
  });

const labelSocialLinks = html =>
  html.replace(
    /(<span class="links-of-author-item">\s*<a\b[^>]*\btitle="([^"→]+?)→[^"]*"[^>]*)(>)/g,
    (match, open, name, close) => {
      if (open.includes('aria-label=')) return match;
      return `${open} aria-label="${name.trim()}"${close}`;
    }
  );

const makeRoleButtonsFocusable = html =>
  html.replace(/<(div|span|a)\b([^>]*\brole="button"[^>]*)>/gi, (match, tag, attrs) => {
    if (/\btabindex=/i.test(attrs) || /\bhref=/i.test(attrs)) return match;
    return `<${tag}${attrs} tabindex="0">`;
  });

hexo.extend.filter.register('after_render:html', html => {
  let out = html
    .replace(
      '<div class="toggle sidebar-toggle" role="button">',
      '<div class="toggle sidebar-toggle" role="button" aria-label="切換側邊欄">'
    )
    .replace(
      '<span class="popup-btn-close" role="button">',
      '<span class="popup-btn-close" role="button" aria-label="關閉搜尋">'
    )
    .replace(
      'type="search" class="search-input">',
      'type="search" class="search-input" aria-label="搜尋文章">'
    )
    .replace('<nav class="site-nav">', '<nav class="site-nav" aria-label="主導覽">')
    .replace('<nav class="site-state">', '<nav class="site-state" aria-label="網站統計">')
    .replace('<nav class="pagination">', '<nav class="pagination" aria-label="文章分頁">');

  out = makeRoleButtonsFocusable(out);
  out = labelSocialLinks(out);
  if (out.includes('class="post-button"')) {
    out = labelReadMoreButtons(out);
  }
  return out;
});
