/* global hexo */

'use strict';

const { prettyUrls, stripHTML } = require('hexo-util');

const DEFAULT_IMAGE = '/images/og-default.jpg';
const LOGO_PATH = '/images/favicon-192x192.png';
const AUTHOR_KNOWS_ABOUT = [
  'C#',
  '.NET Core',
  'ASP.NET',
  'Blazor',
  'GraphQL',
  'Angular',
  'Flutter',
  'TypeScript',
  'Docker',
  'Nginx',
  'CI/CD',
  'Oracle Database',
  'SQL Server'
];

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

const countWords = html => {
  if (!html) return 0;
  const text = decodeEntities(stripHTML(html));
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = (text.replace(/[\u4e00-\u9fff]/g, ' ').match(/[a-zA-Z0-9_]+/g) || []).length;
  return cjk + latin;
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
  const { config, theme, page, site } = this;
  const siteUrl = config.url.replace(/\/+$/, '');
  const siteRoot = `${siteUrl}/`;
  const canonicalUrl = prettyUrls(this.url || new URL(page.path || '', siteRoot).toString(), config.pretty_urls);

  const sameAs = socialUrls(theme.social);
  const author = {
    '@type': 'Person',
    '@id': `${siteUrl}/#author`,
    name: config.author,
    jobTitle: 'Software Engineer',
    url: `${siteUrl}/about/`,
    knowsAbout: AUTHOR_KNOWS_ABOUT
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

  const websiteRef = { '@id': `${siteUrl}/#website` };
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
    const wordCount = countWords(page.content);

    const article = {
      '@type': 'BlogPosting',
      '@id': `${canonicalUrl}#article`,
      url: canonicalUrl,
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
      publisher,
      isPartOf: page.series
        ? [
            websiteRef,
            {
              '@type': 'CreativeWorkSeries',
              name: page.series,
              url: `${siteUrl}/serials/`
            }
          ]
        : websiteRef
    };
    if (wordCount > 0) article.wordCount = wordCount;
    if (categories.length) article.articleSection = categories[categories.length - 1].name;
    if (tags.length) article.keywords = tags;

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
  } else if (page.path === 'about/index.html') {
    graph.push(
      {
        '@type': 'ProfilePage',
        '@id': `${canonicalUrl}#profile`,
        url: canonicalUrl,
        name: page.title || '關於我',
        description: plainDescription(page, config),
        inLanguage: page.lang || config.language,
        isPartOf: websiteRef,
        mainEntity: { '@id': author['@id'] }
      },
      author
    );
  } else if (page.path === 'serials/index.html') {
    const seriesPosts = site.posts
      .toArray()
      .filter(post => Boolean(post.series))
      .sort((a, b) => a.date - b.date);

    graph.push({
      '@type': 'CollectionPage',
      '@id': `${canonicalUrl}#collection`,
      url: canonicalUrl,
      name: page.title || '系列文章',
      description: plainDescription(page, config),
      inLanguage: page.lang || config.language,
      isPartOf: websiteRef,
      author: { '@id': author['@id'] },
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: seriesPosts.map((post, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: post.title,
          url: post.permalink
        }))
      }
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
