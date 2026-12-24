import { type BlogPost, type RenderedMarkdown, renderMarkdown } from './markdown.ts';

export interface ParsedFrontmatter {
  readonly attributes: Record<string, string>;
  readonly body: string;
}

export interface PostParseOptions {
  readonly sourceFile?: string;
}

interface PostSource {
  readonly attributes: Record<string, string>;
  readonly sourceFile: string;
}

const QUOTE_WRAP_RE = /^(['"])(.*)\1$/;
const DEFAULT_META: Readonly<Record<string, string>> = {
  author: 'Astro Chaganti',
  readingTime: '8 min read',
  category: 'Sacred Almanac',
};

function parseHeaderAttributes(headerLines: readonly string[]): Record<string, string> {
  const attributes: Record<string, string> = {};
  for (const line of headerLines) {
    const trimmed = line.trim();
    const colonIdx = trimmed.startsWith('#') ? -1 : trimmed.indexOf(':');
    if (colonIdx > 0) {
      const key = trimmed.slice(0, colonIdx).trim();
      const rawVal = trimmed.slice(colonIdx + 1).trim();
      attributes[key] = rawVal.replace(QUOTE_WRAP_RE, '$2');
    }
  }
  return attributes;
}

export function parseFrontmatter(raw: string): ParsedFrontmatter {
  const normalized = String(raw).replaceAll('\r\n', '\n');
  if (!normalized.startsWith('---\n')) {
    throw new Error('Blog post is missing opening --- frontmatter fence.');
  }
  const closingIdx = normalized.indexOf('\n---\n', 4);
  if (closingIdx === -1) {
    throw new Error('Blog post has unclosed --- frontmatter fence.');
  }
  const headerLines = normalized.slice(4, closingIdx).split('\n');
  const body = normalized.slice(closingIdx + 5).trim();
  return { attributes: parseHeaderAttributes(headerLines), body };
}

function validateRequiredPostFields(source: PostSource): void {
  for (const requiredKey of ['title', 'slug', 'date', 'summary']) {
    if (!source.attributes[requiredKey]) {
      throw new Error(
        `Blog post ${source.sourceFile} is missing required "${requiredKey}" field.`,
      );
    }
  }
}

function buildBlogPostRecord(
  attributes: Record<string, string>,
  rendered: RenderedMarkdown,
): BlogPost {
  const merged = { ...DEFAULT_META, ...attributes };
  const tags = (attributes.tags ?? '')
    .split(',')
    .map(tag => tag.trim())
    .filter(Boolean);

  const optionalFields: Partial<BlogPost> = {};
  for (const key of ['subtitle', 'updated', 'heroImage', 'heroAlt', 'heroCaption'] as const) {
    if (attributes[key]) {
      Object.assign(optionalFields, { [key]: attributes[key] });
    }
  }

  return {
    slug: attributes.slug,
    title: attributes.title,
    date: attributes.date,
    author: merged.author,
    readingTime: merged.readingTime,
    category: merged.category,
    tags,
    summary: attributes.summary,
    html: rendered.html,
    toc: rendered.toc,
    ...optionalFields,
  };
}

export function parseBlogPost(raw: string, options?: PostParseOptions): BlogPost {
  const { attributes, body } = parseFrontmatter(raw);
  validateRequiredPostFields({ attributes, sourceFile: options?.sourceFile ?? 'post.md' });
  const rendered = renderMarkdown(body);
  return buildBlogPostRecord(attributes, rendered);
}
