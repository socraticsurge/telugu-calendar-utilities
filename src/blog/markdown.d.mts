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

export function escapeHtml(text: string): string;
export function slugifyHeading(text: string): string;
export function parseFrontmatter(raw: string): {
  attributes: Record<string, string>;
  body: string;
};
export function renderMarkdown(markdown: string): {
  html: string;
  toc: TocItem[];
};
export function parseBlogPost(raw: string, sourceFile?: string): BlogPost;
