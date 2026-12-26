/* global hexo */

'use strict';

// Pick related posts for the theme's related_posts sidebar.
// Two posts are related when they share tags, categories or title words
// (English words, and two-character pieces of Chinese text). A rare term
// counts for more than a common one (IDF), so "Debug" alone does not make
// two posts related. Posts in the same series are left out: the series
// navigation already links them.
const COUNT = 5;
const MIN_SCORE = 2.5;
const TITLE_WEIGHT = 0.5;

const titleWords = title => {
  const words = new Set();
  const lower = title.toLowerCase();
  (lower.match(/[a-z][a-z0-9.#+-]{2,}/g) || []).forEach(word => words.add(`word:${word}`));
  (lower.match(/[\u4e00-\u9fff]+/g) || []).forEach(run => {
    for (let i = 0; i < run.length - 1; i++) words.add(`word:${run.slice(i, i + 2)}`);
  });
  return words;
};

let related = new Map();

hexo.extend.filter.register('before_generate', () => {
  const posts = hexo.locals.get('posts').toArray();
  const terms = new Map(posts.map(post => [post.path, new Set([
    ...post.tags.map(tag => `tag:${tag.name}`),
    ...post.categories.map(category => `category:${category.name}`),
    ...titleWords(post.title || '')
  ])]));

  const frequency = new Map();
  terms.forEach(set => set.forEach(term => frequency.set(term, (frequency.get(term) || 0) + 1)));
  const weight = term => {
    const count = frequency.get(term);
    if (!term.startsWith('word:')) return Math.log(posts.length / count);
    // A word in one title only links nothing; a word in a quarter of the titles says little
    if (count < 2 || count > posts.length / 4) return 0;
    return Math.log(posts.length / count) * TITLE_WEIGHT;
  };

  related = new Map(posts.map(post => {
    const own = terms.get(post.path);
    const ranked = posts
      .filter(other => other.path !== post.path && !(post.series && other.series === post.series))
      .map(other => ({
        other,
        score: [...terms.get(other.path)].filter(term => own.has(term)).reduce((sum, term) => sum + weight(term), 0)
      }))
      .filter(({ score }) => score >= MIN_SCORE)
      // On a tie, prefer the post written closest in time, which spreads the picks out
      .sort((a, b) => b.score - a.score || Math.abs(a.other.date - post.date) - Math.abs(b.other.date - post.date));
    return [post.path, ranked.slice(0, COUNT).map(({ other }) => other.path)];
  }));
});

hexo.extend.filter.register('template_locals', locals => {
  if (related.has(locals.page.path)) locals.page.related_posts = related.get(locals.page.path);
  return locals;
});
