import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FAQS, PAGES } from '../site/content.mjs';

// Builds the public pages into a scratch folder, as `npm run build` does after vite.
function build(env = {}) {
  const out = mkdtempSync(join(tmpdir(), 'p9-site-'));
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'index.html'), readFileSync('index.html', 'utf8'));
  cpSync('index.html', join(out, 'index.html'));
  execFileSync('node', ['scripts/site-pages.mjs', out], { env: { ...process.env, SITE_URL: '', VERCEL_PROJECT_PRODUCTION_URL: '', ...env }, stdio: 'pipe' });
  return (path) => readFileSync(join(out, path), 'utf8');
}

describe('public pages for search engines and AI assistants', () => {
  const read = build({ SITE_URL: 'https://prompter9.example', SITE_CONTACT_EMAIL: 'hello@prompter9.example', GOOGLE_SITE_VERIFICATION: 'code-1' });

  it('gives every page a short title and description, an address and valid structured data', () => {
    for (const page of PAGES) {
      const html = read(`${page.path.slice(1)}index.html`);
      expect(html).toContain(`<link rel="canonical" href="https://prompter9.example${page.path}">`);
      const title = /<title>(.*?)<\/title>/.exec(html)[1];
      const description = /name="description" content="(.*?)"/.exec(html)[1];
      expect(title.length, page.path).toBeLessThanOrEqual(70);
      expect(description.length, page.path).toBeLessThanOrEqual(160);
      const data = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)[1]);
      expect(data['@graph'].map((n) => n['@type'])).toContain('WebApplication');
      expect(html).not.toContain('__');
      expect(html).toContain(`lang="${page.lang}"`);
    }
  });

  it('marks up the questions for answer engines', () => {
    const data = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(read('faq/index.html'))[1]);
    const faq = data['@graph'].find((n) => n['@type'] === 'FAQPage');
    expect(faq.mainEntity).toHaveLength(FAQS.length);
    expect(faq.mainEntity[0].acceptedAnswer.text.length).toBeGreaterThan(40);
  });

  it('links the English and Tamil pages to each other', () => {
    expect(read('tamil-teleprompter/index.html')).toContain('<link rel="alternate" hreflang="en" href="https://prompter9.example/ai-teleprompter/">');
    expect(read('sitemap.xml')).toContain('hreflang="ta" href="https://prompter9.example/tamil-teleprompter/"');
  });

  it('welcomes AI crawlers, keeps the server private, and points to the sitemap', () => {
    const robots = read('robots.txt');
    for (const bot of ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended']) expect(robots).toContain(`User-agent: ${bot}`);
    expect(robots).toContain('Disallow: /api/');
    expect(robots).toContain('Sitemap: https://prompter9.example/sitemap.xml');
    expect(read('llms.txt')).toMatch(/^# Prompter9\n\n> /);
    expect(read('llms-full.txt')).toContain(FAQS[0][1]);
  });

  it('fills in the app page: address, data and search verification', () => {
    const app = read('index.html');
    expect(app).toContain('<link rel="canonical" href="https://prompter9.example/" />');
    expect(app).toContain('<meta name="google-site-verification" content="code-1" />');
    expect(app).toContain('application/ld+json');
    expect(app).not.toContain('__SITE__');
  });

  it('shows the contact email only when one is set', () => {
    expect(read('privacy/index.html')).toContain('mailto:hello@prompter9.example');
    const bare = build();
    expect(bare('privacy/index.html')).not.toContain('mailto:');
    expect(bare('robots.txt')).not.toContain('Sitemap:');
  });
});
