// @vitest-environment jsdom

import { expect, test } from 'vitest';
import { consultationLink, consultationUrl } from '../lib/consultation';
import { readingPrompt } from '../panels/profiles/reading-prompt';

const textOf = (href: string) => new URL(href).searchParams.get('text');

test('opens a chat with the astrologer and names where it started', () => {
  const url = consultationUrl('I read "Tara & Bala" and have a question.', 'Blog');
  expect(url.startsWith('https://wa.me/919052415913?text=')).toBe(true);
  expect(textOf(url)).toBe('Namaste. I read "Tara & Bala" and have a question.\n\nRef: Blog');
});

test('the link opens outside the page without exposing it', () => {
  const link = consultationLink('Ask', 'Hello', 'Muhurtam');
  expect(link.textContent).toBe('Ask');
  expect(link.target).toBe('_blank');
  expect(link.rel).toBe('noopener noreferrer');
});

test('a reading request adds birth details only while the visitor keeps the box ticked', () => {
  const prompt = readingPrompt(
    { dateOfBirth: '1990-04-15', timeOfBirth: '14:30', placeLabel: 'Hyderabad, Telangana, India' },
    {
      contractVersion: '1.0',
      engine: { name: 'DashaFlow', version: 'test', ayanamsha: 'Lahiri', ephemeris: 'moshier' },
      nakshatra: 'Jyeshtha', pada: 4, janmaRashi: 'Vrischika', lagna: 'Simha', lagnaDegree: 4.68,
      planets: [],
    },
  );
  document.body.append(prompt);
  const link = prompt.querySelector('a')!;
  const box = prompt.querySelector('input')!;
  const plain = link.href;
  expect(box.checked).toBe(false);
  expect(textOf(plain)).not.toMatch(/1990|14:30|Hyderabad|Jyeshtha/);

  box.click();
  expect(textOf(link.href)).toContain(
    'Date of birth: 1990-04-15\nTime of birth: 14:30\nPlace of birth: Hyderabad, Telangana, India\n'
    + 'Nakshatra: Jyeshtha, Padam 4\nJanma Rashi: Vrischika\nLagna: Simha\n\nRef: Birth chart',
  );

  box.click();
  expect(link.href).toBe(plain);
});
