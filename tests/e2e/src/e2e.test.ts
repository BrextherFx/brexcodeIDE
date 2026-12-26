import { performance } from 'node:perf_hooks';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createAiEngineServer } from '@brexcode/ai-engine';
import { chromium } from 'playwright-core';
import { describe, expect, it } from 'vitest';

function findBrowserExecutable(): string | undefined {
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        ]
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return candidates.find((p) => fs.existsSync(p));
}

async function startStaticUiServer(uiDistDir: string): Promise<{ port: number; close: () => Promise<void> }> {
  const server = http.createServer((req, res) => {
    const cleanPath = (req.url || '/').split('?')[0] || '/';
    const rel = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
    const filePath = path.join(uiDistDir, rel);
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath);
    const mime =
      ext === '.html'
        ? 'text/html; charset=utf-8'
        : ext === '.js'
          ? 'application/javascript; charset=utf-8'
          : ext === '.css'
            ? 'text/css; charset=utf-8'
            : 'application/octet-stream';
    res.writeHead(200, { 'content-type': mime });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    port,
    close: () => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}

describe('BrexCode E2E Webview + AI Engine Playwright Workflow & Performance', () => {
  it('renders React sidebar UI, streams AI response from live AI Engine, manages models & history', async () => {
    const browserExe = findBrowserExecutable();
    const uiDistDir = path.resolve(__dirname, '../../../apps/ai-sidebar-ui/dist');
    const jsPath = path.join(uiDistDir, 'webview.js');
    const cssPath = path.join(uiDistDir, 'webview.css');
    expect(fs.existsSync(jsPath)).toBe(true);

    // Ensure HTML serves classic webview.js/css cleanly for standalone browser harness
    const tmpUi = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-e2e-ui-'));
    fs.copyFileSync(jsPath, path.join(tmpUi, 'webview.js'));
    if (fs.existsSync(cssPath)) fs.copyFileSync(cssPath, path.join(tmpUi, 'webview.css'));
    fs.writeFileSync(
      path.join(tmpUi, 'index.html'),
      `<!doctype html><html lang="en" class="dark"><head><meta charset="UTF-8" /><link rel="stylesheet" href="/webview.css" /><title>BrexCode AI E2E</title></head><body><div id="root"></div><script src="/webview.js"></script></body></html>`,
      'utf8'
    );

    const mockLlmFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/models')) {
        return new Response(JSON.stringify({ data: [{ id: 'e2e-coder' }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      const payload = [
        `data: ${JSON.stringify({
          choices: [{ delta: { content: '### Verified\n```ts\nexport const ok = true;\n```' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 18, completion_tokens: 11, total_tokens: 29 },
        })}\n\n`,
        'data: [DONE]\n\n',
      ].join('');
      return new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new TextEncoder().encode(payload));
            c.close();
          },
        }),
        { status: 200 }
      );
    };

    const uiServer = await startStaticUiServer(tmpUi);
    const engine = await createAiEngineServer({ port: 0, dbPath: ':memory:', fetchImpl: mockLlmFetch });
    const browser = browserExe
      ? await chromium.launch({ executablePath: browserExe, headless: true })
      : undefined;

    try {
      if (!browser) {
        // Fallback HTTP smoke if headless browser isn't installed in a minimal container
        const health = await fetch(`http://127.0.0.1:${engine.port}/health`);
        expect(health.status).toBe(200);
        return;
      }

      const page = await browser.newPage();
      const t0 = performance.now();
      await page.goto(
        `http://127.0.0.1:${uiServer.port}/?engineUrl=${encodeURIComponent(`http://127.0.0.1:${engine.port}`)}`
      );

      await page.getByText('BrexCode').first().waitFor();
      await page.getByRole('tab', { name: 'Agent' }).waitFor();
      const mountMs = performance.now() - t0;
      expect(mountMs).toBeLessThan(10_000);

      // Switch to Agent mode & open Models drawer
      await page.getByRole('tab', { name: 'Agent' }).click();
      await page.getByRole('button', { name: 'Models' }).click();
      await page.getByText('Model & Credential Manager').waitFor();
      await page.getByRole('button', { name: 'Test' }).first().click();
      await page.getByText(/Connected \(lmstudio\)/).waitFor();
      await page.getByRole('button', { name: 'Models' }).click();

      // Send prompt and verify Markdown + code block + Copy button rendered
      const textarea = page.locator('textarea');
      await textarea.fill('Explain ok flag');
      await page.getByRole('button', { name: 'Send' }).click();

      await page.getByText('export const ok = true;').waitFor();
      await page.getByRole('button', { name: 'Copy' }).first().waitFor();

      // Open History drawer and confirm persisted conversation exists
      await page.getByRole('button', { name: 'History' }).click();
      await page.getByText(/Conversations \(1\)/).waitFor();
    } finally {
      await browser?.close();
      await engine.close();
      await uiServer.close();
      fs.rmSync(tmpUi, { recursive: true, force: true });
    }
  }, 30_000);
});
