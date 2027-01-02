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
  readonly scheduledDir?: string;
  readonly scheduledImagesDir?: string;
  readonly todayIst?: string;
}

export interface BlogPluginOptions {
  readonly postsDir?: string;
  readonly imagesDir?: string;
  readonly scheduledDir?: string;
  readonly scheduledImagesDir?: string;
  readonly todayIst?: string;
}

export interface DailyBlogCatalogEntry {
  readonly slug: string;
  readonly date: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly category: string;
  readonly readingTime: string;
  readonly summary: string;
  readonly heroImage?: string;
  readonly heroAlt?: string;
}

interface BlogDirs {
  readonly postsDir: string;
  readonly imagesDir: string;
  readonly scheduledDir?: string;
  readonly scheduledImagesDir?: string;
  readonly todayIst?: string;
}

interface BlogRouteRequest {
  readonly pathname: string;
  readonly dirs: BlogDirs;
  readonly res: ServerResponse;
}

const BLOG_IMAGE_PREFIX = '/blog/images/';
const INLINE_BLOG_IMG_RE = /\/blog\/images\/([A-Za-z0-9][A-Za-z0-9._-]*)/g;

const IMAGE_CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

export function currentDateIst(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function loadPostsFromDir(postsDir: string): BlogPost[] {
  if (!existsSync(postsDir)) return [];
  const entries = readdirSync(postsDir).filter(name => extname(name).toLowerCase() === '.md');
  const posts = entries.map(name =>
    parseBlogPost(readFileSync(join(postsDir, name), 'utf8'), { sourceFile: name }),
  );
  return posts.sort((a, b) => b.date.localeCompare(a.date));
}

function loadDueScheduledPosts(scheduledDir: string | undefined, cutoffIst: string): BlogPost[] {
  if (!scheduledDir) return [];
  return loadPostsFromDir(scheduledDir).filter(post => post.date <= cutoffIst);
}

function mergeVisiblePosts(published: readonly BlogPost[], dueScheduled: readonly BlogPost[]): BlogPost[] {
  const seenSlugs = new Set(published.map(post => post.slug));
  const combined = [...published];
  for (const post of dueScheduled) {
    if (!seenSlugs.has(post.slug)) {
      seenSlugs.add(post.slug);
      combined.push(post);
    }
  }
  return combined.sort((a, b) => b.date.localeCompare(a.date));
}

function referencedImageNames(posts: readonly BlogPost[]): Set<string> {
  const names = new Set<string>();
  for (const post of posts) {
    if (post.heroImage?.startsWith(BLOG_IMAGE_PREFIX)) {
      names.add(post.heroImage.slice(BLOG_IMAGE_PREFIX.length));
    }
    for (const match of post.html.matchAll(INLINE_BLOG_IMG_RE)) {
      names.add(match[1]);
    }
  }
  return names;
}

function copyDirectoryFiles(sourceDir: string, targetDir: string, allowedNames?: ReadonlySet<string>): void {
  if (!existsSync(sourceDir)) return;
  for (const file of readdirSync(sourceDir)) {
    if (allowedNames && !allowedNames.has(file)) continue;
    const srcPath = join(sourceDir, file);
    if (statSync(srcPath).isFile()) {
      copyFileSync(srcPath, join(targetDir, file));
    }
  }
}

function copyBlogImages(options: BlogArtifactOptions, dueScheduled: readonly BlogPost[]): void {
  const outImagesDir = join(options.outDir, 'blog', 'images');
  mkdirSync(outImagesDir, { recursive: true });
  copyDirectoryFiles(options.imagesDir, outImagesDir);
  if (options.scheduledImagesDir && dueScheduled.length > 0) {
    copyDirectoryFiles(options.scheduledImagesDir, outImagesDir, referencedImageNames(dueScheduled));
  }
}

export function renderBlogCatalogJson(posts: readonly BlogPost[]): string {
  const entries: DailyBlogCatalogEntry[] = posts.map(post => ({
    slug: post.slug,
    date: post.date,
    title: post.title,
    ...(post.subtitle ? { subtitle: post.subtitle } : {}),
    category: post.category,
    readingTime: post.readingTime,
    summary: post.summary,
    ...(post.heroImage ? { heroImage: post.heroImage } : {}),
    ...(post.heroAlt ? { heroAlt: post.heroAlt } : {}),
  }));
  return `${JSON.stringify(entries)}\n`;
}

export function buildBlogArtifacts(options: BlogArtifactOptions): BlogPost[] {
  const cutoffIst = options.todayIst ?? currentDateIst();
  const dueScheduled = loadDueScheduledPosts(options.scheduledDir, cutoffIst);
  const posts = mergeVisiblePosts(loadPostsFromDir(options.postsDir), dueScheduled);
  const blogRoot = join(options.outDir, 'blog');
  mkdirSync(blogRoot, { recursive: true });

  writeFileSync(join(blogRoot, 'index.html'), renderBlogIndex(posts), 'utf8');
  writeFileSync(join(blogRoot, 'feed.xml'), renderRssFeed(posts), 'utf8');
  writeFileSync(join(blogRoot, 'posts.json'), renderBlogCatalogJson(posts), 'utf8');

  for (const post of posts) {
    const postDir = join(blogRoot, post.slug);
    mkdirSync(postDir, { recursive: true });
    writeFileSync(join(postDir, 'index.html'), renderArticlePage(post), 'utf8');
  }

  copyBlogImages(options, dueScheduled);
  return posts;
}

function resolveDevImagePath(filename: string, dirs: BlogDirs): string | undefined {
  const primary = join(dirs.imagesDir, filename);
  if (existsSync(primary) && statSync(primary).isFile()) return primary;
  if (!dirs.scheduledImagesDir) return undefined;
  const dueScheduled = loadDueScheduledPosts(dirs.scheduledDir, dirs.todayIst ?? currentDateIst());
  if (!referencedImageNames(dueScheduled).has(filename)) return undefined;
  const scheduledCandidate = join(dirs.scheduledImagesDir, filename);
  return existsSync(scheduledCandidate) && statSync(scheduledCandidate).isFile()
    ? scheduledCandidate
    : undefined;
}

function serveBlogImage(request: BlogRouteRequest): void {
  const filename = decodeURIComponent(request.pathname.slice(BLOG_IMAGE_PREFIX.length));
  const hasSlash = !filename || filename.includes('/');
  if (hasSlash || filename.includes('..')) {
    request.res.writeHead(404);
    request.res.end('Not found');
    return;
  }
  const imgPath = resolveDevImagePath(filename, request.dirs);
  if (!imgPath) {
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
  if (request.pathname === '/blog/posts.json') {
    request.res.setHeader('Content-Type', 'application/json; charset=utf-8');
    request.res.end(renderBlogCatalogJson(posts));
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
  if (request.pathname.startsWith(BLOG_IMAGE_PREFIX)) {
    serveBlogImage(request);
    return;
  }
  const cutoffIst = request.dirs.todayIst ?? currentDateIst();
  const dueScheduled = loadDueScheduledPosts(request.dirs.scheduledDir, cutoffIst);
  const posts = mergeVisiblePosts(loadPostsFromDir(request.dirs.postsDir), dueScheduled);
  serveBlogPageOrFeed(request, posts);
}

function resolvePluginDirs(repoRoot: string, options?: BlogPluginOptions): BlogDirs {
  const defaultScheduledDir = options?.postsDir
    ? undefined
    : resolve(repoRoot, 'src', 'blog', 'scheduled');
  const scheduledDir = options?.scheduledDir ?? defaultScheduledDir;
  const defaultScheduledImages = scheduledDir ? join(scheduledDir, 'images') : undefined;
  return {
    postsDir: options?.postsDir ?? resolve(repoRoot, 'src', 'blog', 'posts'),
    imagesDir: options?.imagesDir ?? resolve(repoRoot, 'src', 'blog', 'images'),
    scheduledDir,
    scheduledImagesDir: options?.scheduledImagesDir ?? defaultScheduledImages,
    todayIst: options?.todayIst,
  };
}

export function blogVitePlugin(options?: BlogPluginOptions): Plugin {
  const repoRoot = resolve(import.meta.dirname, '..', '..');
  const dirs = resolvePluginDirs(repoRoot, options);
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
        scheduledDir: dirs.scheduledDir,
        scheduledImagesDir: dirs.scheduledImagesDir,
        todayIst: dirs.todayIst,
        outDir: resolvedOutDir,
      });
    },
  };
}
