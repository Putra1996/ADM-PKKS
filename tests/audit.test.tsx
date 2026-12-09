import { describe, expect, it, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../src/App';
import { StoreProvider } from '../src/state/store';
import { ToastProvider } from '../src/components/ui/Toast';
import { defaultState } from '../src/state/seed';

vi.mock('../src/components/PdfBook', () => ({
  PdfBook: ({ page }: { page: number }) => <div data-testid="pdf-stub">Halaman {page}</div>,
}));

const ROUTES = [
  '#/',
  '#/arsip',
  '#/lihat/sample-1',
  '#/lihat/sample-4',
  '#/drive',
  '#/qr',
  '#/pindai',
  '#/pengaturan',
  '#/bantuan',
  '#/tentang',
];

function mount(hash: string) {
  localStorage.setItem('adm-pkks:mode-pengelola', '1');
  window.location.hash = hash;
  return render(
    <StoreProvider initial={{ ...defaultState(), onboarded: true }}>
      <ToastProvider>
        <App />
      </ToastProvider>
    </StoreProvider>,
  );
}

/** Collect React/console errors so any page-level crash fails the audit. */
let errors: string[] = [];
let errorSpy: ReturnType<typeof vi.spyOn>;
let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  localStorage.clear();
  errors = [];
  errorSpy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    errors.push(args.map(String).join(' '));
  });
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  errorSpy.mockRestore();
  warnSpy.mockRestore();
});

describe('Page audit', () => {
  it.each(ROUTES)('%s renders without console errors', async (hash) => {
    mount(hash);
    await waitFor(() => expect(document.querySelector('main')).toBeTruthy());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(errors.join('\n')).toBe('');
  });

  it.each(ROUTES)('%s has a single h1 and accessible controls', async (hash) => {
    mount(hash);
    await waitFor(() => expect(document.querySelector('main h1, main .h1')).toBeTruthy());
    const h1s = document.querySelectorAll('main h1');
    expect(h1s.length).toBe(1);

    // every image carries alt text
    for (const img of Array.from(document.querySelectorAll('img'))) {
      expect(img.getAttribute('alt')).not.toBeNull();
    }

    // every button has an accessible name
    for (const btn of Array.from(document.querySelectorAll('button'))) {
      const name = (btn.getAttribute('aria-label') ?? btn.textContent ?? '').trim();
      expect(name.length, `button without name: ${btn.outerHTML.slice(0, 120)}`).toBeGreaterThan(0);
    }

    // every form control is labelled
    for (const field of Array.from(document.querySelectorAll('input:not([type="hidden"]), select, textarea'))) {
      const id = field.getAttribute('id');
      const labelled =
        field.getAttribute('aria-label') ||
        field.getAttribute('aria-labelledby') ||
        (id && document.querySelector(`label[for="${id}"]`)) ||
        field.closest('label');
      expect(Boolean(labelled), `unlabelled field: ${field.outerHTML.slice(0, 120)}`).toBe(true);
    }
  });

  it('updates document.title per page without duplicating the school name', async () => {
    const titles: string[] = [];
    for (const hash of ['#/', '#/arsip', '#/qr', '#/xyz']) {
      mount(hash);
      await waitFor(() => expect(document.querySelector('main')).toBeTruthy());
      const title = document.title;
      titles.push(title);
      expect(title.match(/SD Negeri Klumprit 04/g)?.length ?? 0).toBeLessThanOrEqual(1);
      document.body.innerHTML = '';
      window.history.replaceState(null, '', '/');
    }
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('keeps anchor hrefs valid (no javascript: or empty)', async () => {
    mount('#/bantuan');
    await screen.findByRole('heading', { name: /Cara memakai ADM PKKS/i });
    for (const a of Array.from(document.querySelectorAll('a[href]'))) {
      const href = a.getAttribute('href') ?? '';
      expect(href.startsWith('javascript:')).toBe(false);
      expect(href === '#' || href === '').toBe(false);
      if (href.startsWith('http')) {
        expect(a.getAttribute('rel') ?? '').toContain('noopener');
      }
    }
  });
});

describe('Resilience', () => {
  it('recovers from corrupted localStorage and still renders the archive', async () => {
    localStorage.setItem('adm-pkks:state', '{ broken json');
    mount('#/arsip');
    expect(await screen.findByRole('heading', { name: /Semua dokumen kinerja/i })).toBeInTheDocument();
    expect(screen.getAllByText(/SKP 2026/i).length).toBeGreaterThan(0);
  });

  it('handles an empty archive everywhere', async () => {
    const empty = { ...defaultState(), onboarded: true, docs: [], activity: [] };
    window.location.hash = '#/';
    render(
      <StoreProvider initial={empty}>
        <ToastProvider>
          <App />
        </ToastProvider>
      </StoreProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    // Navigating to the archive must show the empty state, not crash.
    window.location.hash = '#/arsip';
    await act(async () => {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(await screen.findByText(/Tidak ada dokumen yang cocok/i)).toBeInTheDocument();
  });

  it('deep links survive a reload (hash routing)', async () => {
    mount('#/lihat/sample-2');
    expect(await screen.findByRole('heading', { name: /Panduan Observasi/i })).toBeInTheDocument();
  });

  it('persists user changes across a remount', async () => {
    const user = userEvent.setup();
    const first = mount('#/lihat/sample-1');
    await screen.findByTestId('pdf-stub');
    await user.click(screen.getByRole('button', { name: /favorit/i }));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 500));
    });
    first.unmount();

    mount('#/arsip');
    await screen.findByRole('heading', { name: /Semua dokumen kinerja/i });
    const stored = localStorage.getItem('adm-pkks:state');
    expect(stored).toContain('"favorite":true');
  });

  it('unknown route offers a way back', async () => {
    const user = userEvent.setup();
    mount('#/xyz');
    await screen.findByText(/Halaman tidak ditemukan/i);
    await user.click(screen.getByRole('button', { name: /Ke beranda/i }));
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
  });
});

describe('Keyboard navigation', () => {
  it('opens search with "/" and closes it with Escape', async () => {
    const user = userEvent.setup();
    mount('#/');
    await screen.findByRole('heading', { level: 1 });
    await user.keyboard('/');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('filters search results with the arrow keys', async () => {
    const user = userEvent.setup();
    mount('#/');
    await screen.findByRole('heading', { level: 1 });
    await user.keyboard('/');
    const input = await screen.findByLabelText(/Kata kunci pencarian/i);
    await user.type(input, 'a');
    const options = await screen.findAllByRole('option');
    expect(options.length).toBeGreaterThan(0);
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('Manifest', () => {
  it('every shortcut points at a hash route the router understands', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const raw = readFileSync(resolve(process.cwd(), 'public/manifest.webmanifest'), 'utf8');
    const manifest = JSON.parse(raw) as { start_url: string; shortcuts: { url: string }[] };
    const { parseRoute } = await import('../src/lib/router');
    for (const shortcut of manifest.shortcuts) {
      const route = parseRoute(shortcut.url);
      expect(route.name, `${shortcut.url} should resolve to a real page`).not.toBe('tidak-ditemukan');
    }
    expect(parseRoute(manifest.start_url).name).toBe('beranda');
    // Both the bare `#/x` form and the `/#/x` manifest form must resolve.
    expect(parseRoute('#/arsip').name).toBe('arsip');
    expect(parseRoute('https://adm-pkks.vercel.app/#/pindai').name).toBe('pindai');
  });
});
