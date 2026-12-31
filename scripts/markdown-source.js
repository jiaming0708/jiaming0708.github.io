/* global hexo */

'use strict';

const fs = require('fs');
const path = require('path');

const buildPostIndex = posts => {
  const map = new Map();
  posts.forEach(post => {
    const base = path.basename(post.source, '.md');
    const stripped = base.replace(/^\d{4}-\d{2}-\d{2}-/, '');
    map.set(post.slug, post);
    map.set(base, post);
    map.set(stripped, post);
  });
  return map;
};

const replaceOutsideCodeFences = (text, transform) => {
  const parts = text.split(/(```[\s\S]*?```)/g);
  return parts
    .map((part, idx) => (idx % 2 === 1 ? part : transform(part)))
    .join('');
};

const injectCanonicalUrl = (raw, permalink) => {
  const fmMatch = raw.match(/^(---\r?\n)([\s\S]*?)(\r?\n---\r?\n)([\s\S]*)$/);
  if (!fmMatch) return raw;
  const [, open, fm, close, body] = fmMatch;
  if (/^url:/m.test(fm)) return raw;
  const updatedFm = /^title:.*$/m.test(fm)
    ? fm.replace(/^(title:.*)$/m, `$1\nurl: ${permalink}`)
    : `url: ${permalink}\n${fm}`;
  return `${open}${updatedFm}${close}${body}`;
};

const cleanMarkdownForAgents = (raw, post, postIndex, config) => {
  const codepenUser = (config.codepen && config.codepen.userId) || 'jiaming0708';
  const withUrl = injectCanonicalUrl(raw, post.permalink);

  return replaceOutsideCodeFences(withUrl, chunk =>
    chunk
      // {% post_link slug [custom title] %}
      .replace(/\{%\s*post_link\s+(\S+)(?:\s+([^%]+?))?\s*%\}/g, (match, slug, customTitle) => {
        const target = postIndex.get(slug);
        if (!target) return customTitle ? customTitle.trim() : slug;
        const label = (customTitle || target.title || slug).trim();
        return `[${label}](${target.permalink})`;
      })
      // {% gist gistId [filename] %}
      .replace(/\{%\s*gist\s+(\S+)(?:\s+([^%]+?))?\s*%\}/g, (_, gistId, filename) => {
        const label = filename ? filename.trim() : `GitHub Gist (${gistId})`;
        return `[${label}](https://gist.github.com/${gistId})`;
      })
      // {% codepen slug [...] %}
      .replace(/\{%\s*codepen\s+(\S+)[^%]*%\}/g, (_, slug) =>
        `[CodePen Demo (${slug})](https://codepen.io/${codepenUser}/pen/${slug})`
      )
      // {% ghcode url [startLine] [endLine] %}
      .replace(/\{%\s*ghcode\s+(https?:\/\/\S+)(?:\s+(\d+))?(?:\s+(\d+))?\s*%\}/g, (_, url, start, end) => {
        const hash = start ? (end ? `#L${start}-L${end}` : `#L${start}`) : '';
        const range = start ? (end ? ` (L${start}-L${end})` : ` (L${start})`) : '';
        return `[GitHub Source${range}](${url}${hash})`;
      })
      // {% img [classes] url [width] [height] [alt] %}
      .replace(/\{%\s*img\s+([^%]+?)\s*%\}/g, (match, args) => {
        const urlMatch = args.match(/(https?:\/\/\S+|\/\S+)/);
        if (!urlMatch) return match;
        const url = urlMatch[1];
        const after = args.slice(args.indexOf(url) + url.length).trim();
        const alt = after.replace(/^\d+(?:\s+\d+)?\s*/, '').trim().replace(/^['"]|['"]$/g, '');
        return `![${alt}](${url})`;
      })
      // Remove Hexo excerpt split marker
      .replace(/^\s*<!--\s*more\s*-->\s*\r?\n?/gm, '')
  );
};

// Markdown for Agents: publish a clean markdown source of every post next to
// its page, with Hexo template tags expanded into standard Markdown links.
hexo.extend.generator.register('markdown-source', locals => {
  const posts = locals.posts.toArray();
  const postIndex = buildPostIndex(posts);

  return posts.map(post => ({
    path: `${post.path}index.md`,
    data: () => {
      const raw = fs.readFileSync(post.full_source, 'utf8');
      return cleanMarkdownForAgents(raw, post, postIndex, hexo.config);
    }
  }));
});
