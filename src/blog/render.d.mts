import type { BlogPost } from './markdown.mjs';

export const SITE_ORIGIN: string;
export const BLOG_STYLES: string;
export function renderArticlePage(post: BlogPost, allPosts: readonly BlogPost[]): string;
export function renderBlogIndex(posts: readonly BlogPost[]): string;
export function renderRssFeed(posts: readonly BlogPost[]): string;
