import { ThreadsProvider } from './threads.provider';

// Keyword and topic tag search. The Threads Graph API is the external boundary:
// global fetch is replaced by a recorder that answers with the example response
// of Meta's docs (https://developers.facebook.com/documentation/threads/keyword-search).

const TOKEN = 'token-test';

const documentedItem = {
  id: '1234567890',
  text: 'first thread',
  media_type: 'TEXT_POST',
  permalink: 'https://www.threads.com/@<USER>/post/abcdefg',
  timestamp: '2023-10-17T05:42:03+0000',
  username: '<USER>',
  has_replies: false,
  is_quote_post: false,
  is_reply: false,
};

function graph(data: any[] = [documentedItem]) {
  const calls: string[] = [];
  (global as any).fetch = jest.fn(async (url: string) => {
    calls.push(url);
    return new Response(JSON.stringify({ data }), { status: 200 });
  });
  return calls;
}

describe('ThreadsProvider searchPosts', () => {
  const provider = new ThreadsProvider();

  it('returns the id, text, permalink, username and timestamp of each result', async () => {
    graph();
    const results = await provider.searchPosts(TOKEN, {
      q: 'first',
      mode: 'KEYWORD',
      type: 'TOP',
    });
    expect(results).toEqual([
      {
        id: '1234567890',
        text: 'first thread',
        permalink: 'https://www.threads.com/@<USER>/post/abcdefg',
        username: '<USER>',
        timestamp: '2023-10-17T05:42:03+0000',
      },
    ]);
  });

  it('asks keyword_search for the query, mode, type, fields and 25 results', async () => {
    const calls = graph();
    await provider.searchPosts(TOKEN, { q: 'thiết kế web', mode: 'TAG', type: 'RECENT' });
    expect(calls).toHaveLength(1);
    const url = new URL(calls[0]);
    expect(url.host).toBe('graph.threads.net');
    expect(url.pathname).toBe('/v1.0/keyword_search');
    expect(url.searchParams.get('q')).toBe('thiết kế web');
    expect(url.searchParams.get('search_mode')).toBe('TAG');
    expect(url.searchParams.get('search_type')).toBe('RECENT');
    expect(url.searchParams.get('fields')).toBe('id,text,permalink,username,timestamp');
    expect(url.searchParams.get('limit')).toBe('25');
    expect(url.searchParams.get('access_token')).toBe(TOKEN);
  });

  it('an empty answer is an empty list', async () => {
    graph([]);
    await expect(
      provider.searchPosts(TOKEN, { q: 'nothing', mode: 'KEYWORD', type: 'TOP' })
    ).resolves.toEqual([]);
  });

  it.each(['', '   '])('refuses the query %p without calling Threads', async (q) => {
    const calls = graph();
    await expect(
      provider.searchPosts(TOKEN, { q, mode: 'KEYWORD', type: 'TOP' })
    ).rejects.toThrow(/search query is empty/);
    expect(calls).toHaveLength(0);
  });
});
