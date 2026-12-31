/* global hexo */

'use strict';

const fs = require('fs');
const path = require('path');

const dimensionCache = new Map();

const readPng = buf => {
  if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
};

const readGif = buf => {
  if (buf.length < 10 || !buf.toString('ascii', 0, 6).startsWith('GIF8')) return null;
  return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
};

const readJpeg = buf => {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = buf[i + 1];
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
    }
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
    } else {
      const length = buf.readUInt16BE(i + 2);
      if (length < 2) return null;
      i += 2 + length;
    }
  }
  return null;
};

const readWebp = buf => {
  if (buf.length < 30 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') {
    return null;
  }
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X' && buf.length >= 30) {
    return {
      width: 1 + buf.readUIntLE(24, 3),
      height: 1 + buf.readUIntLE(27, 3)
    };
  }
  if (chunk === 'VP8 ' && buf.length >= 30) {
    return {
      width: buf.readUInt16LE(26) & 0x3fff,
      height: buf.readUInt16LE(28) & 0x3fff
    };
  }
  if (chunk === 'VP8L' && buf.length >= 25) {
    const bits = buf.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1
    };
  }
  return null;
};

const getDimensions = filePath => {
  if (dimensionCache.has(filePath)) return dimensionCache.get(filePath);
  let dims = null;
  try {
    const buf = fs.readFileSync(filePath);
    dims = readPng(buf) || readJpeg(buf) || readGif(buf) || readWebp(buf);
  } catch {
    dims = null;
  }
  dimensionCache.set(filePath, dims);
  return dims;
};

const resolveLocalImage = (src, data) => {
  if (!src || /^(?:https?:|data:|\/\/)/i.test(src)) return null;
  let clean;
  try {
    clean = decodeURIComponent(src.split(/[?#]/)[0]);
  } catch {
    clean = src.split(/[?#]/)[0];
  }

  const candidates = [];
  if (data.path && data.asset_dir) {
    const prefix = `/${data.path}`;
    if (clean.startsWith(prefix)) {
      candidates.push(path.join(data.asset_dir, clean.slice(prefix.length)));
    } else if (!clean.startsWith('/')) {
      candidates.push(path.join(data.asset_dir, clean));
    }
  }
  if (clean.startsWith('/')) {
    candidates.push(path.join(hexo.source_dir, clean.slice(1)));
  }

  return candidates.find(candidate => fs.existsSync(candidate)) || null;
};

const addImageDimensions = (html, data) => {
  if (!html || !html.includes('<img')) return html;
  return html.replace(/<img\b[^>]*>/gi, tag => {
    if (/\b(?:width|height)\s*=/i.test(tag)) return tag;
    const srcMatch = tag.match(/\bsrc=['"]([^'"]+)['"]/i);
    if (!srcMatch) return tag;
    const filePath = resolveLocalImage(srcMatch[1], data);
    if (!filePath) return tag;
    const dims = getDimensions(filePath);
    if (!dims || !dims.width || !dims.height) return tag;
    const extra = ` width="${dims.width}" height="${dims.height}"${/\bdecoding\s*=/i.test(tag) ? '' : ' decoding="async"'}`;
    return tag.replace(/\/?>$/, end => `${extra}${end}`);
  });
};

// Add natural width/height attributes to local images so browsers reserve space
// before loading and avoid Cumulative Layout Shift (CLS).
hexo.extend.filter.register('after_post_render', data => {
  data.content = addImageDimensions(data.content, data);
  if (data.excerpt) data.excerpt = addImageDimensions(data.excerpt, data);
}, 15);
