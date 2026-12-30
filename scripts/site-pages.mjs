// Builds Prompter9's public pages after `vite build`, into dist/:
//   ai-teleprompter/, tamil-teleprompter/, how-to-use/, faq/, privacy/, terms/  (plain HTML)
//   sitemap.xml, robots.txt, llms.txt, llms-full.txt                         (for crawlers and AI)
// and fills in the app page's (index.html) address, structured data and search verification.
//
// Settings (Vercel > Settings > Environment Variables; none is a secret):
//   SITE_URL                  your address, e.g. https://prompter9.in (Vercel's production
//                             address is used when this is empty)
//   SITE_CONTACT_EMAIL        shown on the Privacy and Terms pages
//   GOOGLE_SITE_VERIFICATION  the code from Google Search Console (HTML tag method)
//   BING_SITE_VERIFICATION    the code from Bing Webmaster Tools
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRAND, FAQS, FEATURES, PAGES, STEPS } from '../site/content.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pagesOnly = process.argv.includes('--pages-only'); // for `npm run dev` (vite.config.js)
const dist = resolve(root, process.argv.slice(2).find((a) => !a.startsWith('--')) || 'dist');
if (!pagesOnly && !existsSync(join(dist, 'index.html'))) {
  console.error('[site] Run vite build first.');
  process.exit(1);
}

const env = process.env;
const host = env.SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '');
const SITE = host.replace(/\/$/, '');
if (!SITE) console.warn('[site] SITE_URL is not set: pages use relative addresses. Set it in Vercel for the strongest SEO.');
const at = (path) => `${SITE}${path}`;
const contact = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(env.SITE_CONTACT_EMAIL || '') ? env.SITE_CONTACT_EMAIL : '';
const today = new Date().toISOString().slice(0, 10);
const updated = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** Page HTML as readable plain text with its line breaks, for llms-full.txt. */
const plain = (html) =>
  html
    .replace(/<li><h3>(.*?)<\/h3><p>(.*?)<\/p><\/li>/g, '\n- $1: $2\n')
    .replace(/<h2[^>]*>/g, '\n### ').replace(/<h3[^>]*>/g, '\n').replace(/<li>/g, '\n- ')
    .replace(/<\/(h2|h3|p|li|summary)>/g, '\n')
    .replace(/<[^>]+>/g, '').replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const IMAGE = at('/og-image.png');
const LOCALE = { en: 'en_IN', ta: 'ta_IN' };

// Structured data (schema.org). One graph per page, linked by @id.
const ORG = { '@type': 'Organization', '@id': at('/#org'), name: BRAND.maker, alternateName: BRAND.makerShort, ...(SITE && { url: at('/') }), logo: at('/icon-512.png') };
const SITE_NODE = { '@type': 'WebSite', '@id': at('/#website'), name: BRAND.name, url: at('/'), inLanguage: ['en', 'ta'], publisher: { '@id': at('/#org') } };
const APP = {
  '@type': 'WebApplication',
  '@id': at('/#app'),
  name: BRAND.name,
  url: at('/'),
  description: BRAND.summary,
  applicationCategory: 'MultimediaApplication',
  applicationSubCategory: 'Teleprompter',
  operatingSystem: 'Web browser on Android, iOS, iPadOS, Windows, macOS and Linux',
  browserRequirements: 'Requires a modern browser with camera and microphone access',
  inLanguage: ['en', 'ta', 'hi', 'te', 'kn', 'ml', 'bn', 'mr', 'gu', 'pa', 'or', 'as', 'ur', 'sa', 'ne', 'kok', 'mai', 'sd', 'ks', 'doi', 'mni', 'sat', 'brx'],
  featureList: FEATURES.map(([t, d]) => `${t}: ${d}`),
  screenshot: IMAGE,
  image: IMAGE,
  author: { '@id': at('/#org') },
  publisher: { '@id': at('/#org') },
};
const crumbs = (page) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: BRAND.name, item: at('/') },
    { '@type': 'ListItem', position: 2, name: page.h1, item: at(page.path) },
  ],
});
function graph(page) {
  const webPage = { '@type': page.schema === 'faq' ? 'FAQPage' : 'WebPage', '@id': `${at(page.path)}#page`, url: at(page.path), name: page.title, description: page.description, inLanguage: page.lang, isPartOf: { '@id': at('/#website') }, about: { '@id': at('/#app') }, primaryImageOfPage: IMAGE, dateModified: today };
  if (page.schema === 'faq') webPage.mainEntity = FAQS.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }));
  const nodes = [ORG, SITE_NODE, APP, webPage, crumbs(page)];
  if (page.schema === 'howto') nodes.push({ '@type': 'HowTo', name: page.h1, description: page.description, totalTime: 'PT10M', tool: [{ '@type': 'HowToTool', name: 'A phone, tablet or computer with a camera' }], step: STEPS.map(([name, t], i) => ({ '@type': 'HowToStep', position: i + 1, name, text: t, url: `${at(page.path)}#step-${i + 1}` })) });
  if (page.path === '/ai-teleprompter/' || page.path === '/tamil-teleprompter/') nodes.push({ '@type': 'FAQPage', '@id': `${at(page.path)}#faq`, mainEntity: FAQS.slice(0, 6).map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': nodes }).replace(/</g, '\\u003c');
}

const NAV = [['/ai-teleprompter/', 'Features'], ['/how-to-use/', 'How to use'], ['/faq/', 'FAQ'], ['/tamil-teleprompter/', 'தமிழ்']];
const FOOT = [['/ai-teleprompter/', 'About Prompter9'], ['/how-to-use/', 'How to use'], ['/faq/', 'FAQ'], ['/tamil-teleprompter/', 'தமிழ் டெலிப்ராம்ப்டர்'], ['/privacy/', 'Privacy Policy'], ['/terms/', 'Terms of Use']];

/** The teleprompter in the hero: the line being read sits in the reading band. */
const prompter = (lang) => {
  const lines = lang === 'ta'
    ? ['வணக்கம்!', 'கேமராவைப் பாருங்கள்.', 'நீங்கள் பேசினால், வரிகள் உங்களுடன் நகரும்.', 'நிறுத்தினால், அவை காத்திருக்கும்.', 'ஒரே பதிவு. உங்கள் கதை.']
    : ['Hello, and welcome.', 'Look into the lens.', 'Speak, and the words keep pace with you.', 'Pause, and they wait for you.', 'One take. Your story.'];
  return `<figure class="prompter" aria-label="${lang === 'ta' ? 'Prompter9 டெலிப்ராம்ப்டர் மாதிரி' : 'A Prompter9 teleprompter'}"><div class="prompter-lines">${lines.map((l, i) => `<p${i === 2 ? ' class="now"' : ''}>${l}</p>`).join('')}</div></figure>`;
};

function html(page) {
  const ta = page.lang === 'ta';
  const body = page.body({ contact }).replace(/__UPDATED__/g, updated);
  const alt = page.alternate
    ? [[page.lang, page.path], [page.lang === 'en' ? 'ta' : 'en', page.alternate], ['x-default', page.lang === 'en' ? page.path : page.alternate]].map(([l, p]) => `<link rel="alternate" hreflang="${l}" href="${at(p)}">`).join('\n')
    : '';
  const open = ta ? 'Prompter9-ஐத் திறக்கவும்' : 'Open Prompter9';
  const legal = page.path === '/privacy/' || page.path === '/terms/';
  return `<!doctype html>
<html lang="${page.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.title)}</title>
<meta name="description" content="${esc(page.description)}">
<link rel="canonical" href="${at(page.path)}">
${alt}
<meta name="robots" content="${legal ? 'index, follow' : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'}">
<meta name="author" content="${BRAND.maker}">
<meta name="theme-color" content="#FBFAFE">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${BRAND.name}">
<meta property="og:title" content="${esc(page.title)}">
<meta property="og:description" content="${esc(page.description)}">
<meta property="og:url" content="${at(page.path)}">
<meta property="og:image" content="${IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(BRAND.tagline)}">
<meta property="og:locale" content="${LOCALE[page.lang]}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(page.title)}">
<meta name="twitter:description" content="${esc(page.description)}">
<meta name="twitter:image" content="${IMAGE}">
<link rel="icon" type="image/png" href="/favicon.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/site/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site/site.css">
<script type="application/ld+json">${graph(page)}</script>
</head>
<body>
<a class="skip" href="#main">${ta ? 'உள்ளடக்கத்துக்குச் செல்' : 'Skip to content'}</a>
<header class="bar">
<a class="brand" href="/ai-teleprompter/" aria-label="Prompter9 home"><img src="/icon-192.png" alt="" width="32" height="32"><span>PROMPTER9</span></a>
<nav aria-label="${ta ? 'பக்கங்கள்' : 'Pages'}">${NAV.map(([h, l]) => `<a href="${h}"${h === page.path ? ' aria-current="page"' : ''}${h.includes('tamil') ? ' lang="ta"' : ''}>${l}</a>`).join('')}</nav>
<a class="cta small" href="/">${open}</a>
</header>
<main id="main">
<article>
<header class="${page.hero ? 'hero' : 'top'}">
<div>
<p class="crumbs"><a href="/ai-teleprompter/">Prompter9</a> <span aria-hidden="true">/</span> ${esc(page.h1)}</p>
<h1>${page.h1}</h1>
<p class="lead">${page.lead.replace(/__UPDATED__/g, updated)}</p>
${page.hero ? `<p><a class="cta" href="/">${open}</a></p>` : ''}
</div>
${page.hero ? prompter(page.lang) : ''}
</header>
${body}
${legal ? '' : `<aside class="end"><h2>${ta ? 'உங்கள் முதல் பதிவைத் தொடங்குங்கள்' : 'Record your first take'}</h2><p>${ta ? 'Google மூலம் அல்லது மின்னஞ்சல் மூலம் ஒரு நிமிடத்தில் தொடங்கலாம்.' : 'Continue with Google or your email, and start in less than a minute.'}</p><a class="cta" href="/">${open}</a></aside>`}
</article>
</main>
<footer class="foot">
<nav aria-label="${ta ? 'மேலும்' : 'More'}">${FOOT.map(([h, l]) => `<a href="${h}"${h.includes('tamil') ? ' lang="ta"' : ''}>${l}</a>`).join('')}</nav>
<p>Prompter9 is made by ${BRAND.maker}.</p>
</footer>
</body>
</html>
`;
}

// The pages.
mkdirSync(join(dist, 'site'), { recursive: true });
copyFileSync(join(root, 'site', 'site.css'), join(dist, 'site', 'site.css'));
const fonts = dirname(createRequire(join(root, 'package.json')).resolve('@fontsource-variable/archivo/package.json'));
copyFileSync(join(fonts, 'files', 'archivo-latin-wght-normal.woff2'), join(dist, 'site', 'archivo.woff2'));
const tamil = dirname(createRequire(join(root, 'package.json')).resolve('@fontsource-variable/noto-sans-tamil/package.json'));
copyFileSync(join(tamil, 'files', 'noto-sans-tamil-tamil-wght-normal.woff2'), join(dist, 'site', 'tamil.woff2'));
for (const page of PAGES) {
  mkdirSync(join(dist, page.path), { recursive: true });
  writeFileSync(join(dist, page.path, 'index.html'), html(page));
}

// The app page: its address, structured data and search verification.
if (!pagesOnly) {
let app = readFileSync(join(dist, 'index.html'), 'utf8');
const verify = [
  env.GOOGLE_SITE_VERIFICATION && `<meta name="google-site-verification" content="${esc(env.GOOGLE_SITE_VERIFICATION)}" />`,
  env.BING_SITE_VERIFICATION && `<meta name="msvalidate.01" content="${esc(env.BING_SITE_VERIFICATION)}" />`,
].filter(Boolean).join('\n    ');
app = app
  .replace(/__SITE__/g, SITE)
  .replace('<!--verify-->', verify)
  .replace('<!--schema-->', `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': [ORG, SITE_NODE, APP] }).replace(/</g, '\\u003c')}</script>`);
writeFileSync(join(dist, 'index.html'), app);
}

// sitemap.xml, with the English and Tamil pages linked to each other.
const urls = [{ path: '/', priority: '1.0' }, ...PAGES.map((p) => ({ path: p.path, priority: p.path.match(/privacy|terms/) ? '0.3' : '0.8', page: p }))];
writeFileSync(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.map(({ path, priority, page }) => `  <url>
    <loc>${at(path)}</loc>
    <lastmod>${today}</lastmod>
    <priority>${priority}</priority>${page?.alternate ? `
    <xhtml:link rel="alternate" hreflang="${page.lang}" href="${at(page.path)}"/>
    <xhtml:link rel="alternate" hreflang="${page.lang === 'en' ? 'ta' : 'en'}" href="${at(page.alternate)}"/>` : ''}
  </url>`).join('\n')}
</urlset>
`);

// robots.txt: search engines and AI assistants are welcome on the public pages; the server's
// private addresses are not for anyone.
const AI_BOTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot', 'Applebot-Extended', 'Bingbot', 'Googlebot', 'DuckAssistBot', 'meta-externalagent', 'CCBot', 'Amazonbot', 'YouBot', 'cohere-ai', 'MistralAI-User'];
writeFileSync(join(dist, 'robots.txt'), `# Prompter9: public pages are open to search engines and AI assistants.
User-agent: *
Allow: /
Disallow: /api/

${AI_BOTS.map((b) => `User-agent: ${b}`).join('\n')}
Allow: /
Disallow: /api/
${SITE ? `\nSitemap: ${at('/sitemap.xml')}\n` : ''}`);

// llms.txt (https://llmstxt.org): a short map of the site for AI assistants, and llms-full.txt
// with every public page as plain text.
writeFileSync(join(dist, 'llms.txt'), `# ${BRAND.name}

> ${BRAND.summary}

${BRAND.name} is made by ${BRAND.maker} (${BRAND.makerShort}), India. Open the app at ${at('/')}.

## Pages

${PAGES.map((p) => `- [${p.h1}](${at(p.path)}): ${p.description}`).join('\n')}

## Key facts

${FEATURES.map(([t, d]) => `- ${t}: ${d}`).join('\n')}

## Optional

- [Everything on one page, as plain text](${at('/llms-full.txt')})
`);
writeFileSync(join(dist, 'llms-full.txt'), `# ${BRAND.name}: ${BRAND.tagline}

${BRAND.summary}

${PAGES.map((p) => `## ${p.h1}\n\nAddress: ${at(p.path)}\n\n${text(p.lead.replace(/__UPDATED__/g, updated))}\n\n${plain(p.body({ contact }).replace(/__UPDATED__/g, updated))}`).join('\n\n')}

## Questions and answers

${FAQS.map(([q, a]) => `### ${q}\n\n${a}`).join('\n\n')}
`);

console.log(`[site] ${PAGES.length} public pages, sitemap.xml, robots.txt and llms.txt written${SITE ? ` for ${SITE}` : ''}.`);
