/* global hexo */

'use strict';

const DEFAULT_IMAGE = '/images/og-default.jpg';

// Social networks cannot show SVG or inline images, and support for WebP varies.
const isShareable = src => Boolean(src) && !/^data:|\.(?:svg|webp)(?:[?#]|$)/i.test(src);

const contentImages = content =>
  Array.from((content || '').matchAll(/<img [^>]*?src=['"]([^'"]+)/gi), match => match[1]);

// Print exactly one share image per page: the post's thumbnail, else the first
// image in its content, else the site default.
const openGraph = hexo.extend.helper.get('open_graph');

hexo.extend.helper.register('open_graph', function(options = {}) {
  const { thumbnail, content } = this.page;
  const image = [thumbnail, ...contentImages(content)].find(isShareable) || DEFAULT_IMAGE;

  return openGraph.call(this, { image, ...options });
});
