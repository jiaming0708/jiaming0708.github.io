/* global hexo */

'use strict';

// The theme already prints the post title as <h1>. When the body has its own
// <h1>, move every body heading down one level so the page keeps a single <h1>.
// Runs before Hexo's excerpt filter (priority 10) so excerpts match the body.
hexo.extend.filter.register('after_post_render', data => {
  if (data.layout !== 'post' || !/<h1[\s>]/i.test(data.content)) return;

  data.content = data.content.replace(/<(\/?)h([1-6])(?=[\s>])/gi, (match, slash, level) =>
    `<${slash}h${Math.min(Number(level) + 1, 6)}`
  );
}, 5);
