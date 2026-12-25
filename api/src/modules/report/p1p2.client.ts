import type { Envelope } from './report.repository.js';

export type P1P2Config = { baseUrl: string; apiKey: string; timeoutMs?: number };
export type Receipt = { import_batch_id: string; status: string; accepted_count: number; rejected_count: number };

// Why a push failed, in words for the organizer. Never holds the key or the partner's raw answer.
export class PushError extends Error {}

const UNREACHABLE = 'ติดต่อ P1+P2 ไม่ได้ กดส่งอีกครั้งได้ ระบบใช้ชุดเดิมจึงไม่ซ้ำ';

export class P1P2Client {
  constructor(private config: P1P2Config) {}

  async push(envelope: Envelope, files: { id: string; name: string; mimeType: string; bytes: Buffer }[]): Promise<Receipt> {
    for (const f of files) {
      const form = new FormData();
      form.append('file', new Blob([new Uint8Array(f.bytes)], { type: f.mimeType }), f.name); // the name carries source_file_id
      await this.post('/api/v1/files', form);
    }
    const receipt = (await this.post('/api/v1/import-batches', JSON.stringify(envelope))) as Partial<Receipt> | null;
    if (!receipt?.import_batch_id || receipt.status === 'rejected' || receipt.rejected_count !== 0) {
      throw new PushError('P1+P2 รับชุดข้อมูลไม่ครบ กรุณาตรวจข้อมูลแล้วจัดทำรายงานรุ่นใหม่');
    }
    return receipt as Receipt;
  }

  private async post(path: string, body: FormData | string): Promise<unknown> {
    const { baseUrl, apiKey, timeoutMs = 10_000 } = this.config;
    let status: number, answer: unknown;
    try {
      // redirect: error, so the key never follows a redirect to another host
      const res = await fetch(baseUrl + path, {
        method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
        headers: { 'X-API-Key': apiKey, ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}) },
      });
      status = res.status;
      answer = await res.json().catch(() => null);
    } catch {
      throw new PushError(UNREACHABLE);
    }
    if (status === 200 || status === 201) return answer;
    if (status === 401 || status === 403) throw new PushError('P1+P2 ไม่ยอมรับ API Key ของ P5 กรุณาแจ้งผู้ดูแลระบบ');
    if (status === 409) throw new PushError('P1+P2 มีชุดนี้แล้วแต่เนื้อหาต่างกัน กรุณาจัดทำรายงานรุ่นใหม่');
    if (status >= 400 && status < 500) throw new PushError('P1+P2 แจ้งว่าข้อมูลไม่ถูกต้อง กรุณาตรวจข้อมูลแล้วจัดทำรายงานรุ่นใหม่');
    throw new PushError(UNREACHABLE);
  }
}
