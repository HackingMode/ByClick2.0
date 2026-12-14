import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'front-end', 'public');
const CSS_DIR = path.join(PUBLIC_DIR, 'css');
const FONTS_DIR = path.join(PUBLIC_DIR, 'fonts');
const VENDOR_DIR = path.join(PUBLIC_DIR, 'vendor');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyDirRecursive(src, dest) {
  ensureDir(dest);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function getRelativePublicPrefix(htmlRelativePath) {
  const normalized = htmlRelativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const dir = path.posix.dirname(normalized);
  if (!dir || dir === '.') return '';
  const depth = dir.split('/').filter(Boolean).length;
  return '../'.repeat(depth);
}

function rewriteHtmlToLocalStyles(html, htmlRelativePath) {
  const prefix = getRelativePublicPrefix(htmlRelativePath);
  let out = html;

  out = out.replace(/^[ \t]*<link[^>]+rel=["']preconnect["'][^>]+fonts\.g(?:oogleapis|static)\.com[^>]*>\r?\n?/gim, '');

  const hasTailwindCdn = /cdn\.tailwindcss\.com/i.test(out);
  out = out.replace(/^[ \t]*<script[^>]+src=["']https:\/\/cdn\.tailwindcss\.com[^"']*["'][^>]*><\/script>\r?\n?/gim, '');
  out = out.replace(/^[ \t]*<script[^>]+id=["']tailwind-config["'][^>]*>[\s\S]*?<\/script>\r?\n?/gim, '');

  const hasGoogleFonts = /https:\/\/fonts\.googleapis\.com\/css2?/i.test(out);
  let injectedFonts = false;
  out = out.replace(
    /^[ \t]*<link[^>]+href=["']https:\/\/fonts\.googleapis\.com\/css2?[^"']*["'][^>]*>\r?\n?/gim,
    (match) => {
      if (!injectedFonts) {
        injectedFonts = true;
        const indentMatch = match.match(/^([ \t]*)/);
        const indent = indentMatch ? indentMatch[1] : '  ';
        const fontsLink = `${indent}<link rel="stylesheet" href="${prefix}css/byclick-fonts.css">\n`;
        const tailwindLink = hasTailwindCdn
          ? `${indent}<link rel="stylesheet" href="${prefix}css/byclick-tailwind.css">\n`
          : '';
        return `${fontsLink}${tailwindLink}`;
      }
      return '';
    },
  );

  if (hasTailwindCdn && !hasGoogleFonts) {
    out = out.replace(
      /<\/head>/i,
      `  <link rel="stylesheet" href="${prefix}css/byclick-fonts.css">\n  <link rel="stylesheet" href="${prefix}css/byclick-tailwind.css">\n</head>`,
    );
  }

  out = out.replace(
    /https:\/\/cdnjs\.cloudflare\.(?:cloudflare\.)?com\/ajax\/libs\/font-awesome\/[^"']+\/css\/all\.min\.css/gi,
    `${prefix}vendor/fontawesome/css/all.min.css`,
  );

  out = out.replace(
    /<link([^>]*?)href=["']https:\/\/unpkg\.com\/leaflet@[^"']+\/dist\/leaflet\.css["']([^>]*?)>/gi,
    `<link rel="stylesheet" href="${prefix}vendor/leaflet/leaflet.css">`,
  );
  out = out.replace(
    /<script([^>]*?)src=["']https:\/\/unpkg\.com\/leaflet@[^"']+\/dist\/leaflet\.js["']([^>]*?)><\/script>/gi,
    `<script src="${prefix}vendor/leaflet/leaflet.js"></script>`,
  );

  out = out.replace(
    /https:\/\/cdn\.jsdelivr\.net\/npm\/chart\.js(?:@[^"']*)?/gi,
    `${prefix}vendor/chartjs/chart.umd.min.js`,
  );

  return out;
}

function rewriteCssToLocal(cssContent) {
  let out = cssContent;
  out = out.replace(
    /@import\s+url\(['"]https:\/\/fonts\.googleapis\.com\/css2[^'"]+['"]\);?/gi,
    "@import url('./byclick-fonts.css');",
  );
  out = out.replace(
    /https:\/\/images\.unsplash\.com\/photo-1600596542815-ffad4c1539a9[^'")\s]*/gi,
    '../images/luanda-baia.jpg',
  );
  out = out.replace(
    /https:\/\/images\.unsplash\.com\/photo-[^'")\s]*/gi,
    '../images/marketplace-africa.jpg',
  );
  return out;
}

function buildLocalFontsCss() {
  ensureDir(CSS_DIR);
  ensureDir(FONTS_DIR);

  const fontSpecs = [
    { pkg: 'instrument-sans', weights: ['400', '500', '600', '700'] },
    { pkg: 'red-hat-text', weights: ['400', '500', '600', '700'] },
    { pkg: 'red-hat-mono', weights: ['400', '500', '600'] },
    { pkg: 'plus-jakarta-sans', weights: ['300', '400', '500', '600', '700', '800'] },
    { pkg: 'fraunces', weights: ['400', '600', '700'] },
    { pkg: 'inter', weights: ['300', '400', '500', '600', '700'] },
    { pkg: 'dm-sans', weights: ['400', '500', '600', '700'] },
    { pkg: 'dm-serif-display', weights: ['400', '400-italic'] },
  ];

  const cssChunks = [
    '/* ByClick Local Typography & Icon Fonts (sem dependências externas) */',
  ];

  for (const { pkg, weights } of fontSpecs) {
    const pkgDir = path.join(ROOT, 'node_modules', '@fontsource', pkg);
    const destPkgFontDir = path.join(FONTS_DIR, pkg);
    ensureDir(destPkgFontDir);

    for (const w of weights) {
      for (const subset of ['latin-ext', 'latin']) {
        const subsetCssFile = path.join(pkgDir, `${subset}-${w}.css`);
        const fallbackCssFile = path.join(pkgDir, `${w}.css`);
        const sourceCss = fs.existsSync(subsetCssFile)
          ? fs.readFileSync(subsetCssFile, 'utf8')
          : fs.existsSync(fallbackCssFile)
            ? fs.readFileSync(fallbackCssFile, 'utf8')
            : '';

        if (!sourceCss) continue;

        // Extrair apenas blocos @font-face para latin / latin-ext quando lido do ficheiro combinado
        const blockRegex = /(?:\/\*[^*]*\*\/\s*)?@font-face\s*\{[^}]+\}/g;
        const blocks = sourceCss.match(blockRegex) || [];
        for (const block of blocks) {
          if (
            !fs.existsSync(subsetCssFile) &&
            !block.includes(`${pkg}-latin-`) &&
            !block.includes(`${pkg}-latin-ext-`)
          ) {
            continue;
          }
          if (fs.existsSync(subsetCssFile) === false && subset === 'latin') {
            // já processado no loop anterior para latin-ext; evitar duplicar blocos combinados
            continue;
          }

          let updatedBlock = block.replace(
            /src:\s*url\(\.\/files\/([^)]+\.woff2)\)\s*format\('woff2'\)(?:,\s*url\([^)]+\)\s*format\('woff'\))?;/g,
            (_m, woff2Name) => {
              const srcFile = path.join(pkgDir, 'files', woff2Name);
              const destFile = path.join(destPkgFontDir, woff2Name);
              if (fs.existsSync(srcFile)) {
                fs.copyFileSync(srcFile, destFile);
              }
              return `src: url('../fonts/${pkg}/${woff2Name}') format('woff2');`;
            },
          );
          cssChunks.push(updatedBlock);
        }
      }
    }
  }

  // Material Symbols Outlined
  const msSrc = path.join(ROOT, 'node_modules', 'material-symbols', 'material-symbols-outlined.woff2');
  const msDest = path.join(FONTS_DIR, 'material-symbols-outlined.woff2');
  if (fs.existsSync(msSrc)) {
    fs.copyFileSync(msSrc, msDest);
  }
  cssChunks.push(`@font-face {
  font-family: "Material Symbols Outlined";
  font-style: normal;
  font-weight: 100 700;
  font-display: block;
  src: url("../fonts/material-symbols-outlined.woff2") format("woff2");
}
.material-symbols-outlined {
  font-family: "Material Symbols Outlined";
  font-weight: normal;
  font-style: normal;
  font-size: 24px;
  line-height: 1;
  letter-spacing: normal;
  text-transform: none;
  white-space: nowrap;
  word-wrap: normal;
  direction: ltr;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
  font-feature-settings: "liga";
}
.material-symbols-outlined:not(.hidden) {
  display: inline-block;
}
`);

  fs.writeFileSync(path.join(CSS_DIR, 'byclick-fonts.css'), cssChunks.join('\n\n') + '\n', 'utf8');
  console.log('Generated front-end/public/css/byclick-fonts.css');
}

function syncVendorLibraries() {
  // Font Awesome 6.5.2
  const faDest = path.join(VENDOR_DIR, 'fontawesome');
  ensureDir(path.join(faDest, 'css'));
  fs.copyFileSync(
    path.join(ROOT, 'node_modules', '@fortawesome', 'fontawesome-free', 'css', 'all.min.css'),
    path.join(faDest, 'css', 'all.min.css'),
  );
  copyDirRecursive(
    path.join(ROOT, 'node_modules', '@fortawesome', 'fontawesome-free', 'webfonts'),
    path.join(faDest, 'webfonts'),
  );

  // Leaflet 1.9.4
  const leafletDest = path.join(VENDOR_DIR, 'leaflet');
  ensureDir(leafletDest);
  fs.copyFileSync(
    path.join(ROOT, 'node_modules', 'leaflet', 'dist', 'leaflet.css'),
    path.join(leafletDest, 'leaflet.css'),
  );
  fs.copyFileSync(
    path.join(ROOT, 'node_modules', 'leaflet', 'dist', 'leaflet.js'),
    path.join(leafletDest, 'leaflet.js'),
  );
  copyDirRecursive(
    path.join(ROOT, 'node_modules', 'leaflet', 'dist', 'images'),
    path.join(leafletDest, 'images'),
  );

  // Chart.js 4
  const chartDest = path.join(VENDOR_DIR, 'chartjs');
  ensureDir(chartDest);
  fs.copyFileSync(
    path.join(ROOT, 'node_modules', 'chart.js', 'dist', 'chart.umd.min.js'),
    path.join(chartDest, 'chart.umd.min.js'),
  );
  console.log('Synced local vendor libraries (FontAwesome, Leaflet, Chart.js)');
}

function buildTailwindCss() {
  const twBin = path.join(
    ROOT,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'tailwindcss.cmd' : 'tailwindcss',
  );
  execFileSync(
    twBin,
    [
      '-c',
      path.join(ROOT, 'tailwind.config.cjs'),
      '-i',
      path.join(ROOT, 'src', 'styles', 'tailwind.input.css'),
      '-o',
      path.join(CSS_DIR, 'byclick-tailwind.css'),
      '--minify',
    ],
    { stdio: 'inherit', shell: process.platform === 'win32' },
  );
  console.log('Compiled front-end/public/css/byclick-tailwind.css');
}

function walkFiles(dir, extRegex) {
  const res = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'vendor' || entry.name === 'fonts') continue;
      res.push(...walkFiles(full, extRegex));
    } else if (extRegex.test(entry.name)) {
      res.push(full);
    }
  }
  return res;
}

function rewritePublicFiles() {
  let htmlChanged = 0;
  for (const file of walkFiles(PUBLIC_DIR, /\.html$/i)) {
    const rel = path.relative(PUBLIC_DIR, file);
    const orig = fs.readFileSync(file, 'utf8');
    const next = rewriteHtmlToLocalStyles(orig, rel);
    if (next !== orig) {
      fs.writeFileSync(file, next, 'utf8');
      htmlChanged++;
    }
  }

  let cssChanged = 0;
  for (const file of walkFiles(PUBLIC_DIR, /\.css$/i)) {
    const base = path.basename(file);
    if (base === 'byclick-fonts.css' || base === 'byclick-tailwind.css') continue;
    const orig = fs.readFileSync(file, 'utf8');
    const next = rewriteCssToLocal(orig);
    if (next !== orig) {
      fs.writeFileSync(file, next, 'utf8');
      cssChanged++;
    }
  }

  console.log(`Updated ${htmlChanged} HTML files and ${cssChanged} CSS files to use local styles.`);
}

buildLocalFontsCss();
syncVendorLibraries();
rewritePublicFiles();
buildTailwindCss();
