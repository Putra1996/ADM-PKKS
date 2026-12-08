import { describe, expect, it, vi } from 'vitest';
import jsQR from 'jsqr';
import { loadImage, createCanvas } from '@napi-rs/canvas';
import { qrDataUrl, qrSvg, downloadQr } from '../src/lib/qr';

async function decodePng(dataUrl: string): Promise<string | null> {
  const buffer = Buffer.from(dataUrl.split(',')[1], 'base64');
  const image = await loadImage(buffer);
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, image.width, image.height);
  return jsQR(new Uint8ClampedArray(pixels.data), image.width, image.height)?.data ?? null;
}

/**
 * End-to-end verification of the QR pipeline: encode with `qrcode`, render to a
 * real PNG, then decode it again with the same library the scanner uses.
 * If this passes, a printed QR will resolve to the intended URL.
 */
describe('QR round-trip', () => {
  it.each([
    'https://adm-pkks.vercel.app/#/',
    'https://adm-pkks.vercel.app/#/lihat/sample-1',
    'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345/view',
  ])('encodes and decodes %s', async (url) => {
    const dataUrl = await qrDataUrl(url, { size: 480, margin: 2 });
    expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(await decodePng(dataUrl)).toBe(url);
  }, 30000);

  it('respects dark/light colours', async () => {
    const dataUrl = await qrDataUrl('https://example.com/#/arsip', { size: 360, dark: '#0f766e', light: '#ffffff' });
    expect(await decodePng(dataUrl)).toBe('https://example.com/#/arsip');
  }, 30000);

  it('produces standalone SVG output', async () => {
    const svg = await qrSvg('https://adm-pkks.vercel.app/#/qr', { size: 300 });
    expect(svg.trim().startsWith('<svg')).toBe(true);
    expect(svg).toContain('</svg>');
  });

  it('downloads a PNG through a temporary anchor', async () => {
    const clicks: string[] = [];
    const originalCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const el = originalCreate(tag) as HTMLAnchorElement;
      if (tag === 'a') {
        el.click = () => clicks.push(el.download);
      }
      return el;
    }) as typeof document.createElement);

    await downloadQr('https://adm-pkks.vercel.app/#/', 'qr-beranda');
    expect(clicks).toEqual(['qr-beranda.png']);
    vi.restoreAllMocks();
  }, 30000);
});
