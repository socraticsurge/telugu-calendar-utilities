import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';

import { parseBlogPost, parseFrontmatter } from '../../../.vitepress/blog/frontmatter';
import {
  type BlogPost,
  escapeHtml,
  renderMarkdown,
  slugifyHeading,
} from '../../../.vitepress/blog/markdown';
import {
  BLOG_STYLES,
  SITE_ORIGIN,
  renderArticlePage,
  renderBlogIndex,
  renderRssFeed,
} from '../../../.vitepress/blog/render';
import {
  blogVitePlugin,
  buildBlogArtifacts,
  currentDateIst,
  loadPostsFromDir,
} from '../../../.vitepress/blog/vite-plugin';

type MiddlewareFn = (req: unknown, res: unknown, next: () => void) => void;

const SAMPLE_POST_MD = `---
title: Vaikuntha Ekadashi — The Northern Threshold
subtitle: When Dhanurmasa Shukla Ekadashi and Gita Jayanti meet
slug: vaikuntha-ekadashi-2026
date: 2026-12-20
author: Astro Chaganti
readingTime: 9 min read
category: Sacred Observances
tags: Ekadashi, Dhanurmasam, Vaishnava Tradition, Panchangam
summary: Understanding the Purana legend, temple history, rituals, and verified Panchangam timings for Vaikuntha Ekadashi.
heroImage: /blog/images/vaikuntha-dwaram-hero.png
heroAlt: Ornate stone northern gateway of a South Indian temple lit by oil lamps at dawn
heroCaption: The Uttara Dwaram (Northern Gate) opened at Brahma Muhurta on Dhanurmasa Shukla Ekadashi.
---

Today devotees across Telugu households observe **Vaikuntha Ekadashi** (*Mukkoti Ekadashi*), entering through the sacred doorway with \`Tulasi\` garlands and [Today's Panchangam](/).

::: shloka
śāntākāraṃ bhujagaśayanaṃ padmanābhaṃ sureśam
viśvādhāraṃ gaganasadṛśaṃ meghavarṇaṃ śubhāṅgam
— Traditional Dhyana Shloka
:::

## The Purana Narrative

Long ago in the *Padma Purana*, Sri Maha Vishnu rested in Yoga Nidra.

### Ekadashi Devi Appears

1. First sacred step
2. Second sacred step

- Fasting with devotion
- Night vigil (*Jagarana*)

![Lord Vishnu reclining on Adishesha](/blog/images/vishnu-story.png "Classical Kalamkari depiction of Sri Maha Vishnu on Adishesha.")

::: observance
Parana must be completed after sunrise on Dwadashi before the tithi ends.
:::

::: note
Check your local city in the Panchangam tool for exact sunrise.
:::

> Reverence lives in stillness and truthful timing.

---

| City | Fasting Date | Parana Window |
| --- | --- | --- |
| Hyderabad | Dec 20, 2026 | Dec 21, 06:41–08:54 IST |
| London | Dec 20, 2026 | Dec 21, 08:03–09:37 GMT |

Read external reference at [Drik Panchang](https://www.drikpanchang.com).
`;

const tempDirs: string[] = [];

function makeTempFixture(): { root: string; postsDir: string; imagesDir: string; outDir: string } {
  const root = mkdtempSync(join(tmpdir(), 'panchangam-blog-test-'));
  tempDirs.push(root);
  const postsDir = join(root, 'posts');
  const imagesDir = join(root, 'images');
  const outDir = join(root, 'dist');
  mkdirSync(postsDir, { recursive: true });
  mkdirSync(imagesDir, { recursive: true });
  writeFileSync(join(postsDir, 'vaikuntha-ekadashi-2026.md'), SAMPLE_POST_MD, 'utf8');
  writeFileSync(join(postsDir, 'notes.txt'), 'ignored non-markdown file', 'utf8');
  writeFileSync(join(imagesDir, 'vaikuntha-dwaram-hero.png'), Buffer.from([137, 80, 78, 71]));
  return { root, postsDir, imagesDir, outDir };
}

function stripNonVisibleHtml(htmlDoc: string): string {
  return htmlDoc
    .replaceAll(/<script[\s\S]*?<\/script>/gi, '')
    .replaceAll(/<style[\s\S]*?<\/style>/gi, '')
    .replaceAll(/<[^>]+>/g, '');
}

function createMiddlewareCaller(handler: MiddlewareFn) {
  return (url: string) => {
    let status = 200;
    const headers: Record<string, string> = {};
    let body: string | Buffer = '';
    const next = vi.fn();
    handler(
      { url },
      {
        setHeader(key: string, value: string) {
          headers[key] = value;
        },
        writeHead(code: number, extra?: Record<string, string>) {
          status = code;
          if (extra) Object.assign(headers, extra);
        },
        end(chunk?: string | Buffer) {
          if (chunk !== undefined) body = chunk;
        },
      },
      next,
    );
    return { status, headers, body, next };
  };
}

function assertPublishedPostClean(post: BlogPost, realImagesDir: string): void {
  const fullDoc = renderArticlePage(post);
  expect(stripNonVisibleHtml(fullDoc), `stray Markdown token in ${post.slug}`).not.toMatch(
    /[*_`]|:::|##|\](?=\()/,
  );

  for (const tocEntry of post.toc) {
    expect(post.html).toContain(`id="${tocEntry.id}"`);
    expect(tocEntry.text).not.toMatch(/[*_`~]/);
  }

  const imgMatches = [...fullDoc.matchAll(/<img\b[^>]*\bsrc="\/blog\/images\/([^"]+)"/g)];
  expect(imgMatches.length).toBeGreaterThan(0);
  for (const match of imgMatches) {
    expect(existsSync(join(realImagesDir, match[1]))).toBe(true);
  }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

test('escapes HTML characters and slugifies headings deterministically', () => {
  expect(escapeHtml(`<script>"alert"&'x'</script>`)).toBe(
    '&lt;script&gt;&quot;alert&quot;&amp;&#39;x&#39;&lt;/script&gt;',
  );
  expect(slugifyHeading('Why December 20, 2026 — Is Special!')).toBe(
    'why-december-20-2026-is-special',
  );
  expect(slugifyHeading('   ')).toBe('section');
});

test('parses YAML-like frontmatter and rejects missing or unclosed blocks', () => {
  const parsed = parseFrontmatter(
    '---\n# comment\ninvalid line without colon\ntitle: "Hello"\nslug: \'hello\'\n---\nBody text',
  );
  expect(parsed.attributes.title).toBe('Hello');
  expect(parsed.attributes.slug).toBe('hello');
  expect(parsed.body).toBe('Body text');

  expect(() => parseFrontmatter('No frontmatter here')).toThrow(/frontmatter/i);
  expect(() => parseFrontmatter('---\ntitle: Unclosed')).toThrow(/unclosed/i);
});

test('renders headings, duplicate slugs, lists, tables, figures, callouts, and links safely', () => {
  const { html, toc } = renderMarkdown(
    `${SAMPLE_POST_MD.split('---\n').slice(2).join('---\n')}\n\n## The Purana Narrative\n\n#### Minor Heading\n`,
  );

  expect(toc.map(item => item.id)).toEqual([
    'the-purana-narrative',
    'ekadashi-devi-appears',
    'the-purana-narrative-2',
  ]);
  expect(html).toContain('<h2 id="the-purana-narrative">The Purana Narrative</h2>');
  expect(html).toContain('<h3 id="ekadashi-devi-appears">Ekadashi Devi Appears</h3>');
  expect(html).toContain('<h4 id="minor-heading">Minor Heading</h4>');
  expect(html).toContain('class="blog-shloka"');
  expect(html).toContain('class="blog-callout blog-callout-observance"');
  expect(html).toContain('class="blog-callout blog-callout-note"');
  expect(html).toContain('<figure class="blog-figure">');
  expect(html).toContain('decoding="async"');
  expect(html).not.toContain('loading="lazy"');
  expect(html).toContain(
    '<figcaption>Classical Kalamkari depiction of Sri Maha Vishnu on Adishesha.</figcaption>',
  );
  expect(html).toContain('<div class="blog-table-wrap"><table>');
  expect(html).toContain('<ol>');
  expect(html).toContain('<ul>');
  expect(html).toContain('<blockquote>');
  expect(html).toContain('<hr>');
  expect(html).toContain('target="_blank" rel="noopener noreferrer"');
  expect(html).toContain('href="/"');
});

test('validates required post metadata when parsing a blog post', () => {
  const post = parseBlogPost(SAMPLE_POST_MD, { sourceFile: 'vaikuntha.md' });
  expect(post.slug).toBe('vaikuntha-ekadashi-2026');
  expect(post.tags).toEqual(['Ekadashi', 'Dhanurmasam', 'Vaishnava Tradition', 'Panchangam']);

  expect(() =>
    parseBlogPost('---\ntitle: Missing Slug\ndate: 2026-12-20\nsummary: Short\n---\nText'),
  ).toThrow(/slug/i);
});

test('renders nested bold and italic combinations without leaking stray asterisks', () => {
  const md = [
    '- **The Redemption of King Sankhana (*Varaha Purana*):** Stripped of his throne, **King Sankhana** heard an *Akashavani* voice.',
    '- **Swami Pushkarini Teertha Mukkoti (*Brahma* & *Skanda Puranas*):** All **three and a half crore** (*sardha-trikoti*) rivers enter.',
    "1. **Tiruppavai:** Replaced by **Sri Andal's thirty *Tiruppavai* pasurams** and **`06:45 AM PST`**.",
    '2. **Bold ending in *italic***, ***italic* starting bold**, *italic with **bold** inside*, and ***both***.',
  ].join('\n');

  const { html } = renderMarkdown(md);
  expect(html).toContain(
    '<strong>The Redemption of King Sankhana (<em>Varaha Purana</em>):</strong> Stripped of his throne, <strong>King Sankhana</strong> heard an <em>Akashavani</em> voice.',
  );
  expect(html).toContain(
    '<strong>Swami Pushkarini Teertha Mukkoti (<em>Brahma</em> &amp; <em>Skanda Puranas</em>):</strong>',
  );
  expect(html).toContain(
    '<strong>Sri Andal&#39;s thirty <em>Tiruppavai</em> pasurams</strong> and <strong><code>06:45 AM PST</code></strong>',
  );
  expect(html).toContain('<strong>Bold ending in <em>italic</em></strong>');
  expect(html).toContain('<strong><em>italic</em> starting bold</strong>');
  expect(html).toContain('<em>italic with <strong>bold</strong> inside</em>');
  expect(html).toContain('<strong><em>both</em></strong>');
  expect(html.replaceAll(/<[^>]+>/g, '')).not.toContain('*');
});

test('audits all published blog posts for leaked Markdown syntax, images, and TOC anchors', () => {
  const realPostsDir = resolve(import.meta.dirname, '..', 'posts');
  const realImagesDir = resolve(import.meta.dirname, '..', 'images');
  const posts = loadPostsFromDir(realPostsDir);
  expect(posts.length).toBeGreaterThan(0);
  expect(stripNonVisibleHtml(renderBlogIndex(posts))).not.toMatch(/[*_`]|:::|##|\](?=\()/);

  for (const post of posts) {
    assertPublishedPostClean(post, realImagesDir);
  }
});

test('honors the committed palette and avoids banned CSS patterns', () => {
  expect(BLOG_STYLES).toContain('#f2ecdf');
  expect(BLOG_STYLES).toContain('#8e2a1f');
  expect(BLOG_STYLES).toContain('text-wrap: balance');
  expect(BLOG_STYLES).toContain('text-wrap: pretty');
  expect(BLOG_STYLES).toContain('prefers-reduced-motion: reduce');
  expect(BLOG_STYLES).not.toContain('background-clip: text');
  expect(BLOG_STYLES).not.toMatch(/border-(left|right)\s*:\s*[2-9]px/i);
});

test('renders accessible article, index, and RSS feed documents with shared sidebar shell', () => {
  const post = parseBlogPost(SAMPLE_POST_MD);
  const olderPost = parseBlogPost(
    SAMPLE_POST_MD
      .replace('slug: vaikuntha-ekadashi-2026', 'slug: dhanurmasam-dawn-notes')
      .replace('date: 2026-12-20', 'date: 2026-12-16')
      .replace('title: Vaikuntha Ekadashi — The Northern Threshold', 'title: Entering Dhanurmasam'),
  );

  const articleHtml = renderArticlePage(post);
  expect(articleHtml.match(/<h1\b/g)).toHaveLength(1);
  expect(articleHtml).toContain('class="skip-link"');
  expect(articleHtml).toContain('id="sidebar"');
  expect(articleHtml).toContain('class="sidebar-item active" href="/blog/" aria-current="page"');
  expect(articleHtml).toContain(`${SITE_ORIGIN}/blog/vaikuntha-ekadashi-2026/`);
  expect(articleHtml).toContain('"@type":"BlogPosting"');
  expect(articleHtml).toContain('fetchpriority="high"');
  expect(articleHtml).toContain('← All articles');

  const indexHtml = renderBlogIndex([post, olderPost]);
  expect(indexHtml.match(/<h1\b/g)).toHaveLength(1);
  expect(indexHtml).toContain('id="sidebar"');
  expect(indexHtml).toContain('class="blog-index-list"');
  expect(indexHtml).toContain('"@type":"Blog"');
  expect(indexHtml).toContain('/blog/vaikuntha-ekadashi-2026/');
  expect(indexHtml).toContain('/blog/dhanurmasam-dawn-notes/');

  const rss = renderRssFeed([post, olderPost]);
  expect(rss).toContain('<rss version="2.0"');
  expect(rss).toContain(`${SITE_ORIGIN}/blog/vaikuntha-ekadashi-2026/`);
  expect(rss).toContain('<guid isPermaLink="true">');
});

test('renders minimal posts and empty index state cleanly', () => {
  const minimalPost = parseBlogPost(
    '---\ntitle: Minimal\nslug: minimal\ndate: 2026-12-20\nsummary: Plain note\n---\nJust a paragraph.\n\n![No caption](/blog/images/plain.jpg)',
  );
  const minimalArticle = renderArticlePage(minimalPost);
  expect(minimalArticle).toContain('og-image.png');
  expect(minimalArticle).not.toContain('<details class="blog-contents">');
  expect(renderBlogIndex([minimalPost])).not.toContain(' has-thumb"');
  expect(renderBlogIndex([])).toContain('No articles published yet.');
});

test('emits static HTML, RSS, and image artifacts through buildBlogArtifacts and closeBundle', async () => {
  const { root, postsDir, imagesDir, outDir } = makeTempFixture();
  expect(loadPostsFromDir(postsDir)).toHaveLength(1);
  expect(loadPostsFromDir(join(root, 'does-not-exist'))).toEqual([]);

  const emitted = buildBlogArtifacts({ postsDir, imagesDir, outDir });
  expect(emitted).toHaveLength(1);
  expect(readFileSync(join(outDir, 'blog', 'index.html'), 'utf8')).toContain('Vaikuntha Ekadashi');
  expect(
    readFileSync(join(outDir, 'blog', 'vaikuntha-ekadashi-2026', 'index.html'), 'utf8'),
  ).toContain('The Purana Narrative');
  expect(readFileSync(join(outDir, 'blog', 'feed.xml'), 'utf8')).toContain('<rss');
  expect(JSON.parse(readFileSync(join(outDir, 'blog', 'posts.json'), 'utf8'))).toMatchObject([
    { slug: 'vaikuntha-ekadashi-2026', date: '2026-12-20' },
  ]);
  expect(
    readFileSync(join(outDir, 'blog', 'images', 'vaikuntha-dwaram-hero.png')),
  ).toHaveLength(4);

  const plugin = blogVitePlugin({ postsDir, imagesDir });
  expect(plugin.name).toBe('panchangam-blog');
  if (typeof plugin.configResolved === 'function') {
    (plugin.configResolved as (config: unknown) => void)({ build: { outDir } });
  }
  if (typeof plugin.closeBundle === 'function') {
    await (plugin.closeBundle as () => Promise<void> | void)();
  }
});

test('serves dev middleware routes and rejects missing or path-traversal requests', () => {
  const { postsDir, imagesDir } = makeTempFixture();
  const plugin = blogVitePlugin({ postsDir, imagesDir });
  const middlewares: MiddlewareFn[] = [];
  if (typeof plugin.configureServer === 'function') {
    (plugin.configureServer as (server: unknown) => void)({
      middlewares: {
        use(fn: MiddlewareFn) {
          middlewares.push(fn);
        },
      },
    });
  }
  expect(middlewares).toHaveLength(1);
  const callRoute = createMiddlewareCaller(middlewares[0]);

  expect(callRoute('/docs/').next).toHaveBeenCalledOnce();
  expect(String(callRoute('/blog/').body)).toContain('Vaikuntha Ekadashi');
  expect(callRoute('/blog').status).toBe(302);
  expect(String(callRoute('/blog/feed.xml').body)).toContain('<rss');
  expect(JSON.parse(String(callRoute('/blog/posts.json').body))).toMatchObject([
    { slug: 'vaikuntha-ekadashi-2026', date: '2026-12-20' },
  ]);
  expect(String(callRoute('/blog/vaikuntha-ekadashi-2026/').body)).toContain(
    'The Purana Narrative',
  );
  expect(callRoute('/blog/images/vaikuntha-dwaram-hero.png').headers['Content-Type']).toBe(
    'image/png',
  );
  expect(callRoute('/blog/images/missing.png').status).toBe(404);
  expect(callRoute('/blog/images/../secret').status).toBe(404);
  expect(callRoute('/blog/nonexistent-post/').status).toBe(404);
});

test('publishes due scheduled posts and withholds future scheduled posts and images', () => {
  expect(currentDateIst(new Date('2026-12-27T19:00:00Z'))).toBe('2026-12-28');

  const { root, postsDir, imagesDir, outDir } = makeTempFixture();
  const scheduledDir = join(root, 'scheduled');
  const scheduledImagesDir = join(scheduledDir, 'images');
  mkdirSync(scheduledImagesDir, { recursive: true });

  const duePostMd = SAMPLE_POST_MD
    .replace('slug: vaikuntha-ekadashi-2026', 'slug: due-scheduled-2026')
    .replace('date: 2026-12-20', 'date: 2026-12-27')
    .replace('/blog/images/vaikuntha-dwaram-hero.png', '/blog/images/due-hero.png')
    .replace('/blog/images/vishnu-story.png', '/blog/images/due-inline.png');
  const futurePostMd = SAMPLE_POST_MD
    .replace('slug: vaikuntha-ekadashi-2026', 'slug: future-scheduled-2026')
    .replace('date: 2026-12-20', 'date: 2026-12-29')
    .replace('/blog/images/vaikuntha-dwaram-hero.png', '/blog/images/future-hero.png');

  writeFileSync(join(scheduledDir, 'due-scheduled-2026.md'), duePostMd, 'utf8');
  writeFileSync(join(scheduledDir, 'future-scheduled-2026.md'), futurePostMd, 'utf8');
  writeFileSync(join(scheduledImagesDir, 'due-hero.png'), Buffer.from([137, 80, 78, 71]));
  writeFileSync(join(scheduledImagesDir, 'due-inline.png'), Buffer.from([137, 80, 78, 71]));
  writeFileSync(join(scheduledImagesDir, 'future-hero.png'), Buffer.from([137, 80, 78, 71]));

  const emitted = buildBlogArtifacts({
    postsDir,
    imagesDir,
    scheduledDir,
    scheduledImagesDir,
    todayIst: '2026-12-27',
    outDir,
  });
  expect(emitted.map(post => post.slug)).toEqual(['due-scheduled-2026', 'vaikuntha-ekadashi-2026']);
  expect(existsSync(join(outDir, 'blog', 'due-scheduled-2026', 'index.html'))).toBe(true);
  expect(existsSync(join(outDir, 'blog', 'future-scheduled-2026', 'index.html'))).toBe(false);
  expect(existsSync(join(outDir, 'blog', 'images', 'due-hero.png'))).toBe(true);
  expect(existsSync(join(outDir, 'blog', 'images', 'due-inline.png'))).toBe(true);
  expect(existsSync(join(outDir, 'blog', 'images', 'future-hero.png'))).toBe(false);

  const plugin = blogVitePlugin({
    postsDir,
    imagesDir,
    scheduledDir,
    scheduledImagesDir,
    todayIst: '2026-12-27',
  });
  const middlewares: MiddlewareFn[] = [];
  if (typeof plugin.configureServer === 'function') {
    (plugin.configureServer as (server: unknown) => void)({
      middlewares: {
        use(fn: MiddlewareFn) {
          middlewares.push(fn);
        },
      },
    });
  }
  const callRoute = createMiddlewareCaller(middlewares[0]);
  expect(callRoute('/blog/due-scheduled-2026/').status).toBe(200);
  expect(callRoute('/blog/future-scheduled-2026/').status).toBe(404);
  expect(callRoute('/blog/images/due-hero.png').status).toBe(200);
  expect(callRoute('/blog/images/future-hero.png').status).toBe(404);
});
