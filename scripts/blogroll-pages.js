/* global hexo */

'use strict';

// Show the blogroll only where the sidebar opens on the site overview (the
// author's profile): home, archives, tags, about, and posts without a table
// of contents. Where it opens on the table of contents, drop the blogroll so
// related posts follow right under it. NexT has no setting for this, so the
// blogroll block is removed from the rendered HTML.
const TOC_ACTIVE = 'sidebar-toc-active';
const BLOGROLL = '<div class="sidebar-inner sidebar-blogroll">';
// What can follow the blogroll inside <aside class="sidebar">
const NEXT_BLOCKS = ['<div class="pjax">', '<div class="sidebar-inner sidebar-post-related">', '</aside>'];

hexo.extend.filter.register('after_render:html', html => {
  const start = html.indexOf(BLOGROLL);
  if (start === -1 || !html.slice(0, start).includes(TOC_ACTIVE)) return html;
  const end = Math.min(...NEXT_BLOCKS.map(block => html.indexOf(block, start)).filter(index => index !== -1));
  if (!Number.isFinite(end)) return html;
  return html.slice(0, start) + html.slice(end);
});
