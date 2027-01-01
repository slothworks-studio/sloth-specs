import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import worker, { type WorkerEnv } from '../cloudflare/worker';

function makeEnv(
  handler: (request: Request) => Response = () =>
    new Response('ok', { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }),
) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(input, init);
    return handler(req);
  });
  return {
    env: { ASSETS: { fetch: fetchMock } } satisfies WorkerEnv,
    fetchMock,
  };
}

function expectSecurityHeaders(res: Response) {
  expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(res.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
  expect(res.headers.get('X-Frame-Options')).toBe('SAMEORIGIN');
  expect(res.headers.get('Permissions-Policy')).toBe('camera=(), microphone=(), geolocation=()');
  expect(res.headers.get('Content-Security-Policy')).toBeNull();
}

describe('cloudflare/worker', () => {
  it('redirects HTTP requests on non-local hosts to HTTPS with 301', async () => {
    const { env, fetchMock } = makeEnv();

    const rootRes = await worker.fetch(new Request('http://specs.slothworks.studio/'), env);
    expect(rootRes.status).toBe(301);
    expect(rootRes.headers.get('Location')).toBe('https://specs.slothworks.studio/');

    const dlRes = await worker.fetch(
      new Request('http://specs.slothworks.studio/downloads/sloth-specs.html?x=1'),
      env,
    );
    expect(dlRes.status).toBe(301);
    expect(dlRes.headers.get('Location')).toBe('https://specs.slothworks.studio/downloads/sloth-specs.html?x=1');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not redirect HTTP requests on localhost hosts', async () => {
    for (const host of ['localhost:8787', '127.0.0.1:8787', '[::1]:8787']) {
      const { env, fetchMock } = makeEnv(
        () => new Response('<html><title>Sloth Specs</title></html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
      );
      const res = await worker.fetch(new Request(`http://${host}/`), env);
      expect(res.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expectSecurityHeaders(res);
      expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    }
  });

  it('rewrites / to /index.html with revalidation and security headers and no CSP', async () => {
    const { env, fetchMock } = makeEnv(
      () => new Response('<html><title>Sloth Specs</title></html>', { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }),
    );
    const res = await worker.fetch(new Request('https://specs.slothworks.studio/?tab=overview'), env);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const forwarded = fetchMock.mock.calls[0][0] as Request;
    expect(new URL(forwarded.url).pathname).toBe('/index.html');
    expect(new URL(forwarded.url).search).toBe('?tab=overview');
    expectSecurityHeaders(res);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    expect(await res.text()).toContain('Sloth Specs');
  });

  it('sets must-revalidate headers on sw.js, registerSW.js, and manifest.webmanifest', async () => {
    for (const pathname of ['/sw.js', '/registerSW.js']) {
      const { env } = makeEnv(
        () => new Response('console.log(1);', { status: 200, headers: { 'Content-Type': 'text/javascript' } }),
      );
      const res = await worker.fetch(new Request(`https://specs.slothworks.studio${pathname}`), env);
      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
      expectSecurityHeaders(res);
    }

    const { env: manifestEnv } = makeEnv(
      () => new Response('{"name":"Sloth Specs"}', { status: 200, headers: { 'Content-Type': 'application/octet-stream' } }),
    );
    const manifestRes = await worker.fetch(
      new Request('https://specs.slothworks.studio/manifest.webmanifest'),
      manifestEnv,
    );
    expect(manifestRes.status).toBe(200);
    expect(manifestRes.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    expect(manifestRes.headers.get('Content-Type')).toBe('application/manifest+json; charset=utf-8');
    expectSecurityHeaders(manifestRes);
  });

  it('sets attachment Content-Disposition and must-revalidate on /downloads/sloth-specs.html', async () => {
    const { env } = makeEnv(
      () => new Response('<!doctype html>', { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }),
    );
    const res = await worker.fetch(
      new Request('https://specs.slothworks.studio/downloads/sloth-specs.html'),
      env,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    expect(res.headers.get('Content-Disposition')).toBe('attachment; filename="sloth-specs.html"');
    expectSecurityHeaders(res);

    const { env: notFoundEnv } = makeEnv(() => new Response('Not found', { status: 404 }));
    const missingRes = await worker.fetch(
      new Request('https://specs.slothworks.studio/downloads/sloth-specs.html'),
      notFoundEnv,
    );
    expect(missingRes.status).toBe(404);
    expect(missingRes.headers.get('Content-Disposition')).toBeNull();
  });

  it('sets immutable caching on /assets/* responses', async () => {
    const { env } = makeEnv(
      () => new Response('export default 1;', { status: 200, headers: { 'Content-Type': 'application/javascript' } }),
    );
    const res = await worker.fetch(new Request('https://specs.slothworks.studio/assets/app-123.js'), env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expectSecurityHeaders(res);
  });

  it('handles HEAD and 304 Not Modified without throwing on null bodies', async () => {
    const { env: headEnv } = makeEnv(
      () => new Response('body-ignored-on-head', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    );
    const headRes = await worker.fetch(
      new Request('https://specs.slothworks.studio/', { method: 'HEAD' }),
      headEnv,
    );
    expect(headRes.status).toBe(200);
    expect(headRes.body).toBeNull();
    expect(headRes.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');

    const { env: notModifiedEnv } = makeEnv(
      () => new Response(null, { status: 304, headers: { ETag: '"abc"' } }),
    );
    const nmRes = await worker.fetch(
      new Request('https://specs.slothworks.studio/sw.js', { headers: { 'If-None-Match': '"abc"' } }),
      notModifiedEnv,
    );
    expect(nmRes.status).toBe(304);
    expect(nmRes.body).toBeNull();
    expect(nmRes.headers.get('ETag')).toBe('"abc"');
    expect(nmRes.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
  });

  it('serves /schema/* with revalidation, CORS, and schema+json Content-Type', async () => {
    const { env } = makeEnv(
      () => new Response('{"title":"SlothSpecsProject"}', { status: 200, headers: { 'Content-Type': 'application/octet-stream' } }),
    );
    const res = await worker.fetch(new Request('https://specs.slothworks.studio/schema/v4.json'), env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Content-Type')).toBe('application/schema+json; charset=utf-8');
    expectSecurityHeaders(res);
  });

  it('keeps public/_headers in sync with the expected caching and download policy', () => {
    const headersPath = path.resolve(process.cwd(), 'public/_headers');
    const content = fs.readFileSync(headersPath, 'utf8');
    expect(content).toContain('Cache-Control: public, max-age=0, must-revalidate');
    expect(content).toContain('Content-Disposition: attachment; filename="sloth-specs.html"');
    expect(content).toContain('/schema/*');
    expect(content).toContain('Access-Control-Allow-Origin: *');
    expect(content).toContain('/assets/*');
    expect(content).toContain('Cache-Control: public, max-age=31536000, immutable');
    expect(content).not.toContain('Content-Security-Policy');
  });
});
