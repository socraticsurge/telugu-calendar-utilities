// @vitest-environment jsdom

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { trackLinkClick } from '../lib/analytics';
import { consultationLink } from '../lib/consultation';

const count = vi.fn();

beforeEach(() => {
  vi.stubGlobal('goatcounter', { count });
  document.addEventListener('click', trackLinkClick);
});

afterEach(() => {
  document.removeEventListener('click', trackLinkClick);
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  count.mockClear();
});

function click(element: Element): string[] {
  document.body.append(element);
  // jsdom cannot follow links, so stop the navigation and keep the click.
  element.addEventListener('click', (event) => event.preventDefault());
  element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  return count.mock.calls.map(([event]) => event.path);
}

function anchor(href: string): HTMLAnchorElement {
  const link = document.createElement('a');
  link.href = href;
  return link;
}

test('counts a consultation link', () => {
  expect(click(consultationLink('Ask', 'Hello', 'Muhurtam'))).toEqual(['consult-click']);
});

test('counts the Python package link', () => {
  expect(click(anchor('https://pypi.org/project/mcp-server-panchangam/'))).toEqual(['pypi-click']);
});

test('ignores links within the site and clicks outside links', () => {
  expect(click(anchor('https://astrochaganti.com/docs/'))).toEqual([]);
  expect(click(document.createElement('button'))).toEqual([]);
});
