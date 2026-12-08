import path from 'node:path';

/**
 * Calcula o prefixo relativo entre o diretório de um ficheiro HTML em `front-end/public`
 * e a raiz de `front-end/public` (ex.: '', '../', '../../').
 */
export function getRelativePublicPrefix(htmlRelativePath: string): string {
  const normalized = htmlRelativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const dir = path.posix.dirname(normalized);
  if (!dir || dir === '.') return '';
  const depth = dir.split('/').filter(Boolean).length;
  return '../'.repeat(depth);
}

/**
 * Substitui tags externas (Tailwind CDN, tailwind-config inline, Google Fonts,
 * Font Awesome CDN, Leaflet CDN, Chart.js CDN) por ficheiros CSS/JS locais.
 */
export function rewriteHtmlToLocalStyles(html: string, htmlRelativePath: string): string {
  const prefix = getRelativePublicPrefix(htmlRelativePath);
  let out = html;

  // 1. Remover preconnect para Google Fonts
  out = out.replace(/^[ \t]*<link[^>]+rel=["']preconnect["'][^>]+fonts\.g(?:oogleapis|static)\.com[^>]*>\r?\n?/gim, '');

  // 2. Substituir Tailwind CDN + <script id="tailwind-config"> pelo CSS local compilado
  const hasTailwindCdn = /cdn\.tailwindcss\.com/i.test(out);
  out = out.replace(/^[ \t]*<script[^>]+src=["']https:\/\/cdn\.tailwindcss\.com[^"']*["'][^>]*><\/script>\r?\n?/gim, '');
  out = out.replace(/^[ \t]*<script[^>]+id=["']tailwind-config["'][^>]*>[\s\S]*?<\/script>\r?\n?/gim, '');

  // 3. Substituir links do Google Fonts (mantendo um único link para css/byclick-fonts.css)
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

  // Caso exista Tailwind CDN sem link do Google Fonts
  if (hasTailwindCdn && !hasGoogleFonts) {
    out = out.replace(
      /<\/head>/i,
      `  <link rel="stylesheet" href="${prefix}css/byclick-fonts.css">\n  <link rel="stylesheet" href="${prefix}css/byclick-tailwind.css">\n</head>`,
    );
  }

  // 4. Substituir Font Awesome CDN (incluindo domínio com gralha cloudflare.cloudflare)
  out = out.replace(
    /https:\/\/cdnjs\.cloudflare\.(?:cloudflare\.)?com\/ajax\/libs\/font-awesome\/[^"']+\/css\/all\.min\.css/gi,
    `${prefix}vendor/fontawesome/css/all.min.css`,
  );

  // 5. Substituir Leaflet CSS/JS CDN (e remover integrity/crossorigin do CDN)
  out = out.replace(
    /<link([^>]*?)href=["']https:\/\/unpkg\.com\/leaflet@[^"']+\/dist\/leaflet\.css["']([^>]*?)>/gi,
    `<link rel="stylesheet" href="${prefix}vendor/leaflet/leaflet.css">`,
  );
  out = out.replace(
    /<script([^>]*?)src=["']https:\/\/unpkg\.com\/leaflet@[^"']+\/dist\/leaflet\.js["']([^>]*?)><\/script>/gi,
    `<script src="${prefix}vendor/leaflet/leaflet.js"></script>`,
  );

  // 6. Substituir Chart.js CDN
  out = out.replace(
    /https:\/\/cdn\.jsdelivr\.net\/npm\/chart\.js(?:@[^"']*)?/gi,
    `${prefix}vendor/chartjs/chart.umd.min.js`,
  );

  return out;
}

/**
 * Substitui @import externo do Google Fonts e imagens Unsplash em ficheiros CSS locais.
 */
export function rewriteCssToLocal(cssContent: string): string {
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
