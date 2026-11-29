export default {
  async fetch() {
    return new Response('worker-ok', {
      headers: {
        'content-type': 'text/plain',
        'access-control-allow-origin': '*',
      },
    });
  },
};
