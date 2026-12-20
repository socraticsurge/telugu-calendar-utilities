import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  escapeHtml,
  parseBlogPost,
  parseFrontmatter,
  renderMarkdown,
  slugifyHeading,
} from '../markdown.mjs';
import {
  BLOG_STYLES,
  SITE_ORIGIN,
  renderArticlePage,
  renderBlogIndex,
  renderRssFeed,
} from '../render.mjs';
import {
  blogVitePlugin,
  buildBlogArtifacts,
  loadPostsFromDir,
} from '../vite-plugin.mjs';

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

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'panchangam-blog-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('blog markdown & frontmatter compiler', () => {
  it('escapes HTML characters and slugifies headings deterministically', () => {
    expect(escapeHtml(`<script>"alert"&'x'</script>`)).toBe(
      '&lt;script&gt;&quot;alert&quot;&amp;&#39;x&#39;&lt;/script&gt;',
    );
    expect(slugifyHeading('Why December 20, 2026 — Is Special!')).toBe(
      'why-december-20-2026-is-special',
    );
    expect(slugifyHeading('   ')).toBe('section');
  });

  it('parses YAML-like frontmatter and rejects missing or unclosed blocks', () => {
    const parsed = parseFrontmatter('---\ntitle: Hello\nslug: hello\n---\nBody text');
    expect(parsed.attributes.title).toBe('Hello');
    expect(parsed.attributes.slug).toBe('hello');
    expect(parsed.body).toBe('Body text');

    expect(() => parseFrontmatter('No frontmatter here')).toThrow(/frontmatter/i);
    expect(() => parseFrontmatter('---\ntitle: Unclosed')).toThrow(/unclosed/i);
  });

  it('renders headings, duplicate heading slugs, lists, tables, figures, callouts, and links safely', () => {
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
    expect(html).toContain('<figcaption>Classical Kalamkari depiction of Sri Maha Vishnu on Adishesha.</figcaption>');
    expect(html).toContain('<div class="blog-table-wrap"><table>');
    expect(html).toContain('<ol>');
    expect(html).toContain('<ul>');
    expect(html).toContain('<blockquote>');
    expect(html).toContain('<hr>');
    expect(html).toContain('target="_blank" rel="noopener noreferrer"');
    expect(html).toContain('href="/"');
  });

  it('validates required post metadata when parsing a blog post', () => {
    const post = parseBlogPost(SAMPLE_POST_MD, 'vaikuntha.md');
    expect(post.slug).toBe('vaikuntha-ekadashi-2026');
    expect(post.tags).toEqual([
      'Ekadashi',
      'Dhanurmasam',
      'Vaishnava Tradition',
      'Panchangam',
    ]);

    expect(() =>
      parseBlogPost('---\ntitle: Missing Slug\ndate: 2026-12-20\nsummary: Short\n---\nText'),
    ).toThrow(/slug/i);
  });
});

describe('blog HTML & RSS renderer', () => {
  it('honors the committed palette and avoids banned CSS patterns', () => {
    expect(BLOG_STYLES).toContain('#f2ecdf');
    expect(BLOG_STYLES).toContain('#8e2a1f');
    expect(BLOG_STYLES).toContain('text-wrap: balance');
    expect(BLOG_STYLES).toContain('text-wrap: pretty');
    expect(BLOG_STYLES).toContain('prefers-reduced-motion: reduce');
    expect(BLOG_STYLES).not.toContain('background-clip: text');
    expect(BLOG_STYLES).not.toMatch(/border-(left|right)\s*:\s*[2-9]px/i);
  });

  it('renders accessible article, index, and RSS feed documents with structured metadata', () => {
    const post = parseBlogPost(SAMPLE_POST_MD);
    const olderPost = parseBlogPost(
      SAMPLE_POST_MD
        .replace('slug: vaikuntha-ekadashi-2026', 'slug: dhanurmasam-dawn-notes')
        .replace('date: 2026-12-20', 'date: 2026-12-16')
        .replace(
          'title: Vaikuntha Ekadashi — The Northern Threshold',
          'title: Entering Dhanurmasam',
        ),
    );

    const articleHtml = renderArticlePage(post, [post, olderPost]);
    expect(articleHtml.match(/<h1\b/g)?.length).toBe(1);
    expect(articleHtml).toContain('class="skip-link"');
    expect(articleHtml).toContain('id="sidebar"');
    expect(articleHtml).toContain('class="sidebar-item active" href="/blog/" aria-current="page"');
    expect(articleHtml).toContain(`${SITE_ORIGIN}/blog/vaikuntha-ekadashi-2026/`);
    expect(articleHtml).toContain('"@type":"BlogPosting"');
    expect(articleHtml).toContain('fetchpriority="high"');
    expect(articleHtml).toContain('← All articles');

    const indexHtml = renderBlogIndex([post, olderPost]);
    expect(indexHtml.match(/<h1\b/g)?.length).toBe(1);
    expect(indexHtml).toContain('id="sidebar"');
    expect(indexHtml).toContain('class="blog-index-list"');
    expect(indexHtml).toContain('"@type":"Blog"');
    expect(indexHtml).toContain('/blog/vaikuntha-ekadashi-2026/');
    expect(indexHtml).toContain('/blog/dhanurmasam-dawn-notes/');
    expect(indexHtml).toContain('/blog/feed.xml');

    const rss = renderRssFeed([post, olderPost]);
    expect(rss).toContain('<rss version="2.0"');
    expect(rss).toContain(`${SITE_ORIGIN}/blog/vaikuntha-ekadashi-2026/`);
    expect(rss).toContain('<guid isPermaLink="true">');
  });
});

describe('blog build & Vite plugin integration', () => {
  it('loads posts sorted newest-first, emits static HTML/RSS/images, and serves dev routes', async () => {
    const root = makeTempDir();
    const postsDir = join(root, 'posts');
    const imagesDir = join(root, 'images');
    const outDir = join(root, 'dist');
    mkdirSync(postsDir, { recursive: true });
    mkdirSync(imagesDir, { recursive: true });

    writeFileSync(join(postsDir, 'vaikuntha-ekadashi-2026.md'), SAMPLE_POST_MD, 'utf8');
    writeFileSync(join(postsDir, 'notes.txt'), 'ignored non-markdown file', 'utf8');
    writeFileSync(join(imagesDir, 'vaikuntha-dwaram-hero.png'), Buffer.from([137, 80, 78, 71]));

    const loaded = loadPostsFromDir(postsDir);
    expect(loaded).toHaveLength(1);

    const emitted = buildBlogArtifacts({ postsDir, imagesDir, outDir });
    expect(emitted).toHaveLength(1);
    expect(readFileSync(join(outDir, 'blog', 'index.html'), 'utf8')).toContain(
      'Vaikuntha Ekadashi',
    );
    expect(
      readFileSync(join(outDir, 'blog', 'vaikuntha-ekadashi-2026', 'index.html'), 'utf8'),
    ).toContain('The Purana Narrative');
    expect(readFileSync(join(outDir, 'blog', 'feed.xml'), 'utf8')).toContain('<rss');
    expect(readFileSync(join(outDir, 'blog', 'images', 'vaikuntha-dwaram-hero.png')).length).toBe(
      4,
    );

    const plugin = blogVitePlugin({ postsDir, imagesDir });
    expect(plugin.name).toBe('panchangam-blog');

    if (typeof plugin.configResolved === 'function') {
      (plugin.configResolved as (config: unknown) => void)({ build: { outDir } });
    }
    if (typeof plugin.closeBundle === 'function') {
      await (plugin.closeBundle as () => Promise<void> | void)();
    }

    const middlewares: Array<(req: unknown, res: unknown, next: () => void) => void> = [];
    if (typeof plugin.configureServer === 'function') {
      (plugin.configureServer as (server: unknown) => void)({
        middlewares: {
          use(fn: (req: unknown, res: unknown, next: () => void) => void) {
            middlewares.push(fn);
          },
        },
      });
    }
    expect(middlewares).toHaveLength(1);
    const handler = middlewares[0];

    const callRoute = (url: string) => {
      let status = 200;
      const headers: Record<string, string> = {};
      let body: string | Buffer = '';
      const next = vi.fn();
      handler(
        { url },
        {
          setHeader(k: string, v: string) {
            headers[k] = v;
          },
          writeHead(code: number, h?: Record<string, string>) {
            status = code;
            if (h) Object.assign(headers, h);
          },
          end(chunk?: string | Buffer) {
            if (chunk !== undefined) body = chunk;
          },
        },
        next,
      );
      return { status, headers, body, next };
    };

    expect(callRoute('/docs/').next).toHaveBeenCalledOnce();
    expect(String(callRoute('/blog/').body)).toContain('Vaikuntha Ekadashi');
    expect(callRoute('/blog').status).toBe(302);
    expect(String(callRoute('/blog/feed.xml').body)).toContain('<rss');
    expect(String(callRoute('/blog/vaikuntha-ekadashi-2026/').body)).toContain(
      'The Purana Narrative',
    );
    expect(callRoute('/blog/images/vaikuntha-dwaram-hero.png').headers['Content-Type']).toBe(
      'image/png',
    );
    expect(callRoute('/blog/images/../secret').status).toBe(404);
    expect(callRoute('/blog/nonexistent-post/').status).toBe(404);
  });
});
