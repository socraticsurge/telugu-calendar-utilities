// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  renderDailyBlogCardHtml,
  resetTodayBlogCacheForTests,
  syncTodayBlogCard,
} from '../panels/today-daily-blog';

describe('today-daily-blog', () => {
  beforeEach(() => {
    resetTodayBlogCacheForTests();
    document.body.innerHTML = '<div id="tp-daily-blog" class="tp-daily-blog-slot" hidden></div>';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders today and non-today Sacred Almanac cards and hides when no post matches the date', async () => {
    const sampleCatalog = [
      {
        slug: 'swati-dashami-kulasekhara-padi-shanivaram-2027',
        date: '2027-01-02',
        title: 'Swati Wind, Dashami Eve, and Kulasekhara Padi at Tirumala',
        category: 'Sacred Observances',
        readingTime: '9 min read',
        summary: 'Why Saturday dawns in Swati Nakshatra and prepares the threshold before Ekadashi.',
        heroImage: '/blog/images/kulasekhara-padi-hero.jpg',
        heroAlt: 'Kulasekhara Padi golden threshold inside Tirumala sanctum',
      },
      {
        slug: 'text-only-story-2027',
        date: '2027-01-01',
        title: 'Chitra to Swati New Year Dawn',
        category: '',
        readingTime: '',
        summary: 'A quiet reflection on Friday Nijapada Darshanam.',
        heroImage: 'https://evil.example/track.png',
        heroAlt: '',
      },
      null,
      { slug: '../bad', date: '2027-01-03', title: 'Bad', summary: 'Ignored' },
      { slug: 'duplicate-date', date: '2027-01-02', title: 'Duplicate', summary: 'Ignored' },
    ];

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => sampleCatalog,
    });
    vi.stubGlobal('fetch', fetchMock);

    await syncTodayBlogCard('2027-01-02', '2027-01-02');
    const slot = document.getElementById('tp-daily-blog')!;
    expect(slot.hidden).toBe(false);
    expect(slot.querySelector('.daily-blog-card.has-image')).not.toBeNull();
    expect(slot.querySelector('.daily-blog-thumb')?.getAttribute('src')).toBe(
      '/blog/images/kulasekhara-padi-hero.jpg',
    );
    expect(slot.querySelector('.daily-blog-link')?.getAttribute('href')).toBe(
      '/blog/swati-dashami-kulasekhara-padi-shanivaram-2027/',
    );
    expect(slot.textContent).toContain('January 2, 2027');
    expect(slot.textContent).toContain('Read today’s story →');
    expect(slot.querySelector('.daily-blog-all')?.getAttribute('href')).toBe('/blog/');

    await syncTodayBlogCard('2027-01-01', '2027-01-02');
    expect(slot.hidden).toBe(false);
    expect(slot.querySelector('.daily-blog-thumb')).toBeNull();
    expect(slot.textContent).toContain('Read this day’s story →');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await syncTodayBlogCard('2027-04-15', '2027-01-02');
    expect(slot.hidden).toBe(true);
    expect(slot.innerHTML).toBe('');
  });

  it('handles missing slot, non-OK or non-array responses, network errors, and stale sequence tokens', async () => {
    document.body.innerHTML = '';
    await syncTodayBlogCard('2027-01-02', '2027-01-02');

    document.body.innerHTML = '<div id="tp-daily-blog" hidden></div>';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    await syncTodayBlogCard('2027-01-02', '2027-01-02');
    expect(document.getElementById('tp-daily-blog')!.hidden).toBe(true);

    resetTodayBlogCacheForTests();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ bad: true }) }));
    await syncTodayBlogCard('2027-01-02', '2027-01-02');
    expect(document.getElementById('tp-daily-blog')!.hidden).toBe(true);

    resetTodayBlogCacheForTests();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await syncTodayBlogCard('2027-01-02', '2027-01-02');
    expect(document.getElementById('tp-daily-blog')!.hidden).toBe(true);

    resetTodayBlogCacheForTests();
    let resolveCatalog!: (value: unknown) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockReturnValue(
        new Promise(resolve => {
          resolveCatalog = resolve;
        }),
      ),
    );
    const first = syncTodayBlogCard('2027-01-02', '2027-01-02');
    const second = syncTodayBlogCard('2027-04-10', '2027-01-02');
    resolveCatalog({
      ok: true,
      json: async () => [
        {
          slug: 'swati-2027',
          date: '2027-01-02',
          title: 'Swati',
          category: 'Sacred Almanac',
          readingTime: '8 min read',
          summary: 'Summary',
        },
      ],
    });
    await Promise.all([first, second]);
    expect(document.getElementById('tp-daily-blog')!.hidden).toBe(true);

    const escaped = renderDailyBlogCardHtml(
      {
        slug: 'safe-slug',
        date: '2027-01-02',
        title: 'Title <script>',
        category: 'Sacred Almanac',
        readingTime: '8 min read',
        summary: 'Summary & notes',
      },
      true,
    );
    expect(escaped).toContain('Title &lt;script&gt;');
    expect(escaped).toContain('Summary &amp; notes');
  });
});
