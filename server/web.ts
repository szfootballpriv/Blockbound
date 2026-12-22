import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};
const packers = { br: (b: Buffer) => promisify(brotliCompress)(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }), gzip: (b: Buffer) => promisify(gzip)(b) };

/** The game's own files, so that one address serves both the page and its server. */
export function pages(root: string): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const packed = new Map<string, Promise<Buffer>>();
  return async (req, res) => {
    const say = (code: number, text: string) => { res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' }).end(text); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return say(405, 'Not allowed');
    let path: string;
    try { path = decodeURIComponent((req.url ?? '/').split('?')[0]); } catch { return say(400, 'Bad address'); }
    if (path.includes('\0')) return say(400, 'Bad address');
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(root, path));
    if (!file.startsWith(root + sep) || file.endsWith('.map')) return say(404, 'Not found');
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) return say(404, 'Not found');
    const type = TYPES[extname(file)] ?? 'application/octet-stream', tag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
    const head: Record<string, string | number> = {
      'Content-Type': type, ETag: tag, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      // Files in assets/ have a new name whenever they change.
      'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, head).end(); return; }
    const takes = String(req.headers['accept-encoding'] ?? ''), way = /\bbr\b/.test(takes) ? 'br' : /\bgzip\b/.test(takes) ? 'gzip' : null;
    if (way && /text|javascript|json|svg/.test(type)) {
      const key = `${way}|${file}|${tag}`;
      let p = packed.get(key);
      if (!p) { packed.set(key, p = readFile(file).then(packers[way])); p.catch(() => packed.delete(key)); }
      const body = await p;
      res.writeHead(200, { ...head, 'Content-Encoding': way, 'Content-Length': body.length, Vary: 'Accept-Encoding' });
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }
    res.writeHead(200, { ...head, 'Content-Length': info.size });
    if (req.method === 'HEAD') res.end(); else createReadStream(file).on('error', () => res.destroy()).pipe(res);
  };
}
