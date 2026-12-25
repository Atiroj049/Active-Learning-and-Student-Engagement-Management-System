// A stand-in for the P1/P2 API, for trying the IF05 export on this computer and for the tests. It keeps everything in memory.
// Usage: npm run mock-p1p2 -- [mode]   then set P1P2_API_BASE_URL=http://localhost:3001 and P1P2_API_KEY=mock-key in .env
import { createHash } from 'node:crypto';
import { createServer, type RequestListener } from 'node:http';
import { pathToFileURL } from 'node:url';
import express from 'express';
import multer from 'multer';
import { checksumOf } from '../src/canonical-json.js';

const MODES = ['ok', 'down', 'timeout', 'reject', 'conflict', 'unauthorized', 'not-json', 'lost-answer'] as const;
export type Mode = (typeof MODES)[number];

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the mock reads whatever P5 sends
type Batch = { envelope: any; checksum: string };

export function createMockP1P2(apiKey: string) {
  const state = { mode: 'ok' as Mode, batches: new Map<string, Batch>(), files: new Map<string, { name: string; sha256: string }>() };
  const app = express().use(express.json({ limit: '10mb' }));
  const fail = (res: express.Response, status: number, code: string) => res.status(status).json({ code, message: code, request_id: 'mock-1' });

  app.use((req, res, next) => {
    if (state.mode === 'timeout') return; // never answers
    if (state.mode === 'down') return fail(res, 503, 'UNAVAILABLE');
    if (state.mode === 'not-json') return res.send('<html>proxy error</html>');
    if (state.mode === 'unauthorized' || req.get('X-API-Key') !== apiKey) return fail(res, 401, 'API_KEY_INVALID');
    next();
  });
  app.post('/api/v1/files', multer({ storage: multer.memoryStorage() }).single('file'), (req, res) => {
    const sha256 = createHash('sha256').update(req.file!.buffer).digest('hex');
    state.files.set(req.file!.originalname, { name: req.file!.originalname, sha256 });
    res.status(201).json({ file_id: `F-${state.files.size}`, checksum: sha256 });
  });
  app.post('/api/v1/import-batches', (req, res) => {
    if (state.mode === 'reject') return res.status(422).json({ code: 'PACK_INVALID', message: 'bad records', request_id: 'mock-1', errors: [{ row: 1, field: 'data', message: 'bad' }] });
    if (state.mode === 'conflict') return fail(res, 409, 'BATCH_CONFLICT');
    const { batch_id: batchId, records } = req.body, checksum = checksumOf(req.body);
    const old = state.batches.get(batchId);
    if (old && old.checksum !== checksum) return fail(res, 409, 'BATCH_CONFLICT');
    state.batches.set(batchId, { envelope: req.body, checksum });
    if (state.mode === 'lost-answer') return; // received, but the answer never arrives
    res.status(old ? 200 : 201).json({ import_batch_id: `IB-${batchId}`, status: 'preview', accepted_count: records.length, rejected_count: 0, checksum });
  });
  return { state, handler: app as RequestListener, reset: () => { state.mode = 'ok'; state.batches.clear(); state.files.clear(); } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mock = createMockP1P2('mock-key');
  const mode = (process.argv[2] ?? 'ok') as Mode;
  if (!MODES.includes(mode)) throw new Error(`mode must be one of ${MODES.join(', ')}`);
  mock.state.mode = mode;
  createServer((req, res) => { console.log(`${req.method} ${req.url}`); mock.handler(req, res); }).listen(3001, () => console.log(`mock P1P2 (${mode}) on http://localhost:3001`));
}
