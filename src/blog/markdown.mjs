export function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function slugifyHeading(text) {
  const cleaned = String(text)
    .toLowerCase()
    .replaceAll(/[`*_~]/g, '')
    .replaceAll(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .replaceAll(/[\s-]+/g, '-');
  return cleaned || 'section';
}

export function parseFrontmatter(raw) {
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
  const attributes = {};

  for (const line of headerBlock.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;
    const key = trimmed.slice(0, colonIdx).trim();
    let value = trimmed.slice(colonIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    attributes[key] = value;
  }

  return { attributes, body };
}

function formatEmphasis(escapedText) {
  return escapedText
    .replaceAll(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replaceAll(/\*([^*]+)\*/g, '<em>$1</em>');
}

function formatInline(raw) {
  const codeTokens = [];
  const withCodePlaceholders = raw.replaceAll(/`([^`]+)`/g, (_match, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return `\uE000CODE${idx}\uE001`;
  });

  const linkTokens = [];
  const withLinkPlaceholders = withCodePlaceholders.replaceAll(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (_match, label, href) => {
      const idx = linkTokens.length;
      const external = /^https?:\/\//i.test(href);
      const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
      linkTokens.push(
        `<a href="${escapeHtml(href)}"${attrs}>${formatEmphasis(escapeHtml(label))}</a>`,
      );
      return `\uE000LINK${idx}\uE001`;
    },
  );

  let formatted = formatEmphasis(escapeHtml(withLinkPlaceholders));

  formatted = formatted.replaceAll(/\uE000LINK(\d+)\uE001/g, (_m, i) => {
    return linkTokens[Number(i)];
  });
  formatted = formatted.replaceAll(/\uE000CODE(\d+)\uE001/g, (_m, i) => {
    return codeTokens[Number(i)];
  });
  return formatted;
}

function renderTable(lines) {
  const parseRow = line =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map(cell => cell.trim());

  const headers = parseRow(lines[0]);
  const bodyRows = lines.slice(2).map(parseRow);
  const headHtml = headers.map(cell => `<th>${formatInline(cell)}</th>`).join('');
  const rowsHtml = bodyRows
    .map(row => `<tr>${row.map(cell => `<td>${formatInline(cell)}</td>`).join('')}</tr>`)
    .join('');

  return `<div class="blog-table-wrap"><table><thead><tr>${headHtml}</tr></thead><tbody>${rowsHtml}</tbody></table></div>`;
}

function renderCustomBlock(kind, contentLines) {
  if (kind === 'shloka') {
    const linesHtml = contentLines
      .map(line => line.trim())
      .filter(Boolean)
      .map(line =>
        line.startsWith('—') || line.startsWith('~')
          ? `<span class="blog-shloka-cite">${formatInline(line.replace(/^~\s*/, ''))}</span>`
          : `<span class="blog-shloka-line">${formatInline(line)}</span>`,
      )
      .join('');
    return `<aside class="blog-shloka" aria-label="Sanskrit verse">${linesHtml}</aside>`;
  }

  const label = kind === 'observance' ? 'Observance rule' : 'Panchangam note';
  const variant = kind === 'observance' ? 'observance' : 'note';
  const paragraphs = contentLines
    .join('\n')
    .split(/\n{2,}/)
    .map(chunk => chunk.trim())
    .filter(Boolean)
    .map(chunk => `<p>${formatInline(chunk.replaceAll('\n', ' '))}</p>`)
    .join('');

  return `<aside class="blog-callout blog-callout-${variant}"><div class="blog-callout-title">${label}</div>${paragraphs}</aside>`;
}

export function renderMarkdown(markdown) {
  const lines = String(markdown).replaceAll('\r\n', '\n').split('\n');
  const blocks = [];
  const toc = [];
  const slugCounts = new Map();

  const uniqueSlug = headingText => {
    const base = slugifyHeading(headingText);
    const seen = slugCounts.get(base) ?? 0;
    slugCounts.set(base, seen + 1);
    return seen === 0 ? base : `${base}-${seen + 1}`;
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      blocks.push('<hr>');
      i += 1;
      continue;
    }

    const fenceMatch = /^:::\s*([a-zA-Z0-9_-]+)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const kind = fenceMatch[1].toLowerCase();
      const inner = [];
      i += 1;
      while (i < lines.length && lines[i].trim() !== ':::') {
        inner.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(renderCustomBlock(kind, inner));
      continue;
    }

    const headingMatch = /^(#{2,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const rawHeading = headingMatch[2].trim();
      const id = uniqueSlug(rawHeading);
      if (level === 2 || level === 3) {
        toc.push({
          id,
          text: rawHeading.replaceAll(/[`*_~]/g, ''),
          level,
        });
      }
      blocks.push(`<h${level} id="${id}">${formatInline(rawHeading)}</h${level}>`);
      i += 1;
      continue;
    }

    const imageMatch = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]+)")?\)$/.exec(trimmed);
    if (imageMatch) {
      const [, alt, src, caption] = imageMatch;
      const captionHtml = caption ? `<figcaption>${formatInline(caption)}</figcaption>` : '';
      blocks.push(
        `<figure class="blog-figure"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" width="1408" height="792" decoding="async">${captionHtml}</figure>`,
      );
      i += 1;
      continue;
    }

    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|\s*:?-{2,}/.test(lines[i + 1].trim())
    ) {
      const tableLines = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i]);
        i += 1;
      }
      blocks.push(renderTable(tableLines));
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(`<blockquote><p>${formatInline(quoteLines.join(' '))}</p></blockquote>`);
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(`<ul>${items.map(item => `<li>${formatInline(item)}</li>`).join('')}</ul>`);
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(`<ol>${items.map(item => `<li>${formatInline(item)}</li>`).join('')}</ol>`);
      continue;
    }

    const paragraphLines = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{2,4}\s|:::\s*|---+$|!\[|\||>\s?|[-*]\s+|\d+\.\s+)/.test(lines[i].trim())
    ) {
      paragraphLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(`<p>${formatInline(paragraphLines.join(' '))}</p>`);
  }

  return { html: blocks.join('\n'), toc };
}

export function parseBlogPost(raw, sourceFile = 'post.md') {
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
