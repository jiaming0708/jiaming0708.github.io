/* global hexo */

'use strict';

const { createReadStream } = require('fs');

// Markdown for Agents: publish the markdown source of every post next to its
// page, so <permalink>/index.md always matches the real permalink.
hexo.extend.generator.register('markdown-source', locals =>
  locals.posts.map(post => ({
    path: `${post.path}index.md`,
    data: () => createReadStream(post.full_source)
  }))
);
