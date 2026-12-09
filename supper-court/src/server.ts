import { createServer, type IncomingMessage } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, normalize } from 'node:path';
import { randomUUID } from 'node:crypto';
import { runDebate, profile, data, live, type DebateInput } from './debate.ts';
import { MODES, type Mode } from './trips.ts';

const PUBLIC = new URL('../public/', import.meta.url);
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json',
};
const objections = new Map<string, string[]>(); // live debates only

async function body(req: IncomingMessage): Promise<any> {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 10_000) throw new Error('too large');
  }
  return JSON.parse(raw || '{}');
}

function parseInput(b: any): DebateInput {
  const modes = (Array.isArray(b.modes) ? b.modes : []).filter((m: string): m is Mode => MODES.includes(m as Mode));
  return {
    mood: String(b.mood ?? '').slice(0, 200),
    modes: modes.length ? modes : profile.modes,
    maxMinutes: Math.min(90, Math.max(5, Number(b.maxMinutes) || 20)),
  };
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  try {
    if (req.method === 'GET' && url.pathname === '/api/profile') {
      const { recipient, from, note, modes, home } = profile;
      res.writeHead(200, { 'content-type': 'application/json' });
      // Only a public (pk.) Mapbox token ever reaches the browser; a secret one is ignored.
      const mapboxToken = process.env.MAPBOX_TOKEN?.startsWith('pk.') ? process.env.MAPBOX_TOKEN : null;
      return res.end(JSON.stringify({ recipient, from, note, modes, home: { label: home.label, lat: home.lat, lng: home.lng }, live, sample: data.sample, mapboxToken }));
    }

    if (req.method === 'POST' && url.pathname === '/api/debate') {
      const input = parseInput(await body(req));
      const id = randomUUID();
      const queue: string[] = [];
      objections.set(id, queue);
      const ctrl = new AbortController();
      res.on('close', () => ctrl.abort());
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      const emit = (event: string, payload: unknown) => {
        if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
      };
      emit('id', { id });
      try {
        await runDebate(input, emit, queue, ctrl.signal);
      } catch (e) {
        if (!ctrl.signal.aborted) {
          console.error(e);
          emit('error', { message: 'The court is in recess after an error. Try again in a moment.' });
        }
      } finally {
        objections.delete(id);
        emit('done', {});
        res.end();
      }
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/objection') {
      const b = await body(req);
      const queue = objections.get(String(b.id));
      const text = String(b.text ?? '').trim().slice(0, 200);
      if (queue && text) queue.push(text);
      res.writeHead(queue ? 204 : 404);
      return res.end();
    }

    if (req.method === 'GET') {
      const path = normalize(url.pathname === '/' ? 'index.html' : url.pathname.slice(1));
      if (path.startsWith('..')) throw Object.assign(new Error('bad path'), { code: 'ENOENT' });
      const file = await readFile(new URL(path, PUBLIC));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
      return res.end(file);
    }
    res.writeHead(405).end();
  } catch (e: any) {
    if (res.headersSent) return res.end();
    res.writeHead(e?.code === 'ENOENT' || e?.code === 'EISDIR' ? 404 : 400).end();
  }
}).listen(Number(process.env.PORT) || 3000, () => {
  console.log(`Supper Court is in session at http://localhost:${Number(process.env.PORT) || 3000} (${live ? 'live' : 'demo mode: set ANTHROPIC_API_KEY for real debates'}, ${data.sample ? 'sample data' : 'your neighborhood data'})`);
});
