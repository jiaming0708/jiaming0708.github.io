'use strict';

// Build source/css/icons.css: Font Awesome reduced to the icons this site uses,
// with the fonts embedded. Run it after adding an icon or updating the theme:
//
//   yarn build && yarn icons
//
// Needs hb-subset (brew install harfbuzz).

const { execFileSync } = require('child_process');
const { createHash } = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const yaml = require('js-yaml');

const root = path.join(__dirname, '..');
const publicDir = path.join(root, 'public');
const output = path.join(root, 'source/css/icons.css');

const FONTS = [
  { file: 'fa-solid-900', family: 'Font Awesome 7 Free', weight: 900 },
  { file: 'fa-regular-400', family: 'Font Awesome 7 Free', weight: 400 },
  { file: 'fa-brands-400', family: 'Font Awesome 7 Brands', weight: 400 }
];
const STYLES = { fa: 0, fas: 0, far: 1, fab: 2 };

// --- WOFF2 (https://www.w3.org/TR/WOFF2/) for CFF fonts, which need no table transforms

const KNOWN_TAGS = ('cmap head hhea hmtx maxp name OS/2 post cvt_ fpgm glyf loca prep CFF_ VORG EBDT EBLC gasp hdmx kern LTSH PCLT ' +
  'VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG_ sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx ' +
  'fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill').split(' ').map(tag => tag.replace('_', ' '));

function buildSfnt(flavor, tables) {
  const count = tables.length;
  const power = 2 ** Math.floor(Math.log2(count));
  const head = Buffer.alloc(12 + count * 16);
  head.writeUInt32BE(flavor, 0);
  head.writeUInt16BE(count, 4);
  head.writeUInt16BE(power * 16, 6);
  head.writeUInt16BE(Math.log2(power), 8);
  head.writeUInt16BE((count - power) * 16, 10);

  const body = [];
  let offset = head.length;
  tables.forEach(({ tag, data }, i) => {
    const padded = Buffer.concat([data, Buffer.alloc(-data.length & 3)]);
    let sum = 0;
    for (let j = 0; j < padded.length; j += 4) sum = (sum + padded.readUInt32BE(j)) >>> 0;
    const entry = 12 + i * 16;
    head.write(tag, entry, 'latin1');
    head.writeUInt32BE(sum, entry + 4);
    head.writeUInt32BE(offset, entry + 8);
    head.writeUInt32BE(data.length, entry + 12);
    body.push(padded);
    offset += padded.length;
  });
  return Buffer.concat([head, ...body]);
}

function decodeWoff2(buffer) {
  let pos = 48;
  const readBase128 = () => {
    let value = 0;
    let byte;
    do {
      byte = buffer[pos++];
      value = value * 128 + (byte & 127);
    } while (byte & 128);
    return value;
  };
  const entries = Array.from({ length: buffer.readUInt16BE(12) }, () => {
    const flags = buffer[pos++];
    let tag = KNOWN_TAGS[flags & 63];
    if ((flags & 63) === 63) {
      tag = buffer.toString('latin1', pos, pos + 4);
      pos += 4;
    }
    if (flags >> 6 || tag === 'glyf') throw new Error(`Transformed table ${tag} is not supported`);
    return { tag, length: readBase128() };
  });
  const data = zlib.brotliDecompressSync(buffer.subarray(pos, pos + buffer.readUInt32BE(20)));
  let offset = 0;
  const tables = entries.map(({ tag, length }) => ({ tag, data: data.subarray(offset, offset += length) }));
  return buildSfnt(buffer.readUInt32BE(4), tables.sort((a, b) => (a.tag < b.tag ? -1 : 1)));
}

function encodeWoff2(sfnt) {
  const tables = Array.from({ length: sfnt.readUInt16BE(4) }, (_, i) => {
    const entry = 12 + i * 16;
    const offset = sfnt.readUInt32BE(entry + 8);
    return { tag: sfnt.toString('latin1', entry, entry + 4), data: sfnt.subarray(offset, offset + sfnt.readUInt32BE(entry + 12)) };
  });
  const directory = Buffer.concat(tables.map(({ tag, data }) => {
    const length = [data.length & 127];
    for (let rest = data.length >>> 7; rest; rest >>>= 7) length.unshift((rest & 127) | 128);
    const known = KNOWN_TAGS.indexOf(tag);
    return Buffer.concat([Buffer.from(known < 0 ? [63] : [known]), Buffer.from(known < 0 ? tag : '', 'latin1'), Buffer.from(length)]);
  }));
  const raw = Buffer.concat(tables.map(({ data }) => data));
  const compressed = zlib.brotliCompressSync(raw, {
    params: {
      [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_FONT,
      [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
      [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length
    }
  });
  const size = 48 + directory.length + compressed.length;
  const header = Buffer.alloc(48);
  header.write('wOF2', 0, 'latin1');
  header.writeUInt32BE(sfnt.readUInt32BE(0), 4);
  header.writeUInt32BE(size + (-size & 3), 8);
  header.writeUInt16BE(tables.length, 12);
  header.writeUInt32BE(sfnt.length, 16);
  header.writeUInt32BE(compressed.length, 20);
  return Buffer.concat([header, directory, compressed, Buffer.alloc(-size & 3)]);
}

function subset(woff2, codes, name, dir) {
  const input = path.join(dir, `${name}.otf`);
  const result = path.join(dir, `${name}-subset.otf`);
  fs.writeFileSync(input, decodeWoff2(woff2));
  execFileSync('hb-subset', [input, `--unicodes=${codes.join(',')}`, '--layout-features=', '--no-hinting', '-o', result]);
  return encodeWoff2(fs.readFileSync(result));
}

// --- CSS

function parseRules(css) {
  const rules = [];
  let depth = 0;
  let start = 0;
  let open = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{' && depth++ === 0) open = i;
    if (css[i] === '}' && --depth === 0) {
      rules.push({ selector: css.slice(start, open).trim(), body: css.slice(open + 1, i) });
      start = i + 1;
    }
  }
  return rules;
}

// Keep only the selectors whose classes are all used here, or any of them for :is() lists
function filterRules(rules, used) {
  return rules.map(({ selector, body }) => {
    if (selector.startsWith('@media')) {
      const inner = filterRules(parseRules(body), used);
      return inner && `${selector}{${inner}}`;
    }
    if (selector.startsWith('@keyframes')) return used.has(selector.split(' ')[1]) ? `${selector}{${body}}` : '';
    if (selector.startsWith('@')) return '';
    const kept = selector.split(/,(?![^(]*\))/).filter(item => {
      const classes = item.match(/\.[\w-]+/g);
      if (!classes) return item.startsWith(':');
      return classes[item.includes(':is(') ? 'some' : 'every'](name => used.has(name.slice(1)));
    });
    return kept.length ? `${kept.join(',')}{${body}}` : '';
  }).join('');
}

// --- Find the icons in the built site

function findUsage() {
  const used = new Set(['fa-spin']); // animation behind fa-pulse
  const icons = new Map();
  const cssCodes = new Set();
  for (const file of fs.readdirSync(publicDir, { recursive: true })) {
    if (file === path.join('css', 'icons.css') || !/\.(html|js|css)$/.test(file)) continue;
    const text = fs.readFileSync(path.join(publicDir, file), 'utf8');
    if (file.endsWith('.css')) {
      for (const [, code] of text.matchAll(/content:\s*['"]\\([ef][0-9a-f]{3})['"]/g)) cssCodes.add(code);
      continue;
    }
    for (const [match, style] of text.matchAll(/\b(fa[srb]?)((?: fa-[a-z0-9-]+)+)/g)) {
      match.split(' ').forEach(name => {
        used.add(name);
        if (name !== style) icons.set(`${style} ${name}`, { style, name });
      });
    }
  }
  return { used, icons: [...icons.values()], cssCodes };
}

async function main() {
  if (!fs.existsSync(path.join(publicDir, 'index.html'))) throw new Error('Run "yarn build" first');

  const vendor = yaml.load(fs.readFileSync(path.join(root, 'node_modules/hexo-theme-next/_vendors.yml'), 'utf8')).fontawesome;
  const base = `https://cdnjs.cloudflare.com/ajax/libs/font-awesome/${vendor.version}`;
  const download = async file => {
    const response = await fetch(`${base}/${file}`);
    if (!response.ok) throw new Error(`${response.status} ${response.url}`);
    return Buffer.from(await response.arrayBuffer());
  };

  const cssFile = await download('css/all.min.css');
  const hash = `sha256-${createHash('sha256').update(cssFile).digest('base64')}`;
  if (vendor.integrity && vendor.integrity !== hash) throw new Error('all.min.css does not match the hash in the theme');

  const css = cssFile.toString();
  const license = css.match(/^\/\*![\s\S]*?\*\//)[0];
  const rules = parseRules(css.slice(license.length));
  const codeOf = name => {
    const rule = rules.find(({ selector, body }) => body.startsWith('--fa:') && selector.split(',').includes(`.${name}`));
    return rule && rule.body.match(/\\([0-9a-f]+)/)[1];
  };

  const { used, icons, cssCodes } = findUsage();
  const codes = FONTS.map(() => new Set());
  cssCodes.forEach(code => codes[0].add(code));
  icons.forEach(({ style, name }) => {
    const code = codeOf(name);
    if (code) codes[STYLES[style]].add(code);
  });

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'icons-'));
  const faces = await Promise.all(FONTS.map(async ({ file, family, weight }, i) => {
    if (!codes[i].size) return '';
    const font = subset(await download(`webfonts/${file}.woff2`), [...codes[i]], file, dir);
    console.log(`${file}: ${codes[i].size} icons, ${font.length} bytes`);
    return `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};font-display:block;` +
      `src:url(data:font/woff2;base64,${font.toString('base64')}) format("woff2")}`;
  }));
  fs.rmSync(dir, { recursive: true });

  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, `${license}\n/* Only the icons this site uses. Generated by tools/build-icons.js, do not edit. */\n` +
    `${faces.join('')}${filterRules(rules, used)}\n`);
  console.log(`${path.relative(root, output)}: ${fs.statSync(output).size} bytes`);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
