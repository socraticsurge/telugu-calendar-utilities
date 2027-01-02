const WHATSAPP_NUMBER = '919052415913';

/** Where a message started, shown to both people as its last line. */
export type ConsultationSource = 'Muhurtam' | 'Daily Horoscope' | 'Birth chart' | 'Blog';

/** A WhatsApp chat with the astrologer. The visitor can edit the text before sending it. */
export function consultationUrl(message: string, source: ConsultationSource): string {
  const text = `Namaste. ${message}\n\nRef: ${source}`;
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}

export function consultationLink(
  label: string, message: string, source: ConsultationSource,
): HTMLAnchorElement {
  const link = document.createElement('a');
  link.className = 'consult-link';
  link.href = consultationUrl(message, source);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = label;
  return link;
}
