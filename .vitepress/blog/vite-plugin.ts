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

import { type BlogPost, parseBlogPost } from './markdown';
import { renderArticlePage, renderBlogIndex, renderRssFeed } from './render';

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
    parseBlogPost(readFileSync(join(postsDir, name), 'utf8'), name),
  );
  return posts.sort((a, b) => b.date.localeCompare(a.date));
}

function copyBlogImages(imagesDir: string, blogRoot: string): void {
  if (!existsSync(imagesDir)) return;
  const outImagesDir = join(blogRoot, 'images');
  mkdirSync(outImagesDir, { recursive: true });
  for (const file of readdirSync(imagesDir)) {
    const srcPath = join(imagesDir, file);
    if (statSync(srcPath).isFile()) {
      copyFileSync(srcPath, join(outImagesDir, file));
    }
  }
}

export function buildBlogArtifacts(options: {
  postsDir: string;
  imagesDir: string;
  outDir: string;
}): BlogPost[] {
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

  copyBlogImages(options.imagesDir, blogRoot);
  return posts;
}

function serveBlogImage(pathname: string, imagesDir: string, res: ServerResponse): void {
  const filename = decodeURIComponent(pathname.slice('/blog/images/'.length));
  if (!filename || filename.includes('/') || filename.includes('..')) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const imgPath = join(imagesDir, filename);
  if (!existsSync(imgPath) || !statSync(imgPath).isFile()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const mime = IMAGE_CONTENT_TYPES[extname(filename).toLowerCase()] ?? 'application/octet-stream';
  res.setHeader('Content-Type', mime);
  res.end(readFileSync(imgPath));
}

function serveBlogRoute(
  pathname: string,
  postsDir: string,
  imagesDir: string,
  res: ServerResponse,
): void {
  if (pathname === '/blog') {
    res.writeHead(302, { Location: '/blog/' });
    res.end();
    return;
  }
  if (pathname.startsWith('/blog/images/')) {
    serveBlogImage(pathname, imagesDir, res);
    return;
  }

  const posts = loadPostsFromDir(postsDir);
  if (pathname === '/blog/' || pathname === '/blog/index.html') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(renderBlogIndex(posts));
    return;
  }
  if (pathname === '/blog/feed.xml') {
    res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
    res.end(renderRssFeed(posts));
    return;
  }

  const slug = pathname.slice('/blog/'.length).replace(/\/index\.html$/, '').replace(/\/$/, '');
  const matched = posts.find(post => post.slug === slug);
  if (!matched) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Article not found');
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(renderArticlePage(matched));
}

export function blogVitePlugin(options?: { postsDir?: string; imagesDir?: string }): Plugin {
  const repoRoot = resolve(import.meta.dirname, '..', '..');
  const postsDir = options?.postsDir ?? resolve(repoRoot, 'src', 'blog', 'posts');
  const imagesDir = options?.imagesDir ?? resolve(repoRoot, 'src', 'blog', 'images');
  let resolvedOutDir = resolve(repoRoot, 'dist');

  return {
    name: 'panchangam-blog',
    configResolved(config) {
      resolvedOutDir = config.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url ?? '/').split('?', 1)[0];
        if (pathname !== '/blog' && !pathname.startsWith('/blog/')) {
          next();
          return;
        }
        serveBlogRoute(pathname, postsDir, imagesDir, res);
      });
    },
    closeBundle() {
      buildBlogArtifacts({ postsDir, imagesDir, outDir: resolvedOutDir });
    },
  };
}
