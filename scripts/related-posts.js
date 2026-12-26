/* global hexo */

'use strict';

// Pick related posts for the theme's related_posts sidebar.
// Two posts are related when they share tags, categories or title words
// (English words, and two-character pieces of Chinese text). A rare term
// counts for more than a common one (IDF). A tag, a category and a title
// word with the same name count once. Sharing only a common topic, such as
// C#, is not enough: a post with no close match gets no list at all.
// Posts in the same series are left out: the series navigation links them.
const COUNT = 5;
// About what one tag used by 7 posts scores; a tag used by 10 or more falls short
const MIN_SCORE = 3.2;
const TITLE_WEIGHT = 0.5;
// A term in more than this share of posts says nothing (Frontend, Backend)
const MAX_SHARE = 1 / 6;
// Chinese words common in titles that say nothing about the topic
const STOP_WORDS = new Set(['使用', '如何', '介紹', '設定', '問題', '應用', '執行', '資料', '初體', '體驗', '系列',
  '讀取', '無法', '建立', '動態', '查詢', '檔案', '實作', '安裝', '方法', '更新', '開發', '搭配', '定義', '類似',
  '作為', '服務', '處理', '解決', '注意', '事項', '心得', '分享', '整理', '方式', '功能', '進階', '基礎']);
const PARTICLES = /[的在和與及了是於再中把被讓要來去]/;
// Tags that say what kind of post it is, not what it is about
const GENRES = new Set(['debug', '除蟲', '抓蟲', 'thinking']);

const titleWords = title => {
  const words = new Set();
  const lower = title.toLowerCase();
  (lower.match(/[a-z][a-z0-9.#+-]{2,}/g) || []).forEach(word => words.add(word));
  (lower.match(/[\u4e00-\u9fff]+/g) || []).forEach(run => {
    for (let i = 0; i < run.length - 1; i++) {
      const word = run.slice(i, i + 2);
      if (!STOP_WORDS.has(word) && !PARTICLES.test(word)) words.add(word);
    }
  });
  return words;
};

let related = new Map();

hexo.extend.filter.register('before_generate', () => {
  const posts = hexo.locals.get('posts').toArray();

  // term -> whether it is a tag or category (full weight) rather than only a title word
  const terms = new Map(posts.map(post => {
    const own = new Map();
    titleWords(post.title || '').forEach(word => own.set(word, false));
    [...post.tags.map(tag => tag.name), ...post.categories.map(category => category.name)]
      .forEach(name => own.set(name.toLowerCase(), true));
    return [post.path, own];
  }));

  const frequency = new Map();
  terms.forEach(own => own.forEach((_, term) => frequency.set(term, (frequency.get(term) || 0) + 1)));
  const weight = (term, isLabel) => {
    const count = frequency.get(term);
    if (GENRES.has(term) || count < 2 || count > posts.length * MAX_SHARE) return 0;
    return Math.log(posts.length / count) * (isLabel ? 1 : TITLE_WEIGHT);
  };

  related = new Map(posts.map(post => {
    const own = terms.get(post.path);
    const ranked = posts
      .filter(other => other.path !== post.path && !(post.series && other.series === post.series))
      .map(other => {
        let score = 0;
        terms.get(other.path).forEach((isLabel, term) => {
          if (own.has(term)) score += weight(term, isLabel && own.get(term));
        });
        return { other, score };
      })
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
