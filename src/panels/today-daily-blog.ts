import { htmlEsc } from '../lib/html';

export interface DailyBlogEntry {
  readonly slug: string;
  readonly date: string;
  readonly title: string;
  readonly category: string;
  readonly readingTime: string;
  readonly summary: string;
  readonly heroImage?: string;
  readonly heroAlt?: string;
}

const BLOG_CATALOG_URL = '/blog/posts.json';
const BLOG_IMAGE_PREFIX = '/blog/images/';
const SAFE_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

let catalogPromise: Promise<Map<string, DailyBlogEntry>> | null = null;
let activeSyncSequence = 0;

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function trimmedOrFallback(value: unknown, fallback = ''): string {
  const text = asString(value).trim();
  return text || fallback;
}

function isSafeImagePath(value: unknown): value is string {
  if (typeof value !== 'string' || !value.startsWith(BLOG_IMAGE_PREFIX)) return false;
  const filename = value.slice(BLOG_IMAGE_PREFIX.length);
  return SAFE_SLUG_RE.test(filename);
}

function toDailyBlogEntry(raw: unknown): DailyBlogEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const slug = asString(record.slug);
  const date = asString(record.date);
  const title = trimmedOrFallback(record.title);
  const summary = trimmedOrFallback(record.summary);
  const isComplete = [SAFE_SLUG_RE.test(slug), ISO_DATE_RE.test(date), Boolean(title), Boolean(summary)].every(Boolean);
  if (!isComplete) return null;
  return {
    slug,
    date,
    title,
    category: trimmedOrFallback(record.category, 'Sacred Almanac'),
    readingTime: trimmedOrFallback(record.readingTime),
    summary,
    heroImage: isSafeImagePath(record.heroImage) ? record.heroImage : undefined,
    heroAlt: trimmedOrFallback(record.heroAlt, title),
  };
}

function indexCatalogItems(items: readonly unknown[]): Map<string, DailyBlogEntry> {
  const byDate = new Map<string, DailyBlogEntry>();
  for (const item of items) {
    const entry = toDailyBlogEntry(item);
    if (entry && !byDate.has(entry.date)) {
      byDate.set(entry.date, entry);
    }
  }
  return byDate;
}

async function fetchBlogCatalog(): Promise<Map<string, DailyBlogEntry>> {
  try {
    const response = await fetch(BLOG_CATALOG_URL);
    if (!response.ok) return new Map();
    const payload: unknown = await response.json();
    return Array.isArray(payload) ? indexCatalogItems(payload) : new Map();
  } catch {
    return new Map();
  }
}

function getBlogCatalog(): Promise<Map<string, DailyBlogEntry>> {
  catalogPromise ??= fetchBlogCatalog();
  return catalogPromise;
}

function formatBlogDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function renderDailyBlogCardHtml(entry: DailyBlogEntry, isToday: boolean): string {
  const heroHtml = entry.heroImage
    ? `<img class="daily-blog-thumb" src="${htmlEsc(entry.heroImage)}" alt="${htmlEsc(entry.heroAlt ?? entry.title)}" width="1408" height="792" loading="lazy" decoding="async">`
    : '';
  const readingBit = entry.readingTime
    ? `<span aria-hidden="true">·</span><span>${htmlEsc(entry.readingTime)}</span>`
    : '';
  const ctaLabel = isToday ? 'Read today’s story →' : 'Read this day’s story →';
  const cardClass = entry.heroImage ? 'daily-blog-card has-image' : 'daily-blog-card';
  return `<article class="${cardClass}" aria-labelledby="daily-blog-heading">`
    + heroHtml
    + '<div class="daily-blog-content">'
    + '<p class="daily-blog-meta">'
    + '<span class="daily-blog-kicker">Sacred Almanac</span>'
    + '<span aria-hidden="true">·</span>'
    + `<span>${htmlEsc(formatBlogDate(entry.date))}</span>`
    + readingBit
    + '</p>'
    + `<h3 class="daily-blog-title" id="daily-blog-heading"><a class="card-link daily-blog-link" href="/blog/${htmlEsc(entry.slug)}/">${htmlEsc(entry.title)}</a></h3>`
    + `<p class="daily-blog-summary">${htmlEsc(entry.summary)}</p>`
    + '<footer class="daily-blog-footer">'
    + `<span class="daily-blog-cta" aria-hidden="true">${ctaLabel}</span>`
    + '<a class="daily-blog-all" href="/blog/">All articles</a>'
    + '</footer>'
    + '</div>'
    + '</article>';
}

export async function syncTodayBlogCard(isoDate: string, todayIso: string): Promise<void> {
  const slot = document.getElementById('tp-daily-blog');
  if (!slot) return;
  const sequence = ++activeSyncSequence;
  const catalog = await getBlogCatalog();
  if (sequence !== activeSyncSequence) return;
  const currentSlot = document.getElementById('tp-daily-blog');
  if (!currentSlot) return;
  const entry = catalog.get(isoDate);
  if (!entry) {
    currentSlot.hidden = true;
    currentSlot.innerHTML = '';
    return;
  }
  currentSlot.innerHTML = renderDailyBlogCardHtml(entry, isoDate === todayIso);
  currentSlot.hidden = false;
}

export function resetTodayBlogCacheForTests(): void {
  catalogPromise = null;
  activeSyncSequence = 0;
}
