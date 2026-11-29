export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/manifest/')) {
      const manifestUrl = new URL(url.pathname, env.API_URL);
      const response = await fetch(manifestUrl, {
        method: request.method,
        headers: { Accept: 'application/manifest+json' }
      });
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', 'no-store');
      headers.set('Content-Type', 'application/manifest+json; charset=utf-8');
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers
      });
    }

    return env.ASSETS.fetch(request);
  }
};
