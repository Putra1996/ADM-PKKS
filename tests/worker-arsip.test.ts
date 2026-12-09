/**
 * Kontrak protokol penyimpanan bersama.
 *
 * Berkas panduan `docs/worker-arsip-sekolah.js` adalah satu-satunya jalur
 * arsip bersama yang tersedia ketika akun belajar.id tidak boleh membuka
 * Google Cloud Console. Tes ini menjalankan Worker sungguhan dengan KV tiruan
 * dan memastikan ia memakai protokol yang sama dengan `src/lib/cloud.ts`.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultState } from '../src/state/seed';

type WorkerModule = {
  default: { fetch: (req: Request, env: Record<string, unknown>) => Promise<Response> };
};

const SRC = resolve(process.cwd(), 'docs/worker-arsip-sekolah.js');
const SECRET = 'kunci-uji';

async function loadWorker() {
  const code = readFileSync(SRC, 'utf8');
  const mod = (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)) as WorkerModule;
  return mod.default;
}

/** KV namespace tiruan — hanya API yang dipakai Worker. */
function fakeKv() {
  const map = new Map<string, string>();
  const meta = new Map<string, unknown>();
  return {
    map,
    async get(key: string) {
      return map.get(key) ?? null;
    },
    async put(key: string, value: string, opts?: { metadata?: unknown }) {
      map.set(key, value);
      meta.set(key, opts?.metadata);
    },
    async list() {
      return {
        keys: [...map.keys()].map((name) => ({
          name,
          metadata: meta.get(name) as { bytes?: number; savedAt?: string } | undefined,
        })),
      };
    },
  };
}

const payload = () => ({
  app: 'ADM PKKS',
  version: 4,
  savedAt: '2026-12-09T02:00:00.000Z',
  state: defaultState(),
});

describe('Worker arsip sekolah (jalur tanpa Google Cloud)', () => {
  it('menyimpan lalu membaca arsip dengan protokol yang dipakai aplikasi', async () => {
    const worker = await loadWorker();
    const kv = fakeKv();
    const env = { ARSIP: kv, SECRET };

    const put = await worker.fetch(
      new Request('https://arsip.example.workers.dev/?kelas=sdn-klumprit-04', {
        method: 'PUT',
        headers: { 'X-Archive-Key': SECRET, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload()),
      }),
      env,
    );
    expect(put.status).toBe(200);
    expect((await put.json()) as { ok: boolean }).toMatchObject({ ok: true });

    const get = await worker.fetch(new Request('https://arsip.example.workers.dev/?kelas=sdn-klumprit-04'), env);
    expect(get.status).toBe(200);
    const saved = (await get.json()) as { state: { profile: { npsn: string } } };
    expect(saved.state.profile.npsn).toBe('20301194');
  });

  it('menolak penulisan tanpa kunci akses', async () => {
    const worker = await loadWorker();
    const env = { ARSIP: fakeKv(), SECRET };
    const res = await worker.fetch(
      new Request('https://arsip.example.workers.dev/', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload()),
      }),
      env,
    );
    expect(res.status).toBe(403);
  });

  it('menolak badan yang bukan JSON dan arsip yang belum ada', async () => {
    const worker = await loadWorker();
    const env = { ARSIP: fakeKv(), SECRET };
    const badType = await worker.fetch(
      new Request('https://arsip.example.workers.dev/', {
        method: 'PUT',
        headers: { 'X-Archive-Key': SECRET },
        body: 'bukan json',
      }),
      env,
    );
    expect(badType.status).toBe(400);

    const missing = await worker.fetch(new Request('https://arsip.example.workers.dev/?kelas=kosong'), env);
    expect(missing.status).toBe(404);
  });

  it('menyajikan panel baca-saja dan ringkasan untuk pengawas', async () => {
    const worker = await loadWorker();
    const kv = fakeKv();
    const env = { ARSIP: kv, SECRET };
    await worker.fetch(
      new Request('https://arsip.example.workers.dev/?kelas=sdn-klumprit-04', {
        method: 'PUT',
        headers: { 'X-Archive-Key': SECRET },
        body: JSON.stringify(payload()),
      }),
      env,
    );

    const panel = await worker.fetch(new Request('https://arsip.example.workers.dev/'), env);
    const html = await panel.text();
    expect(html).toContain('sdn-klumprit-04');
    expect(html).toContain('Pengaturan');

    const ringkas = await worker.fetch(
      new Request('https://arsip.example.workers.dev/?kelas=sdn-klumprit-04&ringkas=1'),
      env,
    );
    expect((await ringkas.json()) as { dokumen: number; guru: number; npsn: string }).toMatchObject({
      npsn: '20301194',
      guru: 9,
      dokumen: 6,
    });
  });
});
