import type { Plugin } from 'vite';
import type { BlogPost } from './markdown.mjs';

export function loadPostsFromDir(postsDir: string): BlogPost[];
export function buildBlogArtifacts(options: {
  postsDir: string;
  imagesDir: string;
  outDir: string;
}): BlogPost[];
export function blogVitePlugin(options?: {
  postsDir?: string;
  imagesDir?: string;
}): Plugin;
