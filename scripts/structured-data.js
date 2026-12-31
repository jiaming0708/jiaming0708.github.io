/* global hexo */

'use strict';

const { prettyUrls, stripHTML } = require('hexo-util');

const DEFAULT_IMAGE = '/images/og-default.jpg';
const LOGO_PATH = '/images/favicon-192x192.png';

const isShareable = src => Boolean(src) && !/^data:|\.(?:svg|webp)(?:[?#]|$)/i.test(src);

const contentImages = content =>
  Array.from((content || '').matchAll(/<img [^>]*?src=['"]([^'"]+)/gi), match => match[1]);

const pickShareImage = page =>
  [page.thumbnail, ...contentImages(page.content)].find(isShareable) || DEFAULT_IMAGE;

const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ' };

const decodeEntities = text =>
  text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (match, hex, dec, name) => {
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    if (dec) return String.fromCodePoint(parseInt(dec, 10));
    return NAMED_ENTITIES[name.toLowerCase()] || match;
  });

const plainDescription = (page, config) => {
  const raw = page.description || page.excerpt || page.content || config.description || '';
  return decodeEntities(stripHTML(raw)).replace(/\s+/g, ' ').trim().slice(0, 200);
};

const socialUrls = social => {
  if (!social || typeof social !== 'object') return [];
  return Object.values(social)
    .map(entry => String(entry).split('||')[0].trim())
    .filter(url => /^https?:\/\//i.test(url));
};

const serializeJsonLd = data =>
  `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

hexo.extend.helper.register('structured_data', function() {
  const { config, theme, page } = this;
  const siteUrl = config.url.replace(/\/+$/, '');
  const siteRoot = `${siteUrl}/`;
  const canonicalUrl = prettyUrls(this.url || new URL(page.path || '', siteRoot).toString(), config.pretty_urls);

  const sameAs = socialUrls(theme.social);
  const author = {
    '@type': 'Person',
    '@id': `${siteUrl}/#author`,
    name: config.author,
    url: `${siteUrl}/about/`
  };
  if (theme.avatar && theme.avatar.url) {
    author.image = new URL(theme.avatar.url, siteRoot).toString();
  }
  if (sameAs.length) {
    author.sameAs = sameAs;
  }

  const publisher = {
    '@type': 'Organization',
    '@id': `${siteUrl}/#publisher`,
    name: config.title,
    url: siteRoot,
    logo: {
      '@type': 'ImageObject',
      url: `${siteUrl}${LOGO_PATH}`,
      width: 192,
      height: 192
    }
  };

  const graph = [];

  if (this.is_home() && (!page.current || page.current === 1)) {
    const website = {
      '@type': 'WebSite',
      '@id': `${siteUrl}/#website`,
      url: siteRoot,
      name: config.title,
      description: config.description,
      inLanguage: config.language,
      publisher: { '@id': publisher['@id'] }
    };
    if (config.subtitle) website.alternateName = config.subtitle;
    graph.push(website, publisher, author);
  } else if (this.is_post()) {
    const categories = page.categories ? page.categories.toArray() : [];
    const tags = page.tags ? page.tags.toArray().map(tag => tag.name).filter(Boolean) : [];
    const description = plainDescription(page, config);
    const image = new URL(pickShareImage(page), canonicalUrl).toString();

    const article = {
      '@type': 'BlogPosting',
      '@id': `${canonicalUrl}#article`,
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': canonicalUrl
      },
      headline: page.title,
      description,
      image,
      datePublished: page.date.toISOString(),
      dateModified: (page.updated || page.date).toISOString(),
      inLanguage: page.lang || config.language,
      author,
      publisher
    };
    if (categories.length) {
      article.articleSection = categories[categories.length - 1].name;
    }
    if (tags.length) {
      article.keywords = tags;
    }

    const crumbs = [
      { '@type': 'ListItem', position: 1, name: config.title, item: siteRoot }
    ];
    categories.forEach(cat => {
      crumbs.push({
        '@type': 'ListItem',
        position: crumbs.length + 1,
        name: cat.name,
        item: cat.permalink
      });
    });
    crumbs.push({
      '@type': 'ListItem',
      position: crumbs.length + 1,
      name: page.title,
      item: canonicalUrl
    });

    graph.push(article, {
      '@type': 'BreadcrumbList',
      itemListElement: crumbs
    });
  }

  if (!graph.length) return '';

  return serializeJsonLd({
    '@context': 'https://schema.org',
    '@graph': graph
  });
});

// Remove NexT's built-in Article/WebPage microdata wrapper and its invalid
// itemprop="post" block so JSON-LD is the single, valid structured-data source.
const NEXT_HIDDEN_MICRODATA = /<span hidden itemprop="(?:author|publisher|post)" itemscope itemtype="http:\/\/schema\.org\/(?:Person|Organization|CreativeWork)">[\s\S]*?<\/span>/g;

hexo.extend.filter.register('after_render:html', html =>
  html
    .replace('<body itemscope itemtype="http://schema.org/WebPage"', '<body')
    .replace(/<article itemscope itemtype="http:\/\/schema\.org\/Article"/g, '<article')
    .replace(/<link itemprop="mainEntityOfPage" href="[^"]*">/g, '')
    .replace(NEXT_HIDDEN_MICRODATA, '')
);
