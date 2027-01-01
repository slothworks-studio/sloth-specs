export interface AssetsBinding {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface WorkerEnv {
  ASSETS: AssetsBinding;
}

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

const REVALIDATE_PATHS = new Set([
  '/',
  '/index.html',
  '/sw.js',
  '/registerSW.js',
  '/manifest.webmanifest',
  '/downloads/sloth-specs.html',
]);

const SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ['X-Content-Type-Options', 'nosniff'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
  ['X-Frame-Options', 'SAMEORIGIN'],
  ['Permissions-Policy', 'camera=(), microphone=(), geolocation=()'],
];

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.protocol === 'http:' && !LOCAL_HOSTNAMES.has(url.hostname)) {
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }

    const assetRequest =
      url.pathname === '/'
        ? new Request(new URL(`/index.html${url.search}`, url.origin), request)
        : request;

    const assetResponse = await env.ASSETS.fetch(assetRequest);
    const headers = new Headers(assetResponse.headers);

    for (const [name, value] of SECURITY_HEADERS) {
      headers.set(name, value);
    }

    if (REVALIDATE_PATHS.has(url.pathname)) {
      headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
    } else if (url.pathname.startsWith('/schema/')) {
      headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
      headers.set('Access-Control-Allow-Origin', '*');
    } else if (url.pathname.startsWith('/assets/')) {
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    }

    if (assetResponse.ok && url.pathname.startsWith('/schema/')) {
      const contentType = headers.get('Content-Type')?.trim().toLowerCase() ?? '';
      if (!contentType || contentType.startsWith('application/octet-stream')) {
        headers.set('Content-Type', 'application/schema+json; charset=utf-8');
      }
    }

    if (assetResponse.ok && url.pathname === '/downloads/sloth-specs.html') {
      headers.set('Content-Disposition', 'attachment; filename="sloth-specs.html"');
    }

    if (assetResponse.ok && url.pathname === '/manifest.webmanifest') {
      const contentType = headers.get('Content-Type')?.trim().toLowerCase() ?? '';
      if (!contentType || contentType.startsWith('application/octet-stream')) {
        headers.set('Content-Type', 'application/manifest+json; charset=utf-8');
      }
    }

    const isNullBodyStatus =
      assetResponse.status === 204 ||
      assetResponse.status === 205 ||
      assetResponse.status === 304 ||
      request.method === 'HEAD';

    return new Response(isNullBodyStatus ? null : assetResponse.body, {
      status: assetResponse.status,
      statusText: assetResponse.statusText,
      headers,
    });
  },
};
