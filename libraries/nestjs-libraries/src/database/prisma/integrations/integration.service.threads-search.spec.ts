// integration.manager imports every provider, some of them ESM-only packages jest
// cannot load; file-type is ESM-only too (upload storage). The manager is
// replaced by a lookup over real providers, the services are not under test.
jest.mock('file-type', () => ({}));
jest.mock('@gitroom/nestjs-libraries/integrations/integration.manager', () => ({
  IntegrationManager: class {},
}));

import { HttpException } from '@nestjs/common';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { ThreadsProvider } from '@gitroom/nestjs-libraries/integrations/social/threads.provider';
import { LinkedinProvider } from '@gitroom/nestjs-libraries/integrations/social/linkedin.provider';

// Search of public Threads posts for a channel of the caller's organization.
// The Threads Graph API is the external boundary: global fetch answers with the
// example response of Meta's docs
// (https://developers.facebook.com/documentation/threads/keyword-search).

const ORG = 'org-hclabs';
const OTHER_ORG = 'org-other';

const rows = [
  { id: 'threads-1', organizationId: ORG, providerIdentifier: 'threads', token: 'token-threads' },
  { id: 'linkedin-1', organizationId: ORG, providerIdentifier: 'linkedin', token: 'token-linkedin' },
  { id: 'threads-other', organizationId: OTHER_ORG, providerIdentifier: 'threads', token: 'token-other' },
];

// The repository scopes by organization in its Prisma query; this one does the
// same over rows in memory. It has no write method: a write would throw.
const repository = {
  getIntegrationById: async (org: string, id: string) =>
    rows.find((r) => r.organizationId === org && r.id === id) || null,
};

const providers: Record<string, any> = {
  threads: new ThreadsProvider(),
  linkedin: new LinkedinProvider(),
};
const manager = { getSocialIntegration: (identifier: string) => providers[identifier] };

function graph() {
  const calls: string[] = [];
  (global as any).fetch = jest.fn(async (url: string) => {
    calls.push(url);
    return new Response(
      JSON.stringify({
        data: [
          {
            id: '1234567890',
            text: 'first thread',
            media_type: 'TEXT_POST',
            permalink: 'https://www.threads.com/@<USER>/post/abcdefg',
            timestamp: '2023-10-17T05:42:03+0000',
            username: '<USER>',
            has_replies: false,
            is_quote_post: false,
            is_reply: false,
          },
        ],
      }),
      { status: 200 }
    );
  });
  return calls;
}

async function statusOf(promise: Promise<any>) {
  try {
    await promise;
  } catch (err) {
    if (err instanceof HttpException) return err.getStatus();
    throw err;
  }
  throw new Error('expected a refusal');
}

describe('IntegrationService searchPosts', () => {
  const service = new IntegrationService(
    repository as any,
    undefined as any,
    manager as any,
    undefined as any,
    undefined as any,
    undefined as any,
    undefined as any
  );

  it("returns the search results of a Threads channel of the caller's organization", async () => {
    const calls = graph();
    const results = await service.searchPosts(ORG, 'threads-1', {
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
    expect(new URL(calls[0]).searchParams.get('access_token')).toBe('token-threads');
  });

  it("another organization's channel is not found and Threads is not called", async () => {
    const calls = graph();
    expect(
      await statusOf(service.searchPosts(ORG, 'threads-other', { q: 'first', mode: 'KEYWORD', type: 'TOP' }))
    ).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it('a channel whose provider has no post search is a bad request', async () => {
    const calls = graph();
    expect(
      await statusOf(service.searchPosts(ORG, 'linkedin-1', { q: 'first', mode: 'KEYWORD', type: 'TOP' }))
    ).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('an empty query is a bad request and Threads is not called', async () => {
    const calls = graph();
    expect(
      await statusOf(service.searchPosts(ORG, 'threads-1', { q: '  ', mode: 'KEYWORD', type: 'TOP' }))
    ).toBe(400);
    expect(calls).toHaveLength(0);
  });
});
