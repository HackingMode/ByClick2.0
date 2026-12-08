import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getRelativePublicPrefix,
  rewriteCssToLocal,
  rewriteHtmlToLocalStyles,
} from './localAssets';

test('getRelativePublicPrefix calculates depth relative to front-end/public', () => {
  assert.equal(getRelativePublicPrefix('index.html'), '');
  assert.equal(getRelativePublicPrefix('vitrine/index.html'), '../');
  assert.equal(getRelativePublicPrefix('cadastro/cadastro_empresa/index.html'), '../../');
  assert.equal(getRelativePublicPrefix('paineis/painel_vendedor/painel_vendedor.html'), '../../');
});

test('rewriteHtmlToLocalStyles replaces Tailwind CDN, Google Fonts, FontAwesome, Leaflet and Chart.js', () => {
  const sample = `<!DOCTYPE html>
<html>
<head>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <script src="https://cdn.tailwindcss.com?plugins=forms,container-queries"></script>
  <script id="tailwind-config">globalThis.tailwind = {};</script>
  <link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;700&display=swap" rel="stylesheet">
  <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght@100..700&display=block" rel="stylesheet">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css">
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-abc=" crossorigin="">
  <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
</head>
<body>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-xyz=" crossorigin=""></script>
</body>
</html>`;

  const result = rewriteHtmlToLocalStyles(sample, 'cadastro/cadastro_empresa/index.html');
  assert.equal(/cdn\.tailwindcss\.com|fonts\.googleapis|fonts\.gstatic|cdnjs\.cloudflare|unpkg\.com|cdn\.jsdelivr/.test(result), false);
  assert.ok(result.includes('../../css/byclick-fonts.css'));
  assert.ok(result.includes('../../css/byclick-tailwind.css'));
  assert.ok(result.includes('../../vendor/fontawesome/css/all.min.css'));
  assert.ok(result.includes('../../vendor/leaflet/leaflet.css'));
  assert.ok(result.includes('../../vendor/leaflet/leaflet.js'));
  assert.ok(result.includes('../../vendor/chartjs/chart.umd.min.js'));
});

test('rewriteCssToLocal replaces Google Fonts @import and Unsplash backgrounds', () => {
  const css = `@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;700&display=swap');
.hero { background-image: url('https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?q=80&w=1200'); }`;
  const result = rewriteCssToLocal(css);
  assert.ok(result.includes("@import url('./byclick-fonts.css');"));
  assert.ok(result.includes('../images/marketplace-africa.jpg'));
  assert.equal(/https:\/\//.test(result), false);
});
