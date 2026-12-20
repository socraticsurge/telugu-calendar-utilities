import { escapeHtml } from './markdown.mjs';

export const SITE_ORIGIN = 'https://panchangam.astrochaganti.com';

const FAVICON_DATA_URI =
  'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 48 48%22><ellipse cx=%2224%22 cy=%2224%22 rx=%2221%22 ry=%227%22 transform=%22rotate(-8 24 24)%22 fill=%22none%22 stroke=%22%238E2A1F%22 stroke-width=%221.6%22 stroke-opacity=%220.82%22/><ellipse cx=%2224%22 cy=%2224%22 rx=%2212%22 ry=%2219%22 transform=%22rotate(22 24 24)%22 fill=%22none%22 stroke=%22%238E2A1F%22 stroke-width=%221.3%22 stroke-opacity=%220.6%22/><circle cx=%2213.5%22 cy=%2216%22 r=%221.6%22 fill=%22%238E2A1F%22 fill-opacity=%220.8%22/><circle cx=%2234.5%22 cy=%2232%22 r=%221.6%22 fill=%22%238E2A1F%22 fill-opacity=%220.8%22/><circle cx=%2224%22 cy=%2224%22 r=%222.8%22 fill=%22%238E2A1F%22/></svg>';

const BRAND_MARK_SVG = `<svg class="brand-mark" viewBox="0 0 48 48" width="32" height="32" aria-hidden="true" focusable="false">
  <ellipse cx="24" cy="24" rx="21" ry="7" transform="rotate(-8 24 24)" fill="none" stroke="currentColor" stroke-width="1.6" stroke-opacity="0.85"/>
  <ellipse cx="24" cy="24" rx="12" ry="19" transform="rotate(22 24 24)" fill="none" stroke="currentColor" stroke-width="1.3" stroke-opacity="0.62"/>
  <circle cx="13.5" cy="16" r="1.6" fill="currentColor" fill-opacity="0.82"/>
  <circle cx="34.5" cy="32" r="1.6" fill="currentColor" fill-opacity="0.82"/>
  <circle cx="24" cy="24" r="2.8" fill="currentColor"/>
</svg>`;

export const BLOG_STYLES = `
:root {
  color-scheme: light;
  --ux-ground: #f2ecdf;
  --ux-surface: #fffcf5;
  --ux-surface-muted: #f8f1e5;
  --ux-ink: #1f1a17;
  --ux-muted: #58504a;
  --ux-hint: #6b6357;
  --ux-line: #ddd2bc;
  --ux-line-soft: #e7decc;
  --ux-brand: #8e2a1f;
  --ux-brand-deep: #6d1f16;
  --ux-brand-tint: rgba(142, 42, 31, 0.07);
  --ux-brand-border: rgba(142, 42, 31, 0.24);
  --ux-amber: #8f5c18;
  --ux-amber-tint: rgba(143, 92, 24, 0.09);
  --ux-amber-border: rgba(143, 92, 24, 0.28);
  --ux-good: #4f6b2c;
  --ux-good-tint: rgba(79, 107, 44, 0.09);
  --ux-good-border: rgba(79, 107, 44, 0.28);
  --ux-display: Georgia, 'Times New Roman', serif;
  --ux-sans: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  --ux-prose-measure: 74ch;
}

*, *::before, *::after {
  box-sizing: border-box;
}

html {
  scroll-behavior: smooth;
}

@media (prefers-reduced-motion: reduce) {
  html {
    scroll-behavior: auto;
  }
  *, *::before, *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }
}

body {
  margin: 0;
  background: var(--ux-ground);
  color: var(--ux-ink);
  font-family: var(--ux-sans);
  font-size: 1rem;
  line-height: 1.68;
  text-rendering: optimizeLegibility;
}

:where(a, button, summary):focus-visible {
  outline: 2px solid var(--ux-brand);
  outline-offset: 3px;
}

.skip-link {
  position: absolute;
  left: -9999px;
  top: 0;
  z-index: 50;
  background: var(--ux-brand);
  color: #fffcf5;
  font-weight: 600;
  padding: 0.65rem 1rem;
  border-radius: 0 0 8px 0;
  text-decoration: none;
}

.skip-link:focus {
  left: 0;
}

.site-header {
  border-bottom: 1px solid var(--ux-line);
  background: var(--ux-surface-muted);
}

.site-header-inner {
  max-width: 1120px;
  margin: 0 auto;
  padding: 0.65rem 1.25rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1.25rem;
}

.brand-home {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  min-height: 44px;
  color: var(--ux-ink);
  text-decoration: none;
}

.brand-mark {
  color: var(--ux-brand);
  flex: none;
}

.brand-word {
  font-family: var(--ux-display);
  font-size: 1.125rem;
  line-height: 1.2;
}

.brand-word em {
  color: var(--ux-brand);
  font-style: italic;
}

.brand-section {
  color: var(--ux-hint);
  font-family: var(--ux-sans);
  font-size: 0.875rem;
  padding-left: 0.55rem;
  border-left: 1px solid var(--ux-line);
}

.site-nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.site-nav a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0.4rem 0.75rem;
  border-radius: 6px;
  color: var(--ux-muted);
  font-size: 0.875rem;
  font-weight: 500;
  text-decoration: none;
  transition: background-color 140ms ease, color 140ms ease;
}

.site-nav a:hover {
  background: var(--ux-brand-tint);
  color: var(--ux-ink);
}

.site-nav a[aria-current="page"] {
  background: var(--ux-brand-tint);
  color: var(--ux-brand);
  font-weight: 600;
}

.site-nav a.nav-cta {
  background: var(--ux-brand);
  color: #fffcf5;
  font-weight: 600;
}

.site-nav a.nav-cta:hover {
  background: var(--ux-brand-deep);
  color: #fffcf5;
}

.blog-shell {
  max-width: 1120px;
  margin: 0 auto;
  padding: 2rem 1.25rem 3.5rem;
}

.breadcrumb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  margin: 0 0 1.25rem;
  color: var(--ux-hint);
  font-size: 0.875rem;
}

.breadcrumb a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: var(--ux-brand);
  text-decoration: underline;
  text-underline-offset: 0.18em;
}

.article-header {
  max-width: 780px;
  margin-bottom: 1.75rem;
}

.article-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem 0.85rem;
  color: var(--ux-hint);
  font-size: 0.875rem;
  margin-bottom: 0.75rem;
}

.article-category {
  display: inline-block;
  padding: 0.15rem 0.55rem;
  border-radius: 6px;
  background: var(--ux-amber-tint);
  border: 1px solid var(--ux-amber-border);
  color: var(--ux-amber);
  font-weight: 600;
  font-size: 0.8125rem;
}

h1, h2, h3, h4, th {
  text-wrap: balance;
}

p, li, blockquote {
  text-wrap: pretty;
}

.article-title {
  margin: 0;
  font-family: var(--ux-display);
  font-size: clamp(1.85rem, 1.35rem + 2vw, 2.65rem);
  font-weight: 400;
  line-height: 1.18;
  color: var(--ux-ink);
}

.article-subtitle {
  margin: 0.85rem 0 0;
  font-family: var(--ux-display);
  font-style: italic;
  font-size: 1.1875rem;
  line-height: 1.5;
  color: var(--ux-muted);
}

.hero-figure {
  margin: 0 0 2.25rem;
  background: var(--ux-surface);
  border: 1px solid var(--ux-line);
  border-radius: 10px;
  overflow: hidden;
}

.hero-figure img,
.blog-figure img {
  display: block;
  width: 100%;
  height: auto;
  cursor: zoom-in;
}

.hero-figure figcaption,
.blog-figure figcaption {
  padding: 0.75rem 1rem;
  color: var(--ux-muted);
  font-size: 0.875rem;
  line-height: 1.5;
  border-top: 1px solid var(--ux-line-soft);
  background: var(--ux-surface);
}

.article-grid {
  display: grid;
  grid-template-columns: minmax(0, var(--ux-prose-measure));
  gap: 2.5rem;
  align-items: start;
}

.toc-mobile {
  margin: 0 0 1.75rem;
  padding: 0.85rem 1rem;
  background: var(--ux-surface);
  border: 1px solid var(--ux-line);
  border-radius: 8px;
}

.toc-mobile summary {
  cursor: pointer;
  font-weight: 600;
  color: var(--ux-ink);
  min-height: 32px;
}

.toc-rail {
  display: none;
}

@media (min-width: 1040px) {
  .article-grid {
    grid-template-columns: minmax(0, var(--ux-prose-measure)) minmax(240px, 280px);
    justify-content: space-between;
  }
  .toc-mobile {
    display: none;
  }
  .toc-rail {
    display: block;
    position: sticky;
    top: 1.5rem;
  }
}

.rail-box {
  background: var(--ux-surface);
  border: 1px solid var(--ux-line);
  border-radius: 8px;
  padding: 1rem 1.1rem;
}

.rail-box + .rail-box {
  margin-top: 1rem;
}

.rail-heading {
  margin: 0 0 0.65rem;
  font-family: var(--ux-display);
  font-size: 1rem;
  font-weight: 700;
  color: var(--ux-ink);
}

.toc-list {
  list-style: none;
  margin: 0.5rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.toc-list a {
  display: block;
  padding: 0.35rem 0.45rem;
  border-radius: 5px;
  color: var(--ux-muted);
  font-size: 0.875rem;
  line-height: 1.38;
  text-decoration: none;
}

.toc-list a:hover {
  background: var(--ux-brand-tint);
  color: var(--ux-brand);
}

.toc-list li.toc-h3 a {
  padding-left: 1.1rem;
  font-size: 0.8125rem;
  color: var(--ux-hint);
}

.rail-links {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  margin-top: 0.6rem;
}

.rail-links a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0.45rem 0.75rem;
  border-radius: 6px;
  border: 1px solid var(--ux-brand-border);
  background: var(--ux-brand-tint);
  color: var(--ux-brand);
  font-size: 0.875rem;
  font-weight: 600;
  text-decoration: none;
}

.rail-links a:hover {
  background: rgba(142, 42, 31, 0.13);
}

.article-prose {
  background: var(--ux-surface);
  border: 1px solid var(--ux-line);
  border-radius: 10px;
  padding: clamp(1.25rem, 1rem + 2vw, 2.35rem);
  overflow-wrap: break-word;
}

.article-prose > :first-child {
  margin-top: 0;
}

.article-prose > :last-child {
  margin-bottom: 0;
}

.article-prose p {
  margin: 0 0 1.15rem;
  color: var(--ux-ink);
}

.article-prose h2 {
  margin: 2.25rem 0 0.75rem;
  padding-top: 1.25rem;
  border-top: 1px solid var(--ux-line-soft);
  font-family: var(--ux-display);
  font-size: 1.5rem;
  font-weight: 400;
  line-height: 1.28;
  color: var(--ux-ink);
  scroll-margin-top: 1.25rem;
}

.article-prose h3 {
  margin: 1.65rem 0 0.55rem;
  font-family: var(--ux-display);
  font-size: 1.1875rem;
  font-weight: 700;
  line-height: 1.35;
  color: var(--ux-ink);
  scroll-margin-top: 1.25rem;
}

.article-prose h4 {
  margin: 1.35rem 0 0.45rem;
  font-size: 1rem;
  font-weight: 700;
  color: var(--ux-ink);
}

.article-prose a {
  color: var(--ux-brand);
  text-decoration: underline;
  text-underline-offset: 0.18em;
}

.article-prose a:hover {
  color: var(--ux-brand-deep);
}

.article-prose ul,
.article-prose ol {
  margin: 0 0 1.25rem;
  padding-left: 1.35rem;
}

.article-prose li {
  margin-bottom: 0.45rem;
}

.article-prose code {
  padding: 0.12rem 0.35rem;
  border-radius: 4px;
  background: var(--ux-surface-muted);
  border: 1px solid var(--ux-line-soft);
  font-size: 0.875em;
}

.article-prose hr {
  border: 0;
  border-top: 1px solid var(--ux-line);
  margin: 2rem 0;
}

.article-prose blockquote {
  margin: 1.5rem 0;
  padding: 1rem 1.2rem;
  background: var(--ux-surface-muted);
  border: 1px solid var(--ux-line);
  border-radius: 8px;
  font-family: var(--ux-display);
  font-style: italic;
  color: var(--ux-muted);
}

.article-prose blockquote p {
  margin: 0;
  color: inherit;
}

.blog-shloka {
  margin: 1.6rem 0;
  padding: 1.15rem 1.25rem;
  background: var(--ux-surface-muted);
  border: 1px solid var(--ux-brand-border);
  border-radius: 8px;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.blog-shloka-line {
  font-family: var(--ux-display);
  font-style: italic;
  font-size: 1.05rem;
  line-height: 1.55;
  color: var(--ux-ink);
}

.blog-shloka-cite {
  margin-top: 0.4rem;
  font-size: 0.8125rem;
  color: var(--ux-hint);
}

.blog-callout {
  margin: 1.5rem 0;
  padding: 1rem 1.15rem;
  border-radius: 8px;
  border: 1px solid var(--ux-line);
  background: var(--ux-surface-muted);
}

.blog-callout-observance {
  background: var(--ux-good-tint);
  border-color: var(--ux-good-border);
}

.blog-callout-note {
  background: var(--ux-amber-tint);
  border-color: var(--ux-amber-border);
}

.blog-callout-title {
  font-weight: 700;
  font-size: 0.875rem;
  margin-bottom: 0.35rem;
  color: var(--ux-ink);
}

.blog-callout-observance .blog-callout-title {
  color: var(--ux-good);
}

.blog-callout-note .blog-callout-title {
  color: var(--ux-amber);
}

.blog-callout p {
  margin: 0;
  font-size: 0.9375rem;
}

.blog-callout p + p {
  margin-top: 0.6rem;
}

.blog-figure {
  margin: 1.9rem -0.6rem;
  border: 1px solid var(--ux-line);
  border-radius: 8px;
  overflow: hidden;
  background: var(--ux-surface-muted);
}

@media (max-width: 640px) {
  .blog-figure {
    margin: 1.6rem 0;
  }
}

.img-lightbox {
  max-width: min(94vw, 1360px);
  max-height: 92vh;
  margin: auto;
  padding: 0;
  border: 1px solid var(--ux-line);
  border-radius: 10px;
  background: var(--ux-surface);
  color: var(--ux-ink);
  box-shadow: 0 18px 48px rgba(31, 26, 23, 0.28);
}

.img-lightbox::backdrop {
  background: rgba(31, 26, 23, 0.72);
}

.img-lightbox-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  padding: 0.6rem 1rem;
  border-bottom: 1px solid var(--ux-line-soft);
  background: var(--ux-surface-muted);
}

.img-lightbox-caption {
  font-size: 0.875rem;
  color: var(--ux-muted);
}

.img-lightbox-close {
  min-height: 44px;
  padding: 0.35rem 0.85rem;
  border-radius: 6px;
  border: 1px solid var(--ux-brand-border);
  background: var(--ux-surface);
  color: var(--ux-brand);
  font-family: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
}

.img-lightbox-body img {
  display: block;
  width: 100%;
  max-height: calc(92vh - 4.25rem);
  height: auto;
  object-fit: contain;
  background: var(--ux-ground);
}

.blog-table-wrap {
  width: 100%;
  overflow-x: auto;
  overscroll-behavior-inline: contain;
  margin: 1.5rem 0;
  border: 1px solid var(--ux-line);
  border-radius: 8px;
}

.blog-table-wrap table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
}

.blog-table-wrap th,
.blog-table-wrap td {
  text-align: left;
  padding: 0.65rem 0.8rem;
  border-bottom: 1px solid var(--ux-line-soft);
  vertical-align: top;
}

.blog-table-wrap th {
  background: var(--ux-surface-muted);
  color: var(--ux-ink);
  font-weight: 700;
}

.blog-table-wrap tr:last-child td {
  border-bottom: 0;
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  list-style: none;
  padding: 0;
  margin: 1.75rem 0 0;
}

.tag-chip {
  padding: 0.2rem 0.6rem;
  border-radius: 6px;
  background: var(--ux-surface-muted);
  border: 1px solid var(--ux-line);
  color: var(--ux-muted);
  font-size: 0.8125rem;
}

.share-bar {
  margin-top: 1.5rem;
  padding-top: 1.25rem;
  border-top: 1px solid var(--ux-line-soft);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.share-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.btn-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0.5rem 0.95rem;
  border-radius: 8px;
  border: 1px solid var(--ux-brand-border);
  background: var(--ux-brand-tint);
  color: var(--ux-brand);
  font-family: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}

.btn-link:hover {
  background: rgba(142, 42, 31, 0.13);
}

.btn-link.btn-primary {
  background: var(--ux-brand);
  border-color: var(--ux-brand);
  color: #fffcf5;
}

.btn-link.btn-primary:hover {
  background: var(--ux-brand-deep);
}

.index-intro {
  max-width: 720px;
  margin-bottom: 2.25rem;
}

.index-lead-card {
  display: grid;
  grid-template-columns: 1fr;
  background: var(--ux-surface);
  border: 1px solid var(--ux-line);
  border-radius: 10px;
  overflow: hidden;
  margin-bottom: 2.5rem;
}

@media (min-width: 860px) {
  .index-lead-card.has-media {
    grid-template-columns: 1.15fr 1fr;
  }
}

.index-lead-media img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.index-lead-body {
  padding: clamp(1.25rem, 1rem + 1.5vw, 2rem);
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.index-lead-title {
  margin: 0.35rem 0 0.6rem;
  font-family: var(--ux-display);
  font-size: clamp(1.45rem, 1.2rem + 1vw, 1.9rem);
  font-weight: 400;
  line-height: 1.24;
}

.index-lead-title a,
.archive-list a.archive-title {
  color: var(--ux-ink);
  text-decoration: none;
}

.index-lead-title a:hover,
.archive-list a.archive-title:hover {
  color: var(--ux-brand);
  text-decoration: underline;
  text-underline-offset: 0.16em;
}

.index-lead-summary {
  margin: 0 0 1.15rem;
  color: var(--ux-muted);
}

.archive-heading {
  font-family: var(--ux-display);
  font-size: 1.35rem;
  font-weight: 400;
  margin: 0 0 0.75rem;
}

.archive-list {
  list-style: none;
  padding: 0;
  margin: 0;
  border-top: 1px solid var(--ux-line);
}

.archive-item {
  padding: 1.15rem 0;
  border-bottom: 1px solid var(--ux-line);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.archive-title {
  font-family: var(--ux-display);
  font-size: 1.1875rem;
}

.site-footer {
  border-top: 1px solid var(--ux-line);
  padding: 2rem 1.25rem 2.5rem;
  background: var(--ux-surface-muted);
}

.site-footer-inner {
  max-width: 1120px;
  margin: 0 auto;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  color: var(--ux-hint);
  font-size: 0.875rem;
}

.footer-shloka {
  font-family: var(--ux-display);
  font-style: italic;
  color: var(--ux-muted);
}

.footer-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
}

.footer-links a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: var(--ux-brand);
  text-decoration: underline;
  text-underline-offset: 0.18em;
}
`;

function formatHumanDate(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return dt.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function renderHeader(isIndex) {
  const currentAttr = isIndex ? ' aria-current="page"' : '';
  return `<header class="site-header">
  <div class="site-header-inner">
    <a class="brand-home" href="/blog/">
      ${BRAND_MARK_SVG}
      <span class="brand-word">Astro <em>Chaganti</em></span>
      <span class="brand-section">Sacred Almanac Blog</span>
    </a>
    <nav class="site-nav" aria-label="Site navigation">
      <a href="/blog/"${currentAttr}>Articles</a>
      <a href="/#festivals">Festivals</a>
      <a href="/#subscribe">Subscribe</a>
      <a href="/docs/">Reference</a>
      <a href="/blog/feed.xml">RSS</a>
      <a class="nav-cta" href="/">Open Panchangam</a>
    </nav>
  </div>
</header>`;
}

function renderFooter() {
  return `<footer class="site-footer">
  <div class="site-footer-inner">
    <div>
      <div class="footer-shloka">satyaṃ brūyāt priyaṃ brūyāt · Be truthful. Be kind.</div>
      <div>Astro Chaganti Panchangam · Engine-computed &amp; Drik-verified Telugu almanac.</div>
    </div>
    <div class="footer-links">
      <a href="/">Today's Panchangam</a>
      <a href="/#tarabalam">Muhurtam Finder</a>
      <a href="/#subscribe">Calendar Feeds</a>
      <a href="/docs/">Documentation</a>
      <a href="/blog/feed.xml">RSS Feed</a>
    </div>
  </div>
</footer>`;
}

function renderTocList(toc) {
  if (toc.length === 0) return '';
  const items = toc
    .map(
      item =>
        `<li class="toc-h${item.level}"><a href="#${escapeHtml(item.id)}">${escapeHtml(item.text)}</a></li>`,
    )
    .join('');
  return `<ul class="toc-list">${items}</ul>`;
}

export function renderArticlePage(post, allPosts) {
  const canonicalUrl = `${SITE_ORIGIN}/blog/${post.slug}/`;
  const ogImage = post.heroImage ? `${SITE_ORIGIN}${post.heroImage}` : `${SITE_ORIGIN}/og-image.png`;
  const humanDate = formatHumanDate(post.date);
  const tocHtml = renderTocList(post.toc);
  const otherPosts = allPosts.filter(candidate => candidate.slug !== post.slug).slice(0, 3);

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.summary,
    datePublished: post.date,
    dateModified: post.updated ?? post.date,
    image: [ogImage],
    author: {
      '@type': 'Organization',
      name: post.author,
      url: SITE_ORIGIN,
    },
    publisher: {
      '@type': 'Organization',
      name: 'Astro Chaganti',
      url: SITE_ORIGIN,
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': canonicalUrl,
    },
  });

  const whatsAppText = encodeURIComponent(`${post.title}: ${canonicalUrl}`);

  const heroHtml = post.heroImage
    ? `<figure class="hero-figure">
        <img src="${escapeHtml(post.heroImage)}" alt="${escapeHtml(post.heroAlt ?? post.title)}" width="1408" height="792" fetchpriority="high" decoding="async">
        ${post.heroCaption ? `<figcaption>${escapeHtml(post.heroCaption)}</figcaption>` : ''}
      </figure>`
    : '';

  const mobileToc = tocHtml
    ? `<details class="toc-mobile"><summary>On this page</summary>${tocHtml}</details>`
    : '';

  const moreArticlesHtml =
    otherPosts.length > 0
      ? `<div class="rail-box">
          <h2 class="rail-heading">More from the Almanac</h2>
          <ul class="toc-list">
            ${otherPosts
              .map(
                p =>
                  `<li><a href="/blog/${escapeHtml(p.slug)}/">${escapeHtml(p.title)}</a></li>`,
              )
              .join('')}
          </ul>
        </div>`
      : '';

  const tagsHtml =
    post.tags.length > 0
      ? `<ul class="tag-list" aria-label="Article topics">${post.tags
          .map(tag => `<li class="tag-chip">${escapeHtml(tag)}</li>`)
          .join('')}</ul>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(post.title)} | Astro Chaganti Panchangam</title>
  <meta name="description" content="${escapeHtml(post.summary)}">
  <link rel="icon" href="${FAVICON_DATA_URI}">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
  <link rel="alternate" type="application/rss+xml" title="Astro Chaganti Sacred Almanac Blog" href="${SITE_ORIGIN}/blog/feed.xml">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="Astro Chaganti Panchangam">
  <meta property="og:title" content="${escapeHtml(post.title)}">
  <meta property="og:description" content="${escapeHtml(post.summary)}">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta property="og:image" content="${escapeHtml(ogImage)}">
  <meta property="article:published_time" content="${escapeHtml(post.date)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(post.title)}">
  <meta name="twitter:description" content="${escapeHtml(post.summary)}">
  <meta name="twitter:image" content="${escapeHtml(ogImage)}">
  <script type="application/ld+json">${jsonLd}</script>
  <style>${BLOG_STYLES}</style>
</head>
<body>
<a class="skip-link" href="#main">Skip to article</a>
${renderHeader(false)}
<main class="blog-shell" id="main">
  <nav class="breadcrumb" aria-label="Breadcrumb">
    <a href="/">Panchangam</a>
    <span aria-hidden="true">/</span>
    <a href="/blog/">Blog</a>
    <span aria-hidden="true">/</span>
    <span>${escapeHtml(post.category)}</span>
  </nav>

  <header class="article-header">
    <div class="article-meta">
      <span class="article-category">${escapeHtml(post.category)}</span>
      <time datetime="${escapeHtml(post.date)}">${escapeHtml(humanDate)}</time>
      <span aria-hidden="true">·</span>
      <span>${escapeHtml(post.readingTime)}</span>
      <span aria-hidden="true">·</span>
      <span>By ${escapeHtml(post.author)}</span>
    </div>
    <h1 class="article-title">${escapeHtml(post.title)}</h1>
    ${post.subtitle ? `<p class="article-subtitle">${escapeHtml(post.subtitle)}</p>` : ''}
  </header>

  ${heroHtml}

  <div class="article-grid">
    <div>
      ${mobileToc}
      <article class="article-prose">
        ${post.html}
        ${tagsHtml}
        <div class="share-bar">
          <span>Check live local timings for your city:</span>
          <div class="share-actions">
            <a class="btn-link btn-primary" href="/">Open Today's Panchangam</a>
            <a class="btn-link" href="https://wa.me/?text=${whatsAppText}" target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
          </div>
        </div>
      </article>
    </div>

    <aside class="toc-rail" aria-label="Article outline and tools">
      ${
        tocHtml
          ? `<div class="rail-box">
              <h2 class="rail-heading">On this page</h2>
              ${tocHtml}
            </div>`
          : ''
      }
      <div class="rail-box">
        <h2 class="rail-heading">Daily Almanac Tools</h2>
        <p style="margin:0;font-size:0.875rem;color:var(--ux-muted);">View sunrise Tithi, Nakshatra, Rahu Kalam, and Ekadashi feeds for 22 cities across three calculation systems.</p>
        <div class="rail-links">
          <a href="/">Today's Panchangam</a>
          <a href="/#subscribe">Subscribe to Ekadashi Feed</a>
        </div>
      </div>
      ${moreArticlesHtml}
    </aside>
  </div>
</main>
<dialog class="img-lightbox" id="img-lightbox" closedby="any" aria-label="Enlarged illustration">
  <form method="dialog" class="img-lightbox-head">
    <span class="img-lightbox-caption" id="img-lightbox-caption"></span>
    <button type="submit" class="img-lightbox-close">Close</button>
  </form>
  <div class="img-lightbox-body" id="img-lightbox-body"></div>
</dialog>
<script>
  (() => {
    const dialog = document.getElementById('img-lightbox');
    const bodyEl = document.getElementById('img-lightbox-body');
    const captionEl = document.getElementById('img-lightbox-caption');
    if (!dialog || !bodyEl || !captionEl || typeof dialog.showModal !== 'function') return;
    document.querySelectorAll('.hero-figure img, .blog-figure img').forEach(img => {
      img.addEventListener('click', () => {
        const enlarged = document.createElement('img');
        enlarged.src = img.currentSrc || img.src;
        enlarged.alt = img.alt || '';
        enlarged.width = 1408;
        enlarged.height = 792;
        bodyEl.replaceChildren(enlarged);
        const figcap = img.closest('figure')?.querySelector('figcaption');
        captionEl.textContent = figcap ? figcap.textContent : (img.alt || '');
        dialog.showModal();
      });
    });
    dialog.addEventListener('click', event => {
      if (event.target === dialog) dialog.close();
    });
  })();
</script>
${renderFooter()}
</body>
</html>`;
}

export function renderBlogIndex(posts) {
  const canonicalUrl = `${SITE_ORIGIN}/blog/`;
  const [featured, ...rest] = posts;

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: 'Astro Chaganti: Sacred Almanac Blog',
    description:
      'Devotional essays, festival histories, cultural traditions, and engine-verified Panchangam guides.',
    url: canonicalUrl,
    publisher: {
      '@type': 'Organization',
      name: 'Astro Chaganti',
      url: SITE_ORIGIN,
    },
  });

  const featuredHtml = featured
    ? `<section aria-label="Featured article">
        <article class="index-lead-card${featured.heroImage ? ' has-media' : ''}">
          ${
            featured.heroImage
              ? `<a class="index-lead-media" href="/blog/${escapeHtml(featured.slug)}/">
                  <img src="${escapeHtml(featured.heroImage)}" alt="${escapeHtml(featured.heroAlt ?? featured.title)}" width="1280" height="720" fetchpriority="high">
                </a>`
              : ''
          }
          <div class="index-lead-body">
            <div class="article-meta">
              <span class="article-category">${escapeHtml(featured.category)}</span>
              <time datetime="${escapeHtml(featured.date)}">${escapeHtml(formatHumanDate(featured.date))}</time>
              <span aria-hidden="true">·</span>
              <span>${escapeHtml(featured.readingTime)}</span>
            </div>
            <h2 class="index-lead-title"><a href="/blog/${escapeHtml(featured.slug)}/">${escapeHtml(featured.title)}</a></h2>
            <p class="index-lead-summary">${escapeHtml(featured.summary)}</p>
            <div>
              <a class="btn-link btn-primary" href="/blog/${escapeHtml(featured.slug)}/">Read article</a>
            </div>
          </div>
        </article>
      </section>`
    : '';

  const archivePosts = rest.length > 0 ? rest : posts;
  const archiveHtml =
    archivePosts.length > 0
      ? `<section aria-labelledby="all-articles-heading">
          <h2 class="archive-heading" id="all-articles-heading">All Articles</h2>
          <ul class="archive-list">
            ${archivePosts
              .map(
                post => `<li class="archive-item">
                  <div class="article-meta" style="margin-bottom:0;">
                    <time datetime="${escapeHtml(post.date)}">${escapeHtml(formatHumanDate(post.date))}</time>
                    <span aria-hidden="true">·</span>
                    <span>${escapeHtml(post.category)}</span>
                    <span aria-hidden="true">·</span>
                    <span>${escapeHtml(post.readingTime)}</span>
                  </div>
                  <a class="archive-title" href="/blog/${escapeHtml(post.slug)}/">${escapeHtml(post.title)}</a>
                  <p style="margin:0;color:var(--ux-muted);font-size:0.9375rem;">${escapeHtml(post.summary)}</p>
                </li>`,
              )
              .join('')}
          </ul>
        </section>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sacred Almanac Blog | Astro Chaganti Panchangam</title>
  <meta name="description" content="Devotional articles on Telugu and Vedic festivals, Purana stories, temple traditions, rituals, and verified Panchangam timings across India and the diaspora.">
  <link rel="icon" href="${FAVICON_DATA_URI}">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
  <link rel="alternate" type="application/rss+xml" title="Astro Chaganti Sacred Almanac Blog" href="${SITE_ORIGIN}/blog/feed.xml">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Astro Chaganti Panchangam">
  <meta property="og:title" content="Sacred Almanac Blog | Astro Chaganti Panchangam">
  <meta property="og:description" content="Devotional essays, Purana legends, temple history, rituals, and verified Panchangam timings.">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta property="og:image" content="${SITE_ORIGIN}/og-image.png">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">${jsonLd}</script>
  <style>${BLOG_STYLES}</style>
</head>
<body>
<a class="skip-link" href="#main">Skip to articles</a>
${renderHeader(true)}
<main class="blog-shell" id="main">
  <header class="index-intro">
    <h1 class="article-title">Sacred Almanac Blog</h1>
    <p class="article-subtitle">Devotional stories, temple history, cultural traditions, and Drik-verified observance timings from Astro Chaganti.</p>
  </header>
  ${featuredHtml}
  ${archiveHtml}
</main>
<dialog class="img-lightbox" id="img-lightbox" closedby="any" aria-label="Enlarged illustration">
  <form method="dialog" class="img-lightbox-head">
    <span class="img-lightbox-caption" id="img-lightbox-caption"></span>
    <button type="submit" class="img-lightbox-close">Close</button>
  </form>
  <div class="img-lightbox-body" id="img-lightbox-body"></div>
</dialog>
<script>
  (() => {
    const dialog = document.getElementById('img-lightbox');
    const bodyEl = document.getElementById('img-lightbox-body');
    const captionEl = document.getElementById('img-lightbox-caption');
    if (!dialog || !bodyEl || !captionEl || typeof dialog.showModal !== 'function') return;
    document.querySelectorAll('.hero-figure img, .blog-figure img').forEach(img => {
      img.addEventListener('click', () => {
        const enlarged = document.createElement('img');
        enlarged.src = img.currentSrc || img.src;
        enlarged.alt = img.alt || '';
        enlarged.width = 1408;
        enlarged.height = 792;
        bodyEl.replaceChildren(enlarged);
        const figcap = img.closest('figure')?.querySelector('figcaption');
        captionEl.textContent = figcap ? figcap.textContent : (img.alt || '');
        dialog.showModal();
      });
    });
    dialog.addEventListener('click', event => {
      if (event.target === dialog) dialog.close();
    });
  })();
</script>
${renderFooter()}
</body>
</html>`;
}

export function renderRssFeed(posts) {
  const itemsXml = posts
    .map(post => {
      const url = `${SITE_ORIGIN}/blog/${post.slug}/`;
      const pubDate = new Date(`${post.date}T00:00:00Z`).toUTCString();
      return `    <item>
      <title>${escapeHtml(post.title)}</title>
      <link>${escapeHtml(url)}</link>
      <guid isPermaLink="true">${escapeHtml(url)}</guid>
      <pubDate>${escapeHtml(pubDate)}</pubDate>
      <category>${escapeHtml(post.category)}</category>
      <description>${escapeHtml(post.summary)}</description>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Astro Chaganti: Sacred Almanac Blog</title>
    <link>${SITE_ORIGIN}/blog/</link>
    <atom:link href="${SITE_ORIGIN}/blog/feed.xml" rel="self" type="application/rss+xml"/>
    <description>Devotional essays, Purana stories, temple traditions, and engine-verified Telugu Panchangam observance guides.</description>
    <language>en-IN</language>
${itemsXml}
  </channel>
</rss>
`;
}
