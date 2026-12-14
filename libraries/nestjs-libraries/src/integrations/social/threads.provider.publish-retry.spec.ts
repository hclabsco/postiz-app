import { ThreadsProvider } from './threads.provider';

// threads_publish can answer HTTP 500 with Meta error code 1 ("API Unknown: possibly a temporary
// issue due to downtime, wait and retry", developers.facebook.com/docs/graph-api/guides/error-handling).
// Real case 14/12/2026 05:00Z: container 17982100833174785 was FINISHED, threads_publish failed 4 times
// in 22 s with the body below, and the post went to ERROR although the container stayed publishable.
// Real container states read 15/12/2026: a published post's container (17982080616174785) reads
// PUBLISHED, the failed one reads FINISHED. The Threads Graph API is the external boundary: global
// fetch is replaced by a recorder; the in-request backoff timer is skipped.

jest.mock('@gitroom/helpers/utils/timer', () => ({ timer: () => Promise.resolve() }));

const USER = '28926145233748810';
const TOKEN = 'token-test';
const CONTAINER = '17982100833174785';
const PUBLISHED_ID = '18482841829189516';
const integration = { internalId: USER, profile: 'hiimchinh' } as any;

const CODE_1 =
  '{"error":{"message":"An unknown error has occurred.","type":"OAuthException","code":1,"fbtrace_id":"ADr9hSVsJaSn99OE7uceizl"}}';
const CODE_100 =
  '{"error":{"message":"Invalid parameter","type":"OAuthException","code":100,"fbtrace_id":"A1"}}';

type Call = { url: string; method: string };

function graph(opts: { publish: Array<{ status: number; body: string }>; containerStatus?: string }) {
  const calls: Call[] = [];
  const publish = [...opts.publish];
  (global as any).fetch = jest.fn(async (url: string, options: any = {}) => {
    const method = options.method || 'GET';
    calls.push({ url, method });
    const path = new URL(url).pathname.replace('/v1.0/', '');
    if (method === 'POST' && path.endsWith('/threads_publish')) {
      const next = publish.length > 1 ? publish.shift()! : publish[0];
      return new Response(next.body, { status: next.status });
    }
    if (method === 'GET' && path === CONTAINER) {
      return new Response(JSON.stringify({ id: CONTAINER, status: opts.containerStatus }), { status: 200 });
    }
    if (method === 'GET' && path === PUBLISHED_ID) {
      return new Response(
        JSON.stringify({ id: PUBLISHED_ID, permalink: 'https://www.threads.com/@hiimchinh/post/Dg6VN9KCGva' }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 200 });
  });
  return calls;
}

const publishes = (calls: Call[]) => calls.filter((c) => c.url.includes('/threads_publish'));
const MIN = 60_000;

describe('ThreadsProvider publish retry on a temporary Meta error', () => {
  const provider = new ThreadsProvider();
  const container = { step: 'container' as const, containerId: CONTAINER };

  afterEach(() => jest.useRealTimers());

  it('code 1 on threads_publish waits 2 minutes instead of failing the post', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-14T05:00:28Z'), doNotFake: ['setTimeout'] });
    graph({ publish: [{ status: 500, body: CODE_1 }] });

    const result = await provider.finalizePost(TOKEN, container, integration);

    expect(result.status).toBe('pending');
    expect(result.pendingData).toMatchObject({
      step: 'container',
      containerId: CONTAINER,
      publishRetries: 1,
      retryAt: Date.parse('2026-12-14T05:02:28Z'),
    });
  });

  it('the check stays pending before retryAt and calls no Threads endpoint', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-14T05:01:00Z'), doNotFake: ['setTimeout'] });
    const calls = graph({ publish: [], containerStatus: 'FINISHED' });
    const pendingData = { ...container, publishRetries: 1, retryAt: Date.parse('2026-12-14T05:02:28Z') };

    const result = await provider.checkPostStatus(TOKEN, pendingData, integration);

    expect(result).toEqual({ status: 'pending', pendingData });
    expect(calls).toHaveLength(0);
  });

  it('after retryAt a PUBLISHED container completes without a second publish', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-14T05:03:00Z'), doNotFake: ['setTimeout'] });
    const calls = graph({ publish: [], containerStatus: 'PUBLISHED' });
    const pendingData = { ...container, publishRetries: 1, retryAt: Date.parse('2026-12-14T05:02:28Z') };

    const result = await provider.checkPostStatus(TOKEN, pendingData, integration);

    expect(result.status).toBe('completed');
    expect(publishes(calls)).toHaveLength(0);
  });

  it('after retryAt a FINISHED container is ready, and the next publish completes', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-14T05:03:00Z'), doNotFake: ['setTimeout'] });
    const calls = graph({
      publish: [{ status: 200, body: JSON.stringify({ id: PUBLISHED_ID }) }],
      containerStatus: 'FINISHED',
    });
    const pendingData = { ...container, publishRetries: 1, retryAt: Date.parse('2026-12-14T05:02:28Z') };

    const check = await provider.checkPostStatus(TOKEN, pendingData, integration);
    expect(check.status).toBe('ready');
    const result = await provider.finalizePost(TOKEN, check.pendingData, integration);

    expect(result).toMatchObject({ status: 'completed', postId: PUBLISHED_ID });
    expect(publishes(calls)).toHaveLength(1);
  });

  it('the second and third code 1 wait 5 and 10 minutes', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-14T05:03:00Z'), doNotFake: ['setTimeout'] });
    graph({ publish: [{ status: 500, body: CODE_1 }] });

    const second = await provider.finalizePost(TOKEN, { ...container, publishRetries: 1 }, integration);
    const third = await provider.finalizePost(TOKEN, { ...container, publishRetries: 2 }, integration);

    expect(second.pendingData).toMatchObject({ publishRetries: 2, retryAt: Date.parse('2026-12-14T05:08:00Z') });
    expect(third.pendingData).toMatchObject({ publishRetries: 3, retryAt: Date.parse('2026-12-14T05:13:00Z') });
  });

  it('code 1 after three waits fails the post with a clear message', async () => {
    graph({ publish: [{ status: 500, body: CODE_1 }] });

    await expect(
      provider.finalizePost(TOKEN, { ...container, publishRetries: 3 }, integration)
    ).rejects.toMatchObject({ type: 'bad_body', message: expect.stringMatching(/temporary error/) });
  });

  it('a non-temporary error still fails the post at once', async () => {
    const calls = graph({ publish: [{ status: 400, body: CODE_100 }] });

    await expect(provider.finalizePost(TOKEN, container, integration)).rejects.toMatchObject({
      type: 'bad_body',
    });
    expect(publishes(calls)).toHaveLength(1);
  });
});
