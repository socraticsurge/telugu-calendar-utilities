export interface TocItem {
  readonly id: string;
  readonly text: string;
  readonly level: 2 | 3;
}

export interface BlogPost {
  readonly slug: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly date: string;
  readonly updated?: string;
  readonly author: string;
  readonly readingTime: string;
  readonly category: string;
  readonly tags: readonly string[];
  readonly summary: string;
  readonly heroImage?: string;
  readonly heroAlt?: string;
  readonly heroCaption?: string;
  readonly html: string;
  readonly toc: readonly TocItem[];
}

export function escapeHtml(text: string): string {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function slugifyHeading(text: string): string {
  const cleaned = String(text)
    .toLowerCase()
    .replaceAll(/[`*_~]/g, '')
    .replaceAll(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .replaceAll(/[\s-]+/g, '-');
  return cleaned || 'section';
}

function stripQuotes(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function applyFrontmatterLine(line: string, attributes: Record<string, string>): void {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return;
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx === -1) return;
  const key = trimmed.slice(0, colonIdx).trim();
  const value = stripQuotes(trimmed.slice(colonIdx + 1).trim());
  attributes[key] = value;
}

export function parseFrontmatter(raw: string): {
  attributes: Record<string, string>;
  body: string;
} {
  const normalized = String(raw).replaceAll('\r\n', '\n');
  if (!normalized.startsWith('---\n')) {
    throw new Error('Blog post is missing opening --- frontmatter fence.');
  }
  const closingIdx = normalized.indexOf('\n---\n', 4);
  if (closingIdx === -1) {
    throw new Error('Blog post has unclosed --- frontmatter fence.');
  }
  const headerBlock = normalized.slice(4, closingIdx);
  const body = normalized.slice(closingIdx + 5).trim();
  const attributes: Record<string, string> = {};
  for (const line of headerBlock.split('\n')) {
    applyFrontmatterLine(line, attributes);
  }
  return { attributes, body };
}

const SINGLE_ITALIC_RE = /(?<!\*)\*(?!\*|\s)([^*]+)(?<!\s)\*(?!\*)/g;

function formatEmphasis(escapedText: string): string {
  return escapedText
    .replaceAll(/\*\*\*(?!\s)([^*]+)(?<!\s)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replaceAll(/\*\*\*(?!\s)([^*]+)(?<!\s)\*(?!\*)/g, '**<em>$1</em>')
    .replaceAll(/(?<!\*)\*(?!\*|\s)([^*]+)(?<!\s)\*\*\*/g, '<em>$1</em>**')
    .replaceAll(SINGLE_ITALIC_RE, '<em>$1</em>')
    .replaceAll(/\*\*(?!\s)([^*]+)(?<!\s)\*\*/g, '<strong>$1</strong>')
    .replaceAll(SINGLE_ITALIC_RE, '<em>$1</em>');
}

function formatInline(raw: string): string {
  const codeTokens: string[] = [];
  const withCodePlaceholders = raw.replaceAll(/`([^`]+)`/g, (_match, code: string) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return `\uE000CODE${idx}\uE001`;
  });

  const linkTokens: string[] = [];
  const withLinkPlaceholders = withCodePlaceholders.replaceAll(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (_match, label: string, href: string) => {
      const idx = linkTokens.length;
      const external = /^https?:\/\//i.test(href);
      const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
      linkTokens.push(
        `<a href="${escapeHtml(href)}"${attrs}>${formatEmphasis(escapeHtml(label))}</a>`,
      );
      return `\uE000LINK${idx}\uE001`;
    },
  );

  return formatEmphasis(escapeHtml(withLinkPlaceholders))
    .replaceAll(/\uE000LINK(\d+)\uE001/g, (_m, i: string) => linkTokens[Number(i)])
    .replaceAll(/\uE000CODE(\d+)\uE001/g, (_m, i: string) => codeTokens[Number(i)]);
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map(cell => cell.trim());
}

function renderTable(lines: string[]): string {
  const headers = parseTableRow(lines[0]);
  const bodyRows = lines.slice(2).map(parseTableRow);
  const headHtml = headers.map(cell => `<th>${formatInline(cell)}</th>`).join('');
  const rowsHtml = bodyRows
    .map(row => `<tr>${row.map(cell => `<td>${formatInline(cell)}</td>`).join('')}</tr>`)
    .join('');
  return `<div class="blog-table-wrap"><table><thead><tr>${headHtml}</tr></thead><tbody>${rowsHtml}</tbody></table></div>`;
}

function renderShlokaLine(line: string): string {
  if (line.startsWith('—') || line.startsWith('~')) {
    return `<span class="blog-shloka-cite">${formatInline(line.replace(/^~\s*/, ''))}</span>`;
  }
  return `<span class="blog-shloka-line">${formatInline(line)}</span>`;
}

function renderCustomBlock(kind: string, contentLines: string[]): string {
  if (kind === 'shloka') {
    const linesHtml = contentLines
      .map(line => line.trim())
      .filter(Boolean)
      .map(renderShlokaLine)
      .join('');
    return `<aside class="blog-shloka" aria-label="Sanskrit verse">${linesHtml}</aside>`;
  }

  const isObservance = kind === 'observance';
  const label = isObservance ? 'Observance rule' : 'Panchangam note';
  const variant = isObservance ? 'observance' : 'note';
  const paragraphs = contentLines
    .join('\n')
    .split(/\n{2,}/)
    .map(chunk => chunk.trim())
    .filter(Boolean)
    .map(chunk => `<p>${formatInline(chunk.replaceAll('\n', ' '))}</p>`)
    .join('');

  return `<aside class="blog-callout blog-callout-${variant}"><div class="blog-callout-title">${label}</div>${paragraphs}</aside>`;
}

function collectMatchingLines(
  lines: string[],
  startIndex: number,
  predicate: (line: string) => boolean,
): { collected: string[]; nextIndex: number } {
  const collected: string[] = [];
  let idx = startIndex;
  while (idx < lines.length && predicate(lines[idx])) {
    collected.push(lines[idx]);
    idx += 1;
  }
  return { collected, nextIndex: idx };
}

function consumeFenceBlock(
  lines: string[],
  startIndex: number,
  kind: string,
): { html: string; nextIndex: number } {
  const { collected, nextIndex } = collectMatchingLines(
    lines,
    startIndex + 1,
    line => line.trim() !== ':::',
  );
  const afterClose = nextIndex < lines.length ? nextIndex + 1 : nextIndex;
  return { html: renderCustomBlock(kind, collected), nextIndex: afterClose };
}

function renderHeadingBlock(
  headingMatch: RegExpExecArray,
  uniqueSlug: (headingText: string) => string,
  toc: TocItem[],
): string {
  const level = headingMatch[1].length;
  const rawHeading = headingMatch[2].trim();
  const id = uniqueSlug(rawHeading);
  if (level === 2 || level === 3) {
    toc.push({ id, text: rawHeading.replaceAll(/[`*_~]/g, ''), level });
  }
  return `<h${level} id="${id}">${formatInline(rawHeading)}</h${level}>`;
}

function renderImageBlock(imageMatch: RegExpExecArray): string {
  const [, alt, src, caption] = imageMatch;
  const captionHtml = caption ? `<figcaption>${formatInline(caption)}</figcaption>` : '';
  return `<figure class="blog-figure"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" width="1408" height="792" decoding="async">${captionHtml}</figure>`;
}

function isTableStart(lines: string[], index: number): boolean {
  return (
    lines[index].trim().startsWith('|') &&
    index + 1 < lines.length &&
    /^\|\s*:?-{2,}/.test(lines[index + 1].trim())
  );
}

function isParagraphLine(line: string): boolean {
  const trimmed = line.trim();
  return (
    trimmed !== '' &&
    !/^(#{2,4}\s|:::\s*|---+$|!\[|\||>\s?|[-*]\s+|\d+\.\s+)/.test(trimmed)
  );
}

function consumeListBlock(
  lines: string[],
  startIndex: number,
  pattern: RegExp,
  tag: 'ul' | 'ol',
): { html: string; nextIndex: number } {
  const { collected, nextIndex } = collectMatchingLines(lines, startIndex, line =>
    pattern.test(line.trim()),
  );
  const itemsHtml = collected
    .map(line => `<li>${formatInline(line.trim().replace(pattern, ''))}</li>`)
    .join('');
  return { html: `<${tag}>${itemsHtml}</${tag}>`, nextIndex };
}

function consumeMarkdownBlock(
  lines: string[],
  index: number,
  uniqueSlug: (headingText: string) => string,
  toc: TocItem[],
): { html: string; nextIndex: number } {
  const trimmed = lines[index].trim();

  if (/^---+$/.test(trimmed)) {
    return { html: '<hr>', nextIndex: index + 1 };
  }

  const fenceMatch = /^:::\s*([a-zA-Z0-9_-]+)\s*$/.exec(trimmed);
  if (fenceMatch) {
    return consumeFenceBlock(lines, index, fenceMatch[1].toLowerCase());
  }

  const headingMatch = /^(#{2,4})\s+(.+)$/.exec(trimmed);
  if (headingMatch) {
    return { html: renderHeadingBlock(headingMatch, uniqueSlug, toc), nextIndex: index + 1 };
  }

  const imageMatch = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]+)")?\)$/.exec(trimmed);
  if (imageMatch) {
    return { html: renderImageBlock(imageMatch), nextIndex: index + 1 };
  }

  if (isTableStart(lines, index)) {
    const { collected, nextIndex } = collectMatchingLines(lines, index, line =>
      line.trim().startsWith('|'),
    );
    return { html: renderTable(collected), nextIndex };
  }

  if (trimmed.startsWith('>')) {
    const { collected, nextIndex } = collectMatchingLines(lines, index, line =>
      line.trim().startsWith('>'),
    );
    const text = collected.map(line => line.trim().replace(/^>\s?/, '')).join(' ');
    return { html: `<blockquote><p>${formatInline(text)}</p></blockquote>`, nextIndex };
  }

  if (/^[-*]\s+/.test(trimmed)) {
    return consumeListBlock(lines, index, /^[-*]\s+/, 'ul');
  }

  if (/^\d+\.\s+/.test(trimmed)) {
    return consumeListBlock(lines, index, /^\d+\.\s+/, 'ol');
  }

  const { collected, nextIndex } = collectMatchingLines(lines, index, isParagraphLine);
  const text = collected.map(line => line.trim()).join(' ');
  return { html: `<p>${formatInline(text)}</p>`, nextIndex };
}

export function renderMarkdown(markdown: string): { html: string; toc: TocItem[] } {
  const lines = String(markdown).replaceAll('\r\n', '\n').split('\n');
  const blocks: string[] = [];
  const toc: TocItem[] = [];
  const slugCounts = new Map<string, number>();

  const uniqueSlug = (headingText: string): string => {
    const base = slugifyHeading(headingText);
    const seen = slugCounts.get(base) ?? 0;
    slugCounts.set(base, seen + 1);
    return seen === 0 ? base : `${base}-${seen + 1}`;
  };

  let idx = 0;
  while (idx < lines.length) {
    if (!lines[idx].trim()) {
      idx += 1;
      continue;
    }
    const { html, nextIndex } = consumeMarkdownBlock(lines, idx, uniqueSlug, toc);
    blocks.push(html);
    idx = nextIndex;
  }

  return { html: blocks.join('\n'), toc };
}

export function parseBlogPost(raw: string, sourceFile = 'post.md'): BlogPost {
  const { attributes, body } = parseFrontmatter(raw);
  for (const requiredKey of ['title', 'slug', 'date', 'summary']) {
    if (!attributes[requiredKey]) {
      throw new Error(`Blog post ${sourceFile} is missing required "${requiredKey}" field.`);
    }
  }

  const { html, toc } = renderMarkdown(body);
  const tags = (attributes.tags ?? '')
    .split(',')
    .map(tag => tag.trim())
    .filter(Boolean);

  return {
    slug: attributes.slug,
    title: attributes.title,
    subtitle: attributes.subtitle || undefined,
    date: attributes.date,
    updated: attributes.updated || undefined,
    author: attributes.author || 'Astro Chaganti',
    readingTime: attributes.readingTime || '8 min read',
    category: attributes.category || 'Sacred Almanac',
    tags,
    summary: attributes.summary,
    heroImage: attributes.heroImage || undefined,
    heroAlt: attributes.heroAlt || undefined,
    heroCaption: attributes.heroCaption || undefined,
    html,
    toc,
  };
}
