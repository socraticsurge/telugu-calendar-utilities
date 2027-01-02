import { consultationLink, consultationUrl } from '../../lib/consultation';
import { element } from './elements';
import type { NatalProfileDetails } from './natal-view';

export interface ReadingBirthDetails { dateOfBirth: string; timeOfBirth: string; placeLabel: string }

const REQUEST = 'I have created my birth chart and would like a reading.';

function requestWithDetails(birth: ReadingBirthDetails, chart: NatalProfileDetails): string {
  return [
    REQUEST,
    '',
    `Date of birth: ${birth.dateOfBirth}`,
    `Time of birth: ${birth.timeOfBirth}`,
    `Place of birth: ${birth.placeLabel}`,
    `Nakshatra: ${chart.nakshatra}, Padam ${chart.pada}`,
    `Janma Rashi: ${chart.janmaRashi}`,
    `Lagna: ${chart.lagna}`,
  ].join('\n');
}

/** A reading request that adds birth details only when the visitor ticks the box. */
export function readingPrompt(birth: ReadingBirthDetails, chart: NatalProfileDetails): HTMLElement {
  const prompt = element('div', 'consult-prompt');
  const link = consultationLink('Ask for a reading on WhatsApp', REQUEST, 'Birth chart');
  const choice = element('label', 'consult-prompt__choice');
  const include = element('input');
  include.type = 'checkbox';
  include.addEventListener('change', () => {
    const message = include.checked ? requestWithDetails(birth, chart) : REQUEST;
    link.href = consultationUrl(message, 'Birth chart');
  });
  choice.append(include, 'Include my birth details and chart in the message');
  prompt.append(link, choice);
  return prompt;
}
