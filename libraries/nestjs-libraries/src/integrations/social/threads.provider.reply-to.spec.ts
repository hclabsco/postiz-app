import { ThreadsProvider } from './threads.provider';

// A reply under another account's post: settings.reply_to_id is the target's Threads media ID,
// settings.reply_to_permalink the link the owner approved. Real pair (Threads API, 09/12/2026):
// GET /18136574098801091?fields=permalink -> https://www.threads.com/@anya.shura/post/DgsYiNHCD46.
// The Threads Graph API is the external boundary: global fetch is replaced by a recorder.

const TARGET_ID = '18136574098801091';
const TARGET_URL = 'https://www.threads.com/@anya.shura/post/DgsYiNHCD46';
const USER = '28926145233748810';
const TOKEN = 'token-test';
const integration = { internalId: USER, profile: 'hiimchinh' } as any;

type Call = { url: string; method: string; body: any };

function graph(permalinkOf: Record<string, string>) {
  const calls: Call[] = [];
  let next = 0;
  (global as any).fetch = jest.fn(async (url: string, options: any = {}) => {
    const method = options.method || 'GET';
    calls.push({ url, method, body: options.body });
    const path = new URL(url).pathname.replace('/v1.0/', '');
    let body: any = {};
    if (method === 'POST' && path.endsWith('/threads')) {
      body = { id: `container-${++next}` };
    } else if (method === 'GET' && permalinkOf[path]) {
      body = { id: path, permalink: permalinkOf[path] };
    } else if (method === 'GET') {
      return new Response('{"error":{"message":"not found"}}', { status: 400 });
    }
    return new Response(JSON.stringify(body), { status: 200 });
  });
  return calls;
}

function details(settings: any, media: any[] = []) {
  return [{ id: 'p1', message: 'Fond', settings, media }] as any;
}

const containers = (calls: Call[]) =>
  calls.filter((c) => c.method === 'POST' && new URL(c.url).pathname.endsWith('/threads'));

function replyToOf(call: Call) {
  if (call.body instanceof FormData) return call.body.get('reply_to_id');
  return new URL(call.url).searchParams.get('reply_to_id');
}

describe('ThreadsProvider reply under another account post', () => {
  const provider = new ThreadsProvider();

  it('a text post with a matching permalink is created as a reply to that post', async () => {
    const calls = graph({ [TARGET_ID]: TARGET_URL });
    await provider.postPending(USER, TOKEN, details({ reply_to_id: TARGET_ID, reply_to_permalink: TARGET_URL }), integration);
    const created = containers(calls);
    expect(created).toHaveLength(1);
    expect(replyToOf(created[0])).toBe(TARGET_ID);
  });

  it('a share link spelling of the same post still matches', async () => {
    const calls = graph({ [TARGET_ID]: TARGET_URL });
    await provider.postPending(
      USER, TOKEN,
      details({ reply_to_id: TARGET_ID, reply_to_permalink: 'https://www.threads.net/@anya.shura/post/DgsYiNHCD46?xmt=abc' }),
      integration
    );
    expect(replyToOf(containers(calls)[0])).toBe(TARGET_ID);
  });

  it('an id whose permalink is another post is refused and nothing is created', async () => {
    const calls = graph({ [TARGET_ID]: 'https://www.threads.com/@someone/post/AAAAAAAAAAA' });
    await expect(
      provider.postPending(USER, TOKEN, details({ reply_to_id: TARGET_ID, reply_to_permalink: TARGET_URL }), integration)
    ).rejects.toThrow(/AAAAAAAAAAA|DgsYiNHCD46/);
    expect(containers(calls)).toHaveLength(0);
  });

  it('a reply_to_id without the approved permalink is refused', async () => {
    const calls = graph({ [TARGET_ID]: TARGET_URL });
    await expect(
      provider.postPending(USER, TOKEN, details({ reply_to_id: TARGET_ID }), integration)
    ).rejects.toThrow(/reply_to_permalink/);
    expect(containers(calls)).toHaveLength(0);
  });

  it('a single image post carries the reply target', async () => {
    const calls = graph({ [TARGET_ID]: TARGET_URL });
    await provider.postPending(
      USER, TOKEN,
      details({ reply_to_id: TARGET_ID, reply_to_permalink: TARGET_URL }, [{ path: 'https://postiz.hclabs.co/uploads/a.png' }]),
      integration
    );
    expect(replyToOf(containers(calls)[0])).toBe(TARGET_ID);
  });

  it('a carousel puts the reply target on the carousel container, not on its items', async () => {
    const calls = graph({ [TARGET_ID]: TARGET_URL });
    const media = [{ path: 'https://postiz.hclabs.co/uploads/a.png' }, { path: 'https://postiz.hclabs.co/uploads/b.png' }];
    const [pending] = await provider.postPending(
      USER, TOKEN, details({ reply_to_id: TARGET_ID, reply_to_permalink: TARGET_URL }, media), integration
    );
    expect(containers(calls).map(replyToOf)).toEqual([null, null]);
    await provider.finalizePost(TOKEN, pending.pendingData as any, integration);
    const carousel = containers(calls)[2];
    expect(new URL(carousel.url).searchParams.get('media_type')).toBe('CAROUSEL');
    expect(replyToOf(carousel)).toBe(TARGET_ID);
  });

  it('a post without a reply target reads nothing and replies to nothing', async () => {
    const calls = graph({});
    await provider.postPending(USER, TOKEN, details({}), integration);
    expect(calls.filter((c) => c.method === 'GET')).toHaveLength(0);
    expect(replyToOf(containers(calls)[0])).toBeNull();
  });

  it('asks Threads for the keyword search permission a foreign reply needs', () => {
    expect(provider.scopes).toContain('threads_keyword_search');
  });
});
