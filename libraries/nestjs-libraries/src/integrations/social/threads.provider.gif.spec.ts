import { ThreadsProvider } from './threads.provider';

// A GIF on a text post or reply: settings.gif_id is a GIPHY id. Threads takes it as
// gif_attachment={"gif_id":"<id>","provider":"GIPHY"} on text-only containers
// (developers.facebook.com/documentation/threads/posts, "GIFs", read 13/12/2026).
// The Threads Graph API is the external boundary: global fetch is replaced by a recorder.

const TARGET_ID = '18136574098801091';
const TARGET_URL = 'https://www.threads.com/@anya.shura/post/DgsYiNHCD46';
const USER = '28926145233748810';
const TOKEN = 'token-test';
const GIF = 'xT9IgzoKnwFNmISR8I';
const integration = { internalId: USER, profile: 'hiimchinh' } as any;

type Call = { url: string; method: string; body: any };

function graph() {
  const calls: Call[] = [];
  let next = 0;
  (global as any).fetch = jest.fn(async (url: string, options: any = {}) => {
    const method = options.method || 'GET';
    calls.push({ url, method, body: options.body });
    const path = new URL(url).pathname.replace('/v1.0/', '');
    let body: any = {};
    if (method === 'POST' && path.endsWith('/threads')) {
      body = { id: `container-${++next}` };
    } else if (method === 'GET' && path === TARGET_ID) {
      body = { id: TARGET_ID, permalink: TARGET_URL };
    }
    return new Response(JSON.stringify(body), { status: 200 });
  });
  return calls;
}

const details = (settings: any, media: any[] = []) =>
  [{ id: 'p1', message: 'Tinder nhưng cho ảnh trùng', settings, media }] as any;

const containers = (calls: Call[]) =>
  calls.filter((c) => c.method === 'POST' && new URL(c.url).pathname.endsWith('/threads'));

const gifOf = (call: Call) =>
  call.body instanceof FormData ? call.body.get('gif_attachment') : new URL(call.url).searchParams.get('gif_attachment');

describe('ThreadsProvider GIF attachment', () => {
  const provider = new ThreadsProvider();

  it('a text post carries the GIPHY gif as gif_attachment', async () => {
    const calls = graph();
    await provider.postPending(USER, TOKEN, details({ gif_id: GIF }), integration);
    const [created] = containers(calls);
    expect(JSON.parse(gifOf(created) as string)).toEqual({ gif_id: GIF, provider: 'GIPHY' });
  });

  it('a reply under another account post carries both the gif and the reply target', async () => {
    const calls = graph();
    await provider.postPending(
      USER, TOKEN, details({ gif_id: GIF, reply_to_id: TARGET_ID, reply_to_permalink: TARGET_URL }), integration
    );
    const [created] = containers(calls);
    expect(created.body.get('reply_to_id')).toBe(TARGET_ID);
    expect(JSON.parse(gifOf(created) as string)).toEqual({ gif_id: GIF, provider: 'GIPHY' });
  });

  it('a gif with an image is refused before any container exists, since Threads takes GIFs only on text posts', async () => {
    const calls = graph();
    await expect(
      provider.postPending(USER, TOKEN, details({ gif_id: GIF }, [{ path: 'https://postiz.hclabs.co/uploads/a.png' }]), integration)
    ).rejects.toThrow(/gif/i);
    expect(containers(calls)).toHaveLength(0);
  });

  it('a post without gif_id sends no gif_attachment', async () => {
    const calls = graph();
    await provider.postPending(USER, TOKEN, details({}), integration);
    expect(gifOf(containers(calls)[0])).toBeNull();
  });
});
