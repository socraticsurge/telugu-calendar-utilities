import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it.each(['index.html', '.vitepress/blog/render.ts'])('links to the app once from the menu in %s', file => {
  const source = readFileSync(file, 'utf8');
  const link = '<a class="sidebar-item sidebar-app" href="https://app.astrochaganti.com/">';
  expect(source.split(link)).toHaveLength(2);
  expect(source).toContain('<span class="sidebar-label">Go to app</span>');
});
