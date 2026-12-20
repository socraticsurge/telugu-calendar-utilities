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

export interface RenderedMarkdown {
  readonly html: string;
  readonly toc: TocItem[];
}

interface InlineFragment {
  readonly raw: string;
}

interface MarkdownTable {
  readonly lines: readonly string[];
}

interface CustomBlock {
  readonly kind: string;
  readonly lines: readonly string[];
}

interface BlockCursor {
  readonly lines: readonly string[];
  readonly index: number;
  readonly toc: TocItem[];
  readonly slugCounts: Map<string, number>;
}

interface BlockResult {
  readonly html: string;
  readonly nextIndex: number;
}

const SINGLE_ITALIC_RE = /(?<!\*)\*(?!\*|\s)([^*]+)(?<!\s)\*(?!\*)/g;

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

function emphasizeEscaped(fragment: InlineFragment): string {
  return fragment.raw
    .replaceAll(/\*\*\*(?!\s)([^*]+)(?<!\s)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replaceAll(/\*\*\*(?!\s)([^*]+)(?<!\s)\*(?!\*)/g, '**<em>$1</em>')
    .replaceAll(/(?<!\*)\*(?!\*|\s)([^*]+)(?<!\s)\*\*\*/g, '<em>$1</em>**')
    .replaceAll(SINGLE_ITALIC_RE, '<em>$1</em>')
    .replaceAll(/\*\*(?!\s)([^*]+)(?<!\s)\*\*/g, '<strong>$1</strong>')
    .replaceAll(SINGLE_ITALIC_RE, '<em>$1</em>');
}

function renderInline(fragment: InlineFragment): string {
  const codeTokens: string[] = [];
  const withCodePlaceholders = fragment.raw.replaceAll(/`([^`]+)`/g, (_match, code: string) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return `\uE000CODE${idx}\uE001`;
  });

  const linkTokens: string[] = [];
  const withLinkPlaceholders = withCodePlaceholders.replaceAll(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (_match, label: string, href: string) => {
      const idx = linkTokens.length;
      const attrs = /^https?:\/\//i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : '';
      const formattedLabel = emphasizeEscaped({ raw: escapeHtml(label) });
      linkTokens.push(`<a href="${escapeHtml(href)}"${attrs}>${formattedLabel}</a>`);
      return `\uE000LINK${idx}\uE001`;
    },
  );

  return emphasizeEscaped({ raw: escapeHtml(withLinkPlaceholders) })
    .replaceAll(/\uE000LINK(\d+)\uE001/g, (_m, i: string) => linkTokens[Number(i)])
    .replaceAll(/\uE000CODE(\d+)\uE001/g, (_m, i: string) => codeTokens[Number(i)]);
}

function renderTable(table: MarkdownTable): string {
  const splitRow = (rowLine: string): string[] =>
    rowLine
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map(cell => cell.trim());

  const headers = splitRow(table.lines[0]);
  const bodyRows = table.lines.slice(2).map(splitRow);
  const headHtml = headers.map(cell => `<th>${renderInline({ raw: cell })}</th>`).join('');
  const rowsHtml = bodyRows
    .map(
      row =>
        `<tr>${row.map(cell => `<td>${renderInline({ raw: cell })}</td>`).join('')}</tr>`,
    )
    .join('');
  return `<div class="blog-table-wrap"><table><thead><tr>${headHtml}</tr></thead><tbody>${rowsHtml}</tbody></table></div>`;
}

function renderShlokaBlock(block: CustomBlock): string {
  const linesHtml = block.lines
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      if (/^[—~]/.test(line)) {
        return `<span class="blog-shloka-cite">${renderInline({ raw: line.replace(/^~\s*/, '') })}</span>`;
      }
      return `<span class="blog-shloka-line">${renderInline({ raw: line })}</span>`;
    })
    .join('');
  return `<aside class="blog-shloka" aria-label="Sanskrit verse">${linesHtml}</aside>`;
}

function renderCustomBlock(block: CustomBlock): string {
  if (block.kind === 'shloka') {
    return renderShlokaBlock(block);
  }
  const isObservance = block.kind === 'observance';
  const label = isObservance ? 'Observance rule' : 'Panchangam note';
  const variant = isObservance ? 'observance' : 'note';
  const paragraphs = block.lines
    .join('\n')
    .split(/\n{2,}/)
    .map(chunk => chunk.trim())
    .filter(Boolean)
    .map(chunk => `<p>${renderInline({ raw: chunk.replaceAll('\n', ' ') })}</p>`)
    .join('');
  return `<aside class="blog-callout blog-callout-${variant}"><div class="blog-callout-title">${label}</div>${paragraphs}</aside>`;
}

function collectWhile(
  cursor: BlockCursor,
  predicate: (line: string) => boolean,
): { collected: string[]; nextIndex: number } {
  const collected: string[] = [];
  let idx = cursor.index;
  while (idx < cursor.lines.length && predicate(cursor.lines[idx])) {
    collected.push(cursor.lines[idx]);
    idx += 1;
  }
  return { collected, nextIndex: idx };
}

function renderHeadingMatch(headingMatch: RegExpExecArray, cursor: BlockCursor): string {
  const level = headingMatch[1].length;
  const rawHeading = headingMatch[2].trim();
  const base = slugifyHeading(rawHeading);
  const seen = cursor.slugCounts.get(base) ?? 0;
  cursor.slugCounts.set(base, seen + 1);
  const id = seen === 0 ? base : `${base}-${seen + 1}`;
  if (level === 2 || level === 3) {
    cursor.toc.push({ id, text: rawHeading.replaceAll(/[`*_~]/g, ''), level });
  }
  return `<h${level} id="${id}">${renderInline({ raw: rawHeading })}</h${level}>`;
}

function renderImageMatch(imageMatch: RegExpExecArray): string {
  const [, alt, src, caption] = imageMatch;
  const captionHtml = caption ? `<figcaption>${renderInline({ raw: caption })}</figcaption>` : '';
  return `<figure class="blog-figure"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" width="1408" height="792" decoding="async">${captionHtml}</figure>`;
}

function tryConsumeSingleBlock(cursor: BlockCursor): BlockResult | null {
  const trimmed = cursor.lines[cursor.index].trim();
  if (/^---+$/.test(trimmed)) {
    return { html: '<hr>', nextIndex: cursor.index + 1 };
  }
  const headingMatch = /^(#{2,4})\s+(.+)$/.exec(trimmed);
  if (headingMatch) {
    return { html: renderHeadingMatch(headingMatch, cursor), nextIndex: cursor.index + 1 };
  }
  const imageMatch = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]+)")?\)$/.exec(trimmed);
  if (imageMatch) {
    return { html: renderImageMatch(imageMatch), nextIndex: cursor.index + 1 };
  }
  return null;
}

function consumeFenceBlock(cursor: BlockCursor, fenceMatch: RegExpExecArray): BlockResult {
  const innerCursor: BlockCursor = { ...cursor, index: cursor.index + 1 };
  const { collected, nextIndex } = collectWhile(innerCursor, line => line.trim() !== ':::');
  const afterClose = nextIndex < cursor.lines.length ? nextIndex + 1 : nextIndex;
  const html = renderCustomBlock({ kind: fenceMatch[1].toLowerCase(), lines: collected });
  return { html, nextIndex: afterClose };
}

function hasTableHeaderAt(cursor: BlockCursor): boolean {
  if (!cursor.lines[cursor.index].trim().startsWith('|')) return false;
  const nextLine = cursor.lines[cursor.index + 1]?.trim() ?? '';
  return /^\|\s*:?-{2,}/.test(nextLine);
}

function tryConsumeStructuredBlock(cursor: BlockCursor): BlockResult | null {
  const trimmed = cursor.lines[cursor.index].trim();
  const fenceMatch = /^:::\s*([a-zA-Z0-9_-]+)\s*$/.exec(trimmed);
  if (fenceMatch) {
    return consumeFenceBlock(cursor, fenceMatch);
  }
  if (hasTableHeaderAt(cursor)) {
    const { collected, nextIndex } = collectWhile(cursor, line => line.trim().startsWith('|'));
    return { html: renderTable({ lines: collected }), nextIndex };
  }
  if (trimmed.startsWith('>')) {
    const { collected, nextIndex } = collectWhile(cursor, line => line.trim().startsWith('>'));
    const raw = collected.map(line => line.trim().replace(/^>\s?/, '')).join(' ');
    return { html: `<blockquote><p>${renderInline({ raw })}</p></blockquote>`, nextIndex };
  }
  return null;
}

function consumeListOrParagraph(cursor: BlockCursor): BlockResult {
  const trimmed = cursor.lines[cursor.index].trim();
  const isBullet = /^[-*]\s+/.test(trimmed);
  const isOrdered = /^\d+\.\s+/.test(trimmed);
  if (isBullet || isOrdered) {
    const tag = isBullet ? 'ul' : 'ol';
    const pattern = isBullet ? /^[-*]\s+/ : /^\d+\.\s+/;
    const { collected, nextIndex } = collectWhile(cursor, line => pattern.test(line.trim()));
    const items = collected
      .map(line => `<li>${renderInline({ raw: line.trim().replace(pattern, '') })}</li>`)
      .join('');
    return { html: `<${tag}>${items}</${tag}>`, nextIndex };
  }

  const { collected, nextIndex } = collectWhile(cursor, line => {
    const candidate = line.trim();
    if (!candidate) return false;
    return !/^(#{2,4}\s|:::\s*|---+$|!\[|\||>\s?|[-*]\s+|\d+\.\s+)/.test(candidate);
  });
  const raw = collected.map(line => line.trim()).join(' ');
  return { html: `<p>${renderInline({ raw })}</p>`, nextIndex };
}

export function renderMarkdown(markdown: string): RenderedMarkdown {
  const lines = String(markdown).replaceAll('\r\n', '\n').split('\n');
  const blocks: string[] = [];
  const toc: TocItem[] = [];
  const slugCounts = new Map<string, number>();

  let index = 0;
  while (index < lines.length) {
    if (!lines[index].trim()) {
      index += 1;
      continue;
    }
    const cursor: BlockCursor = { lines, index, toc, slugCounts };
    const result =
      tryConsumeSingleBlock(cursor) ??
      tryConsumeStructuredBlock(cursor) ??
      consumeListOrParagraph(cursor);
    blocks.push(result.html);
    index = result.nextIndex;
  }

  return { html: blocks.join('\n'), toc };
}
