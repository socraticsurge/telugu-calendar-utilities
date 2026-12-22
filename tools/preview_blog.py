#!/usr/bin/env python3
"""Start or reuse a persistent local HTTP preview server for built Sacred Almanac posts."""

from __future__ import annotations

import argparse
import functools
import http.server
import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DIST_DIR = ROOT / 'dist'
DEFAULT_POSTS_DIR = ROOT / 'src' / 'blog' / 'posts'
DEFAULT_PORT = 4173
_LOOPBACK = '127.0.0.1'
_BLOG_INDEX_PATH = '/blog/'
_ALLOWED_PORTS = range(1024, 65536)


class NoCacheStaticHandler(http.server.SimpleHTTPRequestHandler):
    """Serve static files from `dist/` with no-store headers and quiet logs."""

    def end_headers(self) -> None:
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        return


def _validate_port(port: int) -> int:
    matched = next((candidate for candidate in _ALLOWED_PORTS if candidate == port), None)
    if matched is None:
        raise ValueError(f'Preview port must be in 1024..65535, got {port}.')
    return matched


def _loopback_blog_base(checked_port: int) -> str:
    return f'http://127.0.0.1:{checked_port}{_BLOG_INDEX_PATH}'


def resolve_preview_url(
    slug: str | None = None,
    *,
    port: int = DEFAULT_PORT,
    posts_dir: Path = DEFAULT_POSTS_DIR,
) -> str:
    """Return an untainted loopback URL for `/blog/` or a catalogued post slug."""
    checked_port = _validate_port(port)
    base = _loopback_blog_base(checked_port)
    if not slug:
        return base
    cleaned = slug.strip().removesuffix('.md')
    stems = [candidate.stem for candidate in sorted(posts_dir.glob('*.md'))]
    matched = next((stem for stem in stems if stem == cleaned), None)
    if matched is None:
        raise ValueError(f'Unknown blog post slug {slug!r} under {posts_dir}.')
    return f'{base}{matched}/'


def is_preview_healthy(port: int = DEFAULT_PORT) -> bool:
    """Check whether the local preview server responds HTTP 200 on loopback."""
    checked_port = _validate_port(port)
    url = _loopback_blog_base(checked_port)
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(url, timeout=1.0) as resp:
            return int(resp.status) == 200
    except OSError:
        return False


def serve_forever(*, port: int = DEFAULT_PORT, dist_dir: Path = DEFAULT_DIST_DIR) -> None:
    """Run the blocking static HTTP server on `127.0.0.1:port`."""
    checked_port = _validate_port(port)
    handler = functools.partial(NoCacheStaticHandler, directory=str(dist_dir))
    with http.server.ThreadingHTTPServer((_LOOPBACK, checked_port), handler) as httpd:
        httpd.serve_forever()


def _wait_until_healthy(port: int, attempts: int = 30) -> bool:
    for _ in range(attempts):
        if is_preview_healthy(port):
            return True
        time.sleep(0.1)
    return False


def ensure_preview_server(
    *,
    port: int = DEFAULT_PORT,
    dist_dir: Path = DEFAULT_DIST_DIR,
) -> bool:
    """Ensure a detached preview daemon is serving `dist_dir` on `127.0.0.1:port`."""
    checked_port = _validate_port(port)
    if is_preview_healthy(checked_port):
        return True
    blog_index = dist_dir / 'blog' / 'index.html'
    if not blog_index.is_file():
        raise FileNotFoundError(
            f'Missing built blog artifact {blog_index}; run `npm run build` first.'
        )
    cmd = [
        sys.executable,
        str(Path(__file__).resolve()),
        '--daemon',
        '--port',
        str(checked_port),
    ]
    subprocess.Popen(
        cmd,
        cwd=str(ROOT),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )
    return _wait_until_healthy(checked_port)


def open_in_browser(url: str) -> None:
    """Open `url` in the system default web browser."""
    webbrowser.open(url)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--slug', help='Catalogued blog slug to preview')
    parser.add_argument('--port', type=int, default=DEFAULT_PORT, help='Loopback port (default: 4173)')
    parser.add_argument('--open', action='store_true', dest='open_browser', help='Open URL in default browser')
    parser.add_argument('--daemon', action='store_true', help=argparse.SUPPRESS)
    args = parser.parse_args(argv)

    if args.daemon:
        serve_forever(port=args.port)
        return 0

    url = resolve_preview_url(args.slug, port=args.port)
    if not ensure_preview_server(port=args.port):
        print(f'ERROR: Preview server did not start on port {args.port}.', file=sys.stderr)
        return 1
    if args.open_browser:
        open_in_browser(url)
    print(url)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
