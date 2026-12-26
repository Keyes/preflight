import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HttpError } from '../http.js'

/** where the built client is (`npm run build -w client`); CLIENT_DIR points it elsewhere */
const CLIENT_DIR = join(process.env.CLIENT_DIR ?? fileURLToPath(new URL('../../../client/dist/', import.meta.url)), sep)

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
}

/** Serves a file of the built client, so the app runs without Vite: "/" is its page. */
export async function serveClient(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, `${req.method} is not allowed here`)
  let file: string
  try {
    file = join(CLIENT_DIR, path === '/' ? 'index.html' : decodeURIComponent(path))
  } catch {
    throw new HttpError(400, 'invalid path')
  }
  // an encoded slash ("..%2f") gets past the URL parser, which only resolves plain ".." parts
  if (!file.startsWith(CLIENT_DIR)) throw new HttpError(404, 'not found')
  const info = await stat(file).catch(() => null)
  if (!info?.isFile()) throw new HttpError(404, path === '/' ? 'the client is not built (npm run build -w client)' : 'not found')
  res.writeHead(200, {
    'content-type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream',
    'content-length': info.size,
    // Vite puts a hash of the content in the names under assets/, so those never change; the page names the current ones.
    'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  })
  if (req.method === 'HEAD') res.end()
  else createReadStream(file).pipe(res)
}
