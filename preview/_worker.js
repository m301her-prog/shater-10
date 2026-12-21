export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      const target = new URL(request.url);
      target.protocol = 'https:';
      target.host = 'shater-app-5ss.pages.dev';
      return fetch(new Request(target.toString(), request));
    }
    return env.ASSETS.fetch(request);
  }
};
