import { consultationUrl } from '../../src/lib/consultation.ts';
import { type BlogPost, type TocItem, escapeHtml } from './markdown.ts';

export const SITE_ORIGIN = 'https://astrochaganti.com';

const FAVICON_DATA_URI =
  'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 48 48%22><ellipse cx=%2224%22 cy=%2224%22 rx=%2221%22 ry=%227%22 transform=%22rotate(-8 24 24)%22 fill=%22none%22 stroke=%22%238E2A1F%22 stroke-width=%221.6%22 stroke-opacity=%220.82%22/><ellipse cx=%2224%22 cy=%2224%22 rx=%2212%22 ry=%2219%22 transform=%22rotate(22 24 24)%22 fill=%22none%22 stroke=%22%238E2A1F%22 stroke-width=%221.3%22 stroke-opacity=%220.6%22/><circle cx=%2213.5%22 cy=%2216%22 r=%221.6%22 fill=%22%238E2A1F%22 fill-opacity=%220.8%22/><circle cx=%2234.5%22 cy=%2232%22 r=%221.6%22 fill=%22%238E2A1F%22 fill-opacity=%220.8%22/><circle cx=%2224%22 cy=%2224%22 r=%222.8%22 fill=%22%238E2A1F%22/></svg>';

export const BLOG_STYLES = `
:root {
  color-scheme: light;
  --brand: #8e2a1f;
  --indigo: #8e2a1f;
  --indigo-bg: rgba(142, 42, 31, 0.08);
  --indigo-border: rgba(142, 42, 31, 0.22);
  --brand-display: Georgia, 'Times New Roman', serif;
  --brand-sans: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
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
  --ux-selected: rgba(142, 42, 31, 0.07);
  --ux-focus: var(--ux-brand);
  --ux-space-1: 0.25rem;
  --ux-space-2: 0.5rem;
  --ux-space-3: 0.75rem;
  --ux-space-4: 1rem;
  --ux-space-5: 1.5rem;
  --ux-space-6: 2rem;
  --ux-text-xs: 0.75rem;
  --ux-text-sm: 0.875rem;
  --ux-text-md: 1rem;
  --ux-text-lg: 1.25rem;
  --ux-text-xl: 2rem;
  --ux-text-display-compact: 1.45rem;
  --ux-touch-target: 44px;
  --ux-prose-measure: 68ch;
}

@media (max-width: 767px) {
  :root {
    --ux-text-xl: var(--ux-text-display-compact);
  }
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
  padding: 0 1rem 2rem;
  background: var(--ux-ground);
  color: var(--ux-ink);
  font-family: var(--brand-sans);
  font-size: 1rem;
  line-height: 1.6;
  text-rendering: optimizeLegibility;
}

:where(button, a, select, input, summary):focus-visible {
  outline: 2px solid var(--ux-focus);
  outline-offset: 3px;
}

.skip-link {
  position: absolute;
  left: -9999px;
  top: 0;
  z-index: 100;
  background: var(--ux-brand);
  color: #fbf3ea;
  font-weight: 600;
  padding: 0.55rem 1rem;
  border-radius: 0 0 8px 0;
  text-decoration: none;
}

.skip-link:focus {
  left: 0;
}

/* ── Exact One-Shell Navigation (identical to index.html + ux-concept.css) ── */
#m-topbar,
#m-drawer-scrim {
  display: none;
}

#sidebar {
  display: none;
}

.sidebar-brand {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  height: 72px;
  padding: 0 1.25rem;
  border-bottom: 1px solid #e7decc;
  flex: none;
}

.sidebar-brand-name {
  font-family: var(--brand-display);
  font-size: 1.06rem;
  font-weight: 400;
  color: #1f1a17;
  line-height: 1.2;
}

.sidebar-brand-name em {
  color: var(--brand);
  font-style: italic;
}

.sidebar-nav-groups {
  padding: var(--ux-space-5) var(--ux-space-3);
  flex: 1 1 auto;
}

.sidebar-group-label {
  margin: 0;
  padding: 0 0.8rem 0.3rem;
  color: var(--ux-hint);
  font-family: var(--brand-sans);
  font-size: 0.64rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  line-height: 1;
  text-transform: uppercase;
}

.sidebar-group + .sidebar-group {
  margin-top: 0.85rem;
}

.sidebar-nav {
  list-style: none;
  padding: 0;
  margin: 0;
}

.sidebar-item {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  min-height: var(--ux-touch-target);
  gap: var(--ux-space-3);
  padding: 0.65rem 0.8rem;
  border: 1px solid transparent;
  border-radius: 4px;
  background: none;
  cursor: pointer;
  font-family: inherit;
  font-size: var(--ux-text-sm);
  color: #58504a;
  text-align: left;
  text-decoration: none;
  transition: color 120ms ease, background-color 120ms ease;
}

.sidebar-item:hover {
  background: #f2ecdf;
  color: #1f1a17;
}

.sidebar-item.active {
  border-color: transparent;
  background: var(--ux-selected);
  color: var(--indigo);
  font-weight: 600;
}

.sidebar-icon-visual {
  display: contents;
}

.sidebar-icon {
  position: relative;
  flex: 0 0 1.25rem;
  width: 1.25rem;
  height: 1.25rem;
  overflow: hidden;
  color: transparent;
  font-size: 0;
}

.sidebar-icon::before {
  content: '';
  display: block;
  width: 100%;
  height: 100%;
  background-color: var(--ux-hint);
  -webkit-mask: var(--nav-symbol) center / contain no-repeat;
  mask: var(--nav-symbol) center / contain no-repeat;
}

.sidebar-item.active .sidebar-icon::before {
  background-color: var(--ux-brand);
}

#sidebar-today { --nav-symbol: url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.6%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Ccircle%20cx%3D%2212%22%20cy%3D%2212%22%20r%3D%224%22%2F%3E%3Cpath%20d%3D%22M12%202v2m0%2016v2M2%2012h2m16%200h2M5%205l1.5%201.5m11%2011L19%2019M5%2019l1.5-1.5m11-11L19%205%22%2F%3E%3C%2Fsvg%3E"); }
#sidebar-gochara { --nav-symbol: url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.6%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Ccircle%20cx%3D%2212%22%20cy%3D%2212%22%20r%3D%226%22%2F%3E%3Cellipse%20cx%3D%2212%22%20cy%3D%2212%22%20rx%3D%2211%22%20ry%3D%223.5%22%20transform%3D%22rotate%28-30%2012%2012%29%22%2F%3E%3C%2Fsvg%3E"); }
#sidebar-tarabalam { --nav-symbol: url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.6%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Ccircle%20cx%3D%2212%22%20cy%3D%2212%22%20r%3D%229%22%2F%3E%3Cpath%20d%3D%22M12%206v6l4%202%22%2F%3E%3C%2Fsvg%3E"); }
#sidebar-profiles { --nav-symbol: url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.6%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Ccircle%20cx%3D%2212%22%20cy%3D%228%22%20r%3D%224%22%2F%3E%3Cpath%20d%3D%22M4%2021v-2a8%208%200%200%201%2016%200v2%22%2F%3E%3C%2Fsvg%3E"); }
#sidebar-festivals { --nav-symbol: url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.6%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M3%2014h18c-1%205-4%207-9%207s-8-2-9-7Zm9-2c-4-3-3-6%200-10%203%204%204%207%200%2010Z%22%2F%3E%3C%2Fsvg%3E"); }
#sidebar-subscribe { --nav-symbol: url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.6%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Crect%20x%3D%223%22%20y%3D%225%22%20width%3D%2218%22%20height%3D%2216%22%20rx%3D%222%22%2F%3E%3Cpath%20d%3D%22M7%202v6m10-6v6M3%2011h18M7%2015h3m4%200h3%22%2F%3E%3C%2Fsvg%3E"); }
#sidebar a[href='/blog/'] { --nav-symbol: url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.6%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M4%2019.5A2.5%202.5%200%200%201%206.5%2017H20%22%2F%3E%3Cpath%20d%3D%22M6.5%202H20v20H6.5A2.5%202.5%200%200%201%204%2019.5v-15A2.5%202.5%200%200%201%206.5%202Z%22%2F%3E%3Cpath%20d%3D%22M8%207h8m-8%204h6%22%2F%3E%3C%2Fsvg%3E"); }
#sidebar a[href='/docs/'] { --nav-symbol: url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.6%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M12%205C9%203%205%203%202%204v16c3-1%207-1%2010%201%203-2%207-2%2010-1V4c-3-1-7-1-10%201Zm0%200v16%22%2F%3E%3C%2Fsvg%3E"); }
.sidebar-app { --nav-symbol: url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.6%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M10%204H4v16h16v-6M14%203h7v7M21%203l-10%2010%22%2F%3E%3C%2Fsvg%3E"); }

.sidebar-label {
  flex: 1;
  min-width: 0;
  line-height: 1.3;
}

.sidebar-shloka {
  padding: 1rem 1rem 0.75rem;
  border-top: 1px solid #e7decc;
  flex: none;
}

.sidebar-shloka-lines {
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
  font-family: var(--brand-display);
  font-style: italic;
  font-size: 0.71rem;
  line-height: 1.55;
  color: var(--ux-muted);
}

.sidebar-shloka-gist {
  margin-top: 0.45rem;
  font-size: 0.68rem;
  color: var(--ux-hint);
  letter-spacing: 0.01em;
}

.sidebar-footer {
  padding: var(--ux-space-2) var(--ux-space-3) var(--ux-space-3);
  border-top: 1px solid #e7decc;
  font-size: 0.72rem;
  color: #746b5e;
  line-height: 1.5;
  flex: none;
}

.sidebar-footer-list {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--ux-space-1);
  padding: 0;
  margin: 0;
  list-style: none;
}

.sidebar-secondary {
  justify-content: center;
  min-height: var(--ux-touch-target);
  padding: var(--ux-space-2);
  color: var(--ux-hint);
  font-size: var(--ux-text-xs);
  text-align: center;
}

.page {
  max-width: 760px;
  margin: 0 auto;
}

@media (min-width: 960px) {
  body {
    padding: 0 0 2rem 232px;
  }

  #sidebar {
    display: flex;
    flex-direction: column;
    position: fixed;
    left: 0;
    top: 0;
    bottom: 0;
    width: 232px;
    background: #fff;
    border-right: 1px solid #ddd2bc;
    z-index: 10;
    overflow-y: auto;
  }

  .page {
    width: min(100%, 880px);
    max-width: 880px;
    margin-inline: auto;
    padding: 0 2rem 2.5rem;
  }
}

@media (max-width: 959px) {
  body[data-mode="mobile"] {
    padding: 52px 0.85rem 1.5rem;
  }

  body[data-mode="mobile"] .page {
    width: 100%;
    max-width: none;
    margin: 0;
    padding: 0;
  }

  body[data-mode="mobile"] #m-topbar {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: 52px;
    padding: 0 0.85rem;
    background: rgba(255, 255, 255, 0.94);
    backdrop-filter: saturate(180%) blur(10px);
    -webkit-backdrop-filter: saturate(180%) blur(10px);
    border-bottom: 1px solid #e7decc;
    z-index: 50;
  }

  #m-topbar .m-brand {
    font-family: var(--brand-display);
    font-size: 1.05rem;
    font-weight: 700;
    letter-spacing: 0.005em;
    color: #1f1a17;
    flex: 1;
    min-width: 0;
    line-height: 1.15;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    text-decoration: none;
  }

  #m-topbar .m-brand .m-brand-mark {
    flex: none;
    width: 30px;
    height: 30px;
    display: inline-block;
  }

  #m-topbar .m-brand .m-brand-word {
    display: inline;
    white-space: nowrap;
  }

  #m-topbar .m-brand .m-brand-word em {
    color: var(--brand);
    font-style: italic;
  }

  #m-topbar #m-nav-btn,
  #m-topbar .m-topbar-spacer {
    flex: none;
    width: 44px;
    height: 44px;
  }

  #m-topbar #m-nav-btn {
    border: 0;
    background: transparent;
    padding: 0;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  #m-topbar #m-nav-btn .m-nav-icon {
    font-size: 1.15rem;
    line-height: 1;
    color: #1f1a17;
  }

  #m-topbar #m-nav-btn:active {
    background: #e7decc;
    border-radius: 8px;
  }

  body[data-mode="mobile"] #m-drawer-scrim {
    display: block;
    position: fixed;
    inset: 0;
    background: rgba(31, 26, 23, 0.4);
    z-index: 60;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.18s ease;
  }

  body[data-mode="mobile"].m-nav-open #m-drawer-scrim {
    opacity: 1;
    pointer-events: auto;
  }

  body[data-mode="mobile"] #sidebar {
    display: flex;
    flex-direction: column;
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    width: min(78vw, 300px);
    background: #fff;
    border-right: 1px solid #ddd2bc;
    z-index: 70;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    box-shadow: 8px 0 24px rgba(31, 26, 23, 0.18);
    transform: translateX(-102%);
    transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
  }

  body[data-mode="mobile"].m-nav-open #sidebar {
    transform: translateX(0);
  }
}

/* ── Blog Surface inside <main class="page"> (max-width: 760px register) ── */
.blog-surface {
  max-width: 760px;
  margin-inline: auto;
  padding: var(--ux-space-5) 0 var(--ux-space-6);
}

h1, h2, h3, h4, th {
  text-wrap: balance;
}

p, li, blockquote {
  text-wrap: pretty;
}

.blog-head-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  padding-bottom: var(--ux-space-3);
}

.m-page-title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25rem var(--ux-space-3);
  margin: 0;
}

.m-page-title-main {
  color: var(--ux-ink);
  font-family: var(--brand-display);
  font-size: var(--ux-text-xl);
  font-weight: 400;
  line-height: 1.25;
}

.m-page-title-sub {
  color: var(--ux-hint);
  font-family: var(--brand-sans);
  font-size: var(--ux-text-sm);
  font-weight: 400;
}

@media (max-width: 959px) {
  .m-page-title {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.15rem;
  }

  .m-page-title-main {
    font-size: var(--ux-text-lg);
  }
}

.rss-link {
  display: inline-flex;
  align-items: center;
  min-height: var(--ux-touch-target);
  color: var(--ux-brand);
  font-size: var(--ux-text-xs);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 0.18em;
}

/* ── Blog Index List (matches Profiles calm roster register) ── */
.blog-index-list {
  margin: var(--ux-space-2) 0 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--ux-line);
}

.blog-index-item {
  padding: 1.25rem 0;
  border-bottom: 1px solid var(--ux-line);
}

.blog-index-link {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1rem 1.35rem;
  align-items: center;
  text-decoration: none;
  color: inherit;
}

@media (min-width: 640px) {
  .blog-index-link.has-thumb {
    grid-template-columns: minmax(0, 1fr) 156px;
  }
}

.blog-index-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.65rem;
  color: var(--ux-hint);
  font-size: var(--ux-text-xs);
  margin-bottom: 0.35rem;
}

.blog-index-cat {
  color: var(--ux-amber);
  font-weight: 600;
}

.blog-index-title {
  margin: 0 0 0.4rem;
  font-family: var(--brand-display);
  font-size: var(--ux-text-lg);
  font-weight: 400;
  line-height: 1.3;
  color: var(--ux-ink);
}

.blog-index-link:hover .blog-index-title {
  color: var(--ux-brand);
  text-decoration: underline;
  text-underline-offset: 0.16em;
}

.blog-index-summary {
  margin: 0;
  max-width: 64ch;
  color: var(--ux-muted);
  font-size: var(--ux-text-sm);
  line-height: 1.58;
}

.blog-index-read {
  display: inline-block;
  margin-top: 0.5rem;
  color: var(--ux-brand);
  font-size: var(--ux-text-xs);
  font-weight: 600;
}

.blog-index-thumb {
  border: 1px solid var(--ux-line);
  border-radius: 6px;
  overflow: hidden;
  background: var(--ux-surface);
}

.blog-index-thumb img {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 16 / 9;
  object-fit: cover;
}

/* ── Article View (single centered reading column inside the same shell) ── */
.blog-back-nav {
  margin: 0 0 0.75rem;
}

.blog-back-link {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: var(--ux-touch-target);
  color: var(--ux-brand);
  font-size: var(--ux-text-sm);
  font-weight: 600;
  text-decoration: none;
}

.blog-back-link:hover {
  text-decoration: underline;
  text-underline-offset: 0.18em;
}

.blog-article {
  max-width: var(--ux-prose-measure);
}

.article-header {
  margin-bottom: 1.35rem;
  padding-bottom: 1.15rem;
  border-bottom: 1px solid var(--ux-line);
}

.article-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.7rem;
  color: var(--ux-hint);
  font-size: var(--ux-text-xs);
  margin-bottom: 0.6rem;
}

.article-category {
  padding: 0.1rem 0.45rem;
  border-radius: 4px;
  background: var(--ux-amber-tint);
  border: 1px solid var(--ux-amber-border);
  color: var(--ux-amber);
  font-weight: 600;
}

.article-title {
  margin: 0;
  font-family: var(--brand-display);
  font-size: var(--ux-text-xl);
  font-weight: 400;
  line-height: 1.22;
  color: var(--ux-ink);
}

.article-subtitle {
  margin: 0.65rem 0 0;
  font-family: var(--brand-display);
  font-style: italic;
  font-size: 1.0625rem;
  line-height: 1.5;
  color: var(--ux-muted);
}

.hero-figure,
.blog-figure {
  margin: 1.5rem 0;
  border: 1px solid var(--ux-line);
  border-radius: 8px;
  overflow: hidden;
  background: var(--ux-surface);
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
  padding: 0.65rem 0.9rem;
  color: var(--ux-muted);
  font-size: 0.8125rem;
  line-height: 1.5;
  border-top: 1px solid var(--ux-line-soft);
  background: var(--ux-surface);
}

.blog-contents {
  margin: 0 0 1.5rem;
  padding: 0.65rem 0.95rem;
  border: 1px solid var(--ux-line);
  border-radius: 6px;
  background: rgba(255, 252, 245, 0.72);
}

.blog-contents summary {
  cursor: pointer;
  font-size: var(--ux-text-sm);
  font-weight: 600;
  color: var(--ux-ink);
}

.toc-list {
  list-style: none;
  margin: 0.55rem 0 0.15rem;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.toc-list a {
  display: block;
  padding: 0.28rem 0.4rem;
  border-radius: 4px;
  color: var(--ux-muted);
  font-size: var(--ux-text-sm);
  line-height: 1.38;
  text-decoration: none;
}

.toc-list a:hover {
  background: var(--ux-brand-tint);
  color: var(--ux-brand);
}

.toc-list li.toc-h3 a {
  padding-left: 1.05rem;
  font-size: 0.8125rem;
  color: var(--ux-hint);
}

.article-prose {
  line-height: 1.68;
  overflow-wrap: break-word;
}

.article-prose p {
  margin: 0 0 1.1rem;
  color: var(--ux-ink);
}

.article-prose h2 {
  margin: 2.1rem 0 0.7rem;
  padding-top: 1.15rem;
  border-top: 1px solid var(--ux-line);
  font-family: var(--brand-display);
  font-size: 1.375rem;
  font-weight: 400;
  line-height: 1.28;
  color: var(--ux-ink);
  scroll-margin-top: 1.25rem;
}

.article-prose h3 {
  margin: 1.5rem 0 0.5rem;
  font-family: var(--brand-display);
  font-size: 1.125rem;
  font-weight: 700;
  line-height: 1.35;
  color: var(--ux-ink);
  scroll-margin-top: 1.25rem;
}

.article-prose h4 {
  margin: 1.25rem 0 0.4rem;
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
  margin: 0 0 1.2rem;
  padding-left: 1.35rem;
}

.article-prose li {
  margin-bottom: 0.4rem;
}

.article-prose code {
  padding: 0.1rem 0.35rem;
  border-radius: 4px;
  background: var(--ux-surface);
  border: 1px solid var(--ux-line);
  font-size: 0.875em;
}

.article-prose hr {
  border: 0;
  border-top: 1px solid var(--ux-line);
  margin: 1.85rem 0;
}

.article-prose blockquote {
  margin: 1.35rem 0;
  padding: 0.9rem 1.1rem;
  background: rgba(255, 252, 245, 0.72);
  border: 1px solid var(--ux-line);
  border-radius: 6px;
  font-family: var(--brand-display);
  font-style: italic;
  color: var(--ux-muted);
}

.article-prose blockquote p {
  margin: 0;
  color: inherit;
}

.blog-shloka {
  margin: 1.5rem 0;
  padding: 1.05rem 1.15rem;
  background: var(--ux-surface);
  border: 1px solid var(--ux-brand-border);
  border-radius: 8px;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.blog-shloka-line {
  font-family: var(--brand-display);
  font-style: italic;
  font-size: 1rem;
  line-height: 1.55;
  color: var(--ux-ink);
}

.blog-shloka-cite {
  margin-top: 0.35rem;
  font-size: var(--ux-text-xs);
  color: var(--ux-hint);
}

.blog-callout {
  margin: 1.4rem 0;
  padding: 0.95rem 1.1rem;
  border-radius: 8px;
  border: 1px solid var(--ux-line);
  background: var(--ux-surface);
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
  font-size: var(--ux-text-sm);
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
  margin-top: 0.55rem;
}

.blog-table-wrap {
  width: 100%;
  overflow-x: auto;
  overscroll-behavior-inline: contain;
  margin: 1.4rem 0;
  border: 1px solid var(--ux-line);
  border-radius: 8px;
  background: var(--ux-surface);
}

.blog-table-wrap table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.84rem;
  font-variant-numeric: tabular-nums;
}

.blog-table-wrap th,
.blog-table-wrap td {
  text-align: left;
  padding: 0.6rem 0.75rem;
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
  gap: 0.4rem;
  list-style: none;
  padding: 0;
  margin: 1.6rem 0 0;
}

.tag-chip {
  padding: 0.16rem 0.55rem;
  border-radius: 4px;
  background: rgba(255, 252, 245, 0.72);
  border: 1px solid var(--ux-line);
  color: var(--ux-muted);
  font-size: var(--ux-text-xs);
}

.article-footer-bar {
  margin-top: 1.5rem;
  padding-top: 1.15rem;
  border-top: 1px solid var(--ux-line);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.btn-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--ux-touch-target);
  padding: 0.45rem 0.9rem;
  border-radius: 6px;
  border: 1px solid var(--ux-brand-border);
  background: var(--ux-brand-tint);
  color: var(--ux-brand);
  font-family: inherit;
  font-size: var(--ux-text-sm);
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}

.btn-link:hover {
  background: rgba(142, 42, 31, 0.13);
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
  font-size: var(--ux-text-sm);
  color: var(--ux-muted);
}

.img-lightbox-close {
  min-height: var(--ux-touch-target);
  padding: 0.35rem 0.85rem;
  border-radius: 6px;
  border: 1px solid var(--ux-brand-border);
  background: var(--ux-surface);
  color: var(--ux-brand);
  font-family: inherit;
  font-size: var(--ux-text-sm);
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
`;

const SHARED_SHELL_MARKUP = `<header id="m-topbar" role="banner">
  <button id="m-nav-btn" type="button" aria-controls="sidebar" aria-expanded="false" aria-label="Open navigation">
    <span class="m-nav-icon" aria-hidden="true">☰</span>
  </button>
  <a class="m-brand" href="/">
    <svg class="m-brand-mark" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <ellipse cx="24" cy="24" rx="21" ry="7" transform="rotate(-8 24 24)" fill="none" stroke="var(--brand)" stroke-width="1.6" stroke-opacity="0.82"/>
      <ellipse cx="24" cy="24" rx="12" ry="19" transform="rotate(22 24 24)" fill="none" stroke="var(--brand)" stroke-width="1.3" stroke-opacity="0.6"/>
      <circle cx="13.5" cy="16" r="1.6" fill="var(--brand)" fill-opacity="0.8"/>
      <circle cx="34.5" cy="32" r="1.6" fill="var(--brand)" fill-opacity="0.8"/>
      <circle cx="24" cy="24" r="2.8" fill="var(--brand)"/>
    </svg>
    <span class="m-brand-word">Astro <em>Chaganti</em></span>
  </a>
  <span class="m-topbar-spacer" aria-hidden="true"></span>
</header>

<div id="m-drawer-scrim" aria-hidden="true"></div>

<nav id="sidebar" aria-label="Main navigation">
  <div class="sidebar-brand">
    <svg class="sunmoon" viewBox="0 0 48 48" aria-hidden="true" focusable="false" style="width:32px;height:32px;flex:none;">
      <ellipse cx="24" cy="24" rx="21" ry="7" transform="rotate(-8 24 24)" fill="none" stroke="var(--brand)" stroke-width="1.6" stroke-opacity="0.82"/>
      <ellipse cx="24" cy="24" rx="12" ry="19" transform="rotate(22 24 24)" fill="none" stroke="var(--brand)" stroke-width="1.3" stroke-opacity="0.6"/>
      <circle cx="13.5" cy="16" r="1.6" fill="var(--brand)" fill-opacity="0.8"/>
      <circle cx="34.5" cy="32" r="1.6" fill="var(--brand)" fill-opacity="0.8"/>
      <circle cx="24" cy="24" r="2.8" fill="var(--brand)"/>
    </svg>
    <span class="sidebar-brand-name">Astro <em>Chaganti</em></span>
  </div>
  <div class="sidebar-nav-groups">
    <section class="sidebar-group" aria-labelledby="sidebar-tools-label">
      <h2 class="sidebar-group-label" id="sidebar-tools-label">Tools</h2>
      <ul class="sidebar-nav">
        <li>
          <a class="sidebar-item" id="sidebar-today" href="/">
            <span class="sidebar-icon-visual" aria-hidden="true"><span class="sidebar-icon"></span></span>
            <span class="sidebar-label">Panchangam</span>
          </a>
        </li>
        <li>
          <a class="sidebar-item" id="sidebar-gochara" href="/#gochara">
            <span class="sidebar-icon-visual" aria-hidden="true"><span class="sidebar-icon"></span></span>
            <span class="sidebar-label">Daily Horoscope</span>
          </a>
        </li>
        <li>
          <a class="sidebar-item" id="sidebar-tarabalam" href="/#tarabalam">
            <span class="sidebar-icon-visual" aria-hidden="true"><span class="sidebar-icon"></span></span>
            <span class="sidebar-label">Muhurtam</span>
          </a>
        </li>
        <li>
          <a class="sidebar-item" id="sidebar-profiles" href="/#profiles">
            <span class="sidebar-icon-visual" aria-hidden="true"><span class="sidebar-icon"></span></span>
            <span class="sidebar-label">Profiles</span>
          </a>
        </li>
        <li>
          <a class="sidebar-item" id="sidebar-festivals" href="/#festivals">
            <span class="sidebar-icon-visual" aria-hidden="true"><span class="sidebar-icon"></span></span>
            <span class="sidebar-label">Festivals</span>
          </a>
        </li>
      </ul>
    </section>
    <section class="sidebar-group" aria-labelledby="sidebar-resources-label">
      <h2 class="sidebar-group-label" id="sidebar-resources-label">Resources</h2>
      <ul class="sidebar-nav">
        <li>
          <a class="sidebar-item" id="sidebar-subscribe" href="/#subscribe">
            <span class="sidebar-icon-visual" aria-hidden="true"><span class="sidebar-icon"></span></span>
            <span class="sidebar-label">Subscribe</span>
          </a>
        </li>
        <li>
          <a class="sidebar-item active" href="/blog/" aria-current="page">
            <span class="sidebar-icon-visual" aria-hidden="true"><span class="sidebar-icon"></span></span>
            <span class="sidebar-label">Blog</span>
          </a>
        </li>
        <li>
          <a class="sidebar-item" href="/docs/">
            <span class="sidebar-icon-visual" aria-hidden="true"><span class="sidebar-icon"></span></span>
            <span class="sidebar-label">Documentation</span>
          </a>
        </li>
        <li>
          <a class="sidebar-item sidebar-app" href="https://app.astrochaganti.com/">
            <span class="sidebar-icon-visual" aria-hidden="true"><span class="sidebar-icon">↗</span></span>
            <span class="sidebar-label">Go to app</span>
          </a>
        </li>
      </ul>
    </section>
  </div>
  <div class="sidebar-shloka">
    <div class="sidebar-shloka-lines">
      <span>satyaṃ brūyāt priyaṃ brūyān</span>
      <span>na brūyāt satyam apriyam</span>
      <span>priyaṃ ca nānṛtaṃ brūyād</span>
      <span>eṣa dharmaḥ sanātanaḥ</span>
    </div>
    <div class="sidebar-shloka-gist">Be truthful. Be kind.</div>
  </div>
  <section class="sidebar-footer" aria-label="More">
    <ul class="sidebar-footer-list">
      <li><a class="sidebar-item sidebar-secondary" id="sidebar-useinai" href="/#useinai">Use in AI</a></li>
      <li><a class="sidebar-item sidebar-secondary" id="sidebar-about" href="/#about">About</a></li>
    </ul>
  </section>
</nav>`;

const SHARED_SHELL_SCRIPT = `<script>
  (() => {
    const mq = window.matchMedia('(max-width: 959px)');
    const navBtn = document.getElementById('m-nav-btn');
    const sidebar = document.getElementById('sidebar');
    const scrim = document.getElementById('m-drawer-scrim');
    if (!navBtn || !sidebar || !scrim) return;

    let restoreFocus = null;
    const focusables = () =>
      [...sidebar.querySelectorAll('a[href], button:not([disabled])')].filter(
        el => el.offsetParent !== null,
      );

    function trapTab(e) {
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        last.focus();
        e.preventDefault();
      } else if (!e.shiftKey && document.activeElement === last) {
        first.focus();
        e.preventDefault();
      }
    }

    function syncClosedState() {
      if (mq.matches && !document.body.classList.contains('m-nav-open')) {
        sidebar.inert = true;
        sidebar.setAttribute('aria-hidden', 'true');
      } else {
        sidebar.inert = false;
        sidebar.removeAttribute('aria-hidden');
      }
    }

    function openNav() {
      restoreFocus = document.activeElement;
      sidebar.inert = false;
      sidebar.removeAttribute('aria-hidden');
      document.body.classList.add('m-nav-open');
      navBtn.setAttribute('aria-expanded', 'true');
      navBtn.setAttribute('aria-label', 'Close navigation');
      sidebar.setAttribute('role', 'dialog');
      sidebar.setAttribute('aria-modal', 'true');
      sidebar.addEventListener('keydown', trapTab);
      (sidebar.querySelector('.sidebar-item.active') || focusables()[0])?.focus();
    }

    function closeNav() {
      const wasOpen = document.body.classList.contains('m-nav-open');
      if (wasOpen) {
        document.body.classList.remove('m-nav-open');
        sidebar.removeAttribute('role');
        sidebar.removeAttribute('aria-modal');
        sidebar.removeEventListener('keydown', trapTab);
        if (restoreFocus && typeof restoreFocus.focus === 'function') restoreFocus.focus();
        restoreFocus = null;
      }
      navBtn.setAttribute('aria-expanded', 'false');
      navBtn.setAttribute('aria-label', 'Open navigation');
      syncClosedState();
    }

    function applyMode() {
      const mobile = mq.matches;
      document.body.dataset.mode = mobile ? 'mobile' : 'desktop';
      if (!mobile) closeNav();
      else syncClosedState();
    }

    navBtn.addEventListener('click', () => {
      if (document.body.classList.contains('m-nav-open')) closeNav();
      else openNav();
    });
    scrim.addEventListener('click', closeNav);
    sidebar.querySelectorAll('.sidebar-item').forEach(item => {
      item.addEventListener('click', closeNav);
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') closeNav();
    });
    mq.addEventListener('change', applyMode);
    applyMode();
  })();
</script>`;

function formatHumanDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return dt.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function renderTocList(toc: readonly TocItem[]): string {
  if (toc.length === 0) return '';
  const items = toc
    .map(
      item =>
        `<li class="toc-h${item.level}"><a href="#${escapeHtml(item.id)}">${escapeHtml(item.text)}</a></li>`,
    )
    .join('');
  return `<ul class="toc-list">${items}</ul>`;
}

const LIGHTBOX_DIALOG_MARKUP = `<dialog class="img-lightbox" id="img-lightbox" closedby="any" aria-label="Enlarged illustration">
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
</script>`;

function buildArticleJsonLd(post: BlogPost, canonicalUrl: string, ogImage: string): string {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.summary,
    datePublished: post.date,
    dateModified: post.updated ?? post.date,
    image: [ogImage],
    author: { '@type': 'Organization', name: post.author, url: SITE_ORIGIN },
    publisher: { '@type': 'Organization', name: 'Astro Chaganti', url: SITE_ORIGIN },
    mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
  });
}

function renderArticleHero(post: BlogPost): string {
  if (!post.heroImage) return '';
  const alt = escapeHtml(post.heroAlt ?? post.title);
  const caption = post.heroCaption ? `<figcaption>${escapeHtml(post.heroCaption)}</figcaption>` : '';
  return `<figure class="hero-figure">
        <img src="${escapeHtml(post.heroImage)}" alt="${alt}" width="1408" height="792" fetchpriority="high" decoding="async">
        ${caption}
      </figure>`;
}

function renderArticleTags(tags: readonly string[]): string {
  if (tags.length === 0) return '';
  const chips = tags.map(tag => `<li class="tag-chip">${escapeHtml(tag)}</li>`).join('');
  return `<ul class="tag-list" aria-label="Article topics">${chips}</ul>`;
}

function renderArticleHead(post: BlogPost, canonicalUrl: string, ogImage: string): string {
  const jsonLd = buildArticleJsonLd(post, canonicalUrl, ogImage);
  return `<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(post.title)} | Astro Chaganti Panchangam</title>
  <meta name="description" content="${escapeHtml(post.summary)}">
  <link rel="icon" href="${FAVICON_DATA_URI}">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
  <link rel="alternate" type="application/rss+xml" title="Astro Chaganti Panchangam Blog" href="${SITE_ORIGIN}/blog/feed.xml">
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
</head>`;
}

function renderArticleMain(post: BlogPost, canonicalUrl: string): string {
  const humanDate = formatHumanDate(post.date);
  const tocHtml = renderTocList(post.toc);
  const whatsAppText = encodeURIComponent(`${post.title}: ${canonicalUrl}`);
  const questionUrl = consultationUrl(`I read "${post.title}" and have a question.`, 'Blog');
  const subtitleHtml = post.subtitle
    ? `<p class="article-subtitle">${escapeHtml(post.subtitle)}</p>`
    : '';
  const contentsDisclosure = tocHtml
    ? `<details class="blog-contents"><summary>On this page</summary>${tocHtml}</details>`
    : '';

  return `<main class="page" id="main">
  <div class="blog-surface">
    <nav class="blog-back-nav" aria-label="Blog navigation">
      <a class="blog-back-link" href="/blog/">← All articles</a>
    </nav>
    <article class="blog-article">
      <header class="article-header">
        <div class="article-meta">
          <span class="article-category">${escapeHtml(post.category)}</span>
          <time datetime="${escapeHtml(post.date)}">${escapeHtml(humanDate)}</time>
          <span aria-hidden="true">·</span>
          <span>${escapeHtml(post.readingTime)}</span>
        </div>
        <h1 class="article-title">${escapeHtml(post.title)}</h1>
        ${subtitleHtml}
      </header>
      ${renderArticleHero(post)}
      ${contentsDisclosure}
      <div class="article-prose">${post.html}</div>
      ${renderArticleTags(post.tags)}
      <footer class="article-footer-bar">
        <a class="blog-back-link" href="/blog/">← All articles</a>
        <a class="btn-link" href="https://wa.me/?text=${whatsAppText}" target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
        <a class="blog-back-link" href="${escapeHtml(questionUrl)}" target="_blank" rel="noopener noreferrer">Have a question? Ask on WhatsApp</a>
      </footer>
    </article>
  </div>
</main>`;
}

export function renderArticlePage(post: BlogPost): string {
  const canonicalUrl = `${SITE_ORIGIN}/blog/${post.slug}/`;
  const ogImage = post.heroImage ? `${SITE_ORIGIN}${post.heroImage}` : `${SITE_ORIGIN}/og-image.png`;
  return `<!DOCTYPE html>
<html lang="en">
${renderArticleHead(post, canonicalUrl, ogImage)}
<body>
<a class="skip-link" href="#main">Skip to content</a>
${SHARED_SHELL_MARKUP}
${renderArticleMain(post, canonicalUrl)}
${LIGHTBOX_DIALOG_MARKUP}
${SHARED_SHELL_SCRIPT}
</body>
</html>`;
}

function renderIndexItemThumb(post: BlogPost): string {
  if (!post.heroImage) return '';
  const alt = escapeHtml(post.heroAlt ?? post.title);
  return `<div class="blog-index-thumb">
      <img src="${escapeHtml(post.heroImage)}" alt="${alt}" width="312" height="176" decoding="async">
    </div>`;
}

function renderBlogIndexItem(post: BlogPost): string {
  const linkClass = post.heroImage ? 'blog-index-link has-thumb' : 'blog-index-link';
  return `<li class="blog-index-item">
    <a class="${linkClass}" href="/blog/${escapeHtml(post.slug)}/">
      <div>
        <div class="blog-index-meta">
          <time datetime="${escapeHtml(post.date)}">${escapeHtml(formatHumanDate(post.date))}</time>
          <span aria-hidden="true">·</span>
          <span class="blog-index-cat">${escapeHtml(post.category)}</span>
          <span aria-hidden="true">·</span>
          <span>${escapeHtml(post.readingTime)}</span>
        </div>
        <h2 class="blog-index-title">${escapeHtml(post.title)}</h2>
        <p class="blog-index-summary">${escapeHtml(post.summary)}</p>
        <span class="blog-index-read">Read article →</span>
      </div>
      ${renderIndexItemThumb(post)}
    </a>
  </li>`;
}

function renderBlogIndexList(posts: readonly BlogPost[]): string {
  if (posts.length === 0) {
    return '<p style="color:var(--ux-muted);">No articles published yet.</p>';
  }
  return `<ul class="blog-index-list">${posts.map(renderBlogIndexItem).join('')}</ul>`;
}

export function renderBlogIndex(posts: readonly BlogPost[]): string {
  const canonicalUrl = `${SITE_ORIGIN}/blog/`;
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: 'Astro Chaganti Panchangam Blog',
    description:
      'Festivals, Purana stories, temple traditions, and engine-verified Panchangam notes.',
    url: canonicalUrl,
    publisher: { '@type': 'Organization', name: 'Astro Chaganti', url: SITE_ORIGIN },
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Blog | Astro Chaganti Panchangam</title>
  <meta name="description" content="Devotional articles on Telugu and Vedic festivals, Purana stories, temple traditions, rituals, and verified Panchangam timings.">
  <link rel="icon" href="${FAVICON_DATA_URI}">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
  <link rel="alternate" type="application/rss+xml" title="Astro Chaganti Panchangam Blog" href="${SITE_ORIGIN}/blog/feed.xml">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Astro Chaganti Panchangam">
  <meta property="og:title" content="Blog | Astro Chaganti Panchangam">
  <meta property="og:description" content="Festivals, Purana legends, temple history, rituals, and verified Panchangam timings.">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta property="og:image" content="${SITE_ORIGIN}/og-image.png">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">${jsonLd}</script>
  <style>${BLOG_STYLES}</style>
</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
${SHARED_SHELL_MARKUP}
<main class="page" id="main">
  <div class="blog-surface">
    <div class="blog-head-row">
      <h1 class="m-page-title">
        <span class="m-page-title-main">Blog</span>
        <span class="m-page-title-sub">Festivals, traditions, and Panchangam notes</span>
      </h1>
      <a class="rss-link" href="/blog/feed.xml">RSS feed</a>
    </div>
    ${renderBlogIndexList(posts)}
  </div>
</main>
${SHARED_SHELL_SCRIPT}
</body>
</html>`;
}

export function renderRssFeed(posts: readonly BlogPost[]): string {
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
    <title>Astro Chaganti Panchangam Blog</title>
    <link>${SITE_ORIGIN}/blog/</link>
    <atom:link href="${SITE_ORIGIN}/blog/feed.xml" rel="self" type="application/rss+xml"/>
    <description>Devotional essays, Purana stories, temple traditions, and engine-verified Telugu Panchangam observance guides.</description>
    <language>en-IN</language>
${itemsXml}
  </channel>
</rss>
`;
}
