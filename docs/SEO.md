# SEO, GEO and AEO

Prompter9 itself sits behind sign-in, so search engines and AI assistants could only ever see a
login form. Version 3.7 gives them real pages to read, built with every `npm run build`
(`scripts/site-pages.mjs`, content in `site/content.mjs`):

| Address | What it is for |
|---|---|
| `/ai-teleprompter/` | The main page: what Prompter9 is, features, how it works, who it is for |
| `/tamil-teleprompter/` | The same in Tamil, for Tamil searches |
| `/how-to-use/` | Step-by-step guide (HowTo data) |
| `/faq/` | 13 questions, each answered in its first sentence (FAQPage data) |
| `/privacy/`, `/terms/` | Needed by Google sign-in and the Play Store, and trusted by search engines |

## What each part does

- **SEO (search engines).** Each page has its own title and description (under 160
  characters), a canonical address, Open Graph and X cards with a 1200 × 630 picture, English
  and Tamil linked with `hreflang`, breadcrumbs, and schema.org data (Organization, WebSite,
  WebApplication, FAQPage, HowTo). `sitemap.xml` lists every page; the pages are plain HTML with
  no JavaScript, so they load fast and every crawler reads them. The app page has the same data
  and a no-JavaScript summary with links.
- **AEO (answer engines: Google's answer boxes, voice assistants).** Questions are headings and
  their answers start with the direct answer in one or two sentences, marked up as FAQPage.
- **GEO (generative AI: ChatGPT, Claude, Perplexity, Gemini, Copilot).** `robots.txt` welcomes
  their crawlers by name (GPTBot, OAI-SearchBot, ClaudeBot, Claude-SearchBot, PerplexityBot,
  Google-Extended, Applebot-Extended and others) and keeps `/api/` private. `llms.txt` gives
  them a short map of the site and `llms-full.txt` every page as plain text. The facts are
  stated the same way everywhere (maker, languages, devices, features), which is what AI
  assistants quote.

## Settings in Vercel (none is a secret)

| Name | Value |
|---|---|
| `SITE_URL` | Your address, e.g. `https://prompter9.in`. Empty: Vercel's production address |
| `SITE_CONTACT_EMAIL` | Shown on the Privacy and Terms pages |
| `GOOGLE_SITE_VERIFICATION` | From Google Search Console, HTML tag method: only the code |
| `BING_SITE_VERIFICATION` | From Bing Webmaster Tools, HTML tag method: only the code |

Redeploy after changing them.

## After the first deploy

1. **Google Search Console** (<https://search.google.com/search-console>): add the site, verify
   with the tag above, and submit `https://<your site>/sitemap.xml`. Then *URL inspection* >
   *Request indexing* for `/ai-teleprompter/` and `/tamil-teleprompter/`.
2. **Bing Webmaster Tools** (<https://www.bing.com/webmasters>): import from Search Console.
   Bing also feeds ChatGPT search and Copilot.
3. Check the data at <https://search.google.com/test/rich-results> and
   <https://validator.schema.org/>.
4. Check sharing cards by pasting the link into WhatsApp or LinkedIn's Post Inspector.

## What brings visitors over time

Pages help search engines understand Prompter9, but rankings come from people and other sites
mentioning it. The steps that matter most: a custom domain (`prompter9.in` rather than a
`vercel.app` address), links from the 7MPS website and your social profiles, a YouTube video
showing AI Auto Sync with a link in the description, and listing it on the Play Store
(`docs/PLAY-STORE.md`). When you add a feature, add it to `site/content.mjs` so the pages, FAQ
and `llms.txt` stay true.
