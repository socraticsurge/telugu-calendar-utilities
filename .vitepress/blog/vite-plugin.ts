import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import type { ServerResponse } from 'node:http';
import { extname, join, resolve } from 'node:path';
import type { Plugin } from 'vite';

import { parseBlogPost } from './frontmatter.ts';
import type { BlogPost } from './markdown.ts';
import { renderArticlePage, renderBlogIndex, renderRssFeed } from './render.ts';

export interface BlogArtifactOptions {
  readonly postsDir: string;
  readonly imagesDir: string;
  readonly outDir: string;
}

export interface BlogPluginOptions {
  readonly postsDir?: string;
  readonly imagesDir?: string;
}

interface BlogDirs {
  readonly postsDir: string;
  readonly imagesDir: string;
}

interface BlogRouteRequest {
  readonly pathname: string;
  readonly dirs: BlogDirs;
  readonly res: ServerResponse;
}

const IMAGE_CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

export function loadPostsFromDir(postsDir: string): BlogPost[] {
  if (!existsSync(postsDir)) return [];
  const entries = readdirSync(postsDir).filter(name => extname(name).toLowerCase() === '.md');
  const posts = entries.map(name =>
    parseBlogPost(readFileSync(join(postsDir, name), 'utf8'), { sourceFile: name }),
  );
  return posts.sort((a, b) => b.date.localeCompare(a.date));
}

function copyBlogImages(options: BlogArtifactOptions): void {
  if (!existsSync(options.imagesDir)) return;
  const outImagesDir = join(options.outDir, 'blog', 'images');
  mkdirSync(outImagesDir, { recursive: true });
  for (const file of readdirSync(options.imagesDir)) {
    const srcPath = join(options.imagesDir, file);
    if (statSync(srcPath).isFile()) {
      copyFileSync(srcPath, join(outImagesDir, file));
    }
  }
}

export function buildBlogArtifacts(options: BlogArtifactOptions): BlogPost[] {
  const posts = loadPostsFromDir(options.postsDir);
  const blogRoot = join(options.outDir, 'blog');
  mkdirSync(blogRoot, { recursive: true });

  writeFileSync(join(blogRoot, 'index.html'), renderBlogIndex(posts), 'utf8');
  writeFileSync(join(blogRoot, 'feed.xml'), renderRssFeed(posts), 'utf8');

  for (const post of posts) {
    const postDir = join(blogRoot, post.slug);
    mkdirSync(postDir, { recursive: true });
    writeFileSync(join(postDir, 'index.html'), renderArticlePage(post), 'utf8');
  }

  copyBlogImages(options);
  return posts;
}

function serveBlogImage(request: BlogRouteRequest): void {
  const filename = decodeURIComponent(request.pathname.slice('/blog/images/'.length));
  const hasSlash = !filename || filename.includes('/');
  if (hasSlash || filename.includes('..')) {
    request.res.writeHead(404);
    request.res.end('Not found');
    return;
  }
  const imgPath = join(request.dirs.imagesDir, filename);
  const fileExists = existsSync(imgPath) && statSync(imgPath).isFile();
  if (!fileExists) {
    request.res.writeHead(404);
    request.res.end('Not found');
    return;
  }
  const mime = IMAGE_CONTENT_TYPES[extname(filename).toLowerCase()] ?? 'application/octet-stream';
  request.res.setHeader('Content-Type', mime);
  request.res.end(readFileSync(imgPath));
}

function serveBlogPageOrFeed(request: BlogRouteRequest, posts: readonly BlogPost[]): void {
  if (request.pathname === '/blog/' || request.pathname === '/blog/index.html') {
    request.res.setHeader('Content-Type', 'text/html; charset=utf-8');
    request.res.end(renderBlogIndex(posts));
    return;
  }
  if (request.pathname === '/blog/feed.xml') {
    request.res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
    request.res.end(renderRssFeed(posts));
    return;
  }
  const slug = request.pathname
    .slice('/blog/'.length)
    .replace(/\/index\.html$/, '')
    .replace(/\/$/, '');
  const matched = posts.find(post => post.slug === slug);
  if (!matched) {
    request.res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    request.res.end('Article not found');
    return;
  }
  request.res.setHeader('Content-Type', 'text/html; charset=utf-8');
  request.res.end(renderArticlePage(matched));
}

function serveBlogRoute(request: BlogRouteRequest): void {
  if (request.pathname === '/blog') {
    request.res.writeHead(302, { Location: '/blog/' });
    request.res.end();
    return;
  }
  if (request.pathname.startsWith('/blog/images/')) {
    serveBlogImage(request);
    return;
  }
  const posts = loadPostsFromDir(request.dirs.postsDir);
  serveBlogPageOrFeed(request, posts);
}

export function blogVitePlugin(options?: BlogPluginOptions): Plugin {
  const repoRoot = resolve(import.meta.dirname, '..', '..');
  const dirs: BlogDirs = {
    postsDir: options?.postsDir ?? resolve(repoRoot, 'src', 'blog', 'posts'),
    imagesDir: options?.imagesDir ?? resolve(repoRoot, 'src', 'blog', 'images'),
  };
  let resolvedOutDir = resolve(repoRoot, 'dist');

  return {
    name: 'panchangam-blog',
    configResolved(config) {
      resolvedOutDir = config.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url ?? '/').split('?', 1)[0];
        const isBlogPath = pathname === '/blog' || pathname.startsWith('/blog/');
        if (!isBlogPath) {
          next();
          return;
        }
        serveBlogRoute({ pathname, dirs, res });
      });
    },
    closeBundle() {
      buildBlogArtifacts({
        postsDir: dirs.postsDir,
        imagesDir: dirs.imagesDir,
        outDir: resolvedOutDir,
      });
    },
  };
}
