import { beforeAll, describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { render, screen, waitFor } from '@testing-library/react';
import { PdfBook } from '../src/components/PdfBook';

beforeAll(async () => {
  // In jsdom there is no Worker implementation, so point pdf.js at its worker
  // module through a file:// URL and let it run as a main-thread "fake worker".
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
    resolve(process.cwd(), 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs'),
  ).href;
});

/**
 * Integration test for the digital-book renderer using the real pdf.js build
 * and a real PDF from public/sample. This guards the reader's core contract:
 * load → report page count → render a page canvas → navigate.
 */
describe('PdfBook (real pdf.js)', () => {
  it('loads a PDF, reports the page count and renders page 1 then page 2', async () => {
    const onReady = vi.fn();
    const onPageChange = vi.fn();
    const { rerender } = render(
      <PdfBook src="/sample/panduan-observasi-kelas-dan-rubrik.pdf" page={1} onPageChange={onPageChange} onDocumentReady={onReady} />,
    );

    await waitFor(() => expect(onReady).toHaveBeenCalledWith(3), { timeout: 20000 });
    expect(await screen.findByLabelText(/Halaman 1 dari 3/i, undefined, { timeout: 20000 })).toBeInTheDocument();
    expect(screen.getByText(/1 \/ 3/)).toBeInTheDocument();

    rerender(
      <PdfBook src="/sample/panduan-observasi-kelas-dan-rubrik.pdf" page={2} onPageChange={onPageChange} onDocumentReady={onReady} />,
    );
    expect(await screen.findByLabelText(/Halaman 2 dari 3/i, undefined, { timeout: 20000 })).toBeInTheDocument();
  }, 40000);

  it('shows a recoverable error for a missing file', async () => {
    const onError = vi.fn();
    render(<PdfBook src="/sample/tidak-ada.pdf" page={1} onPageChange={() => undefined} onError={onError} />);
    expect(await screen.findByRole('alert', undefined, { timeout: 20000 })).toBeInTheDocument();
    await waitFor(() => expect(onError).toHaveBeenCalled(), { timeout: 20000 });
    expect(screen.getByRole('button', { name: /Coba lagi/i })).toBeInTheDocument();
  }, 40000);
});
