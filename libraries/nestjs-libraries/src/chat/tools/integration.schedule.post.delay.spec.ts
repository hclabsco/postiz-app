// The services are only constructor types here; their modules pull in the
// database and storage stack, so they are replaced by empty classes.
jest.mock('@gitroom/nestjs-libraries/database/prisma/posts/posts.service', () => ({
  PostsService: class {},
}));
jest.mock('@gitroom/nestjs-libraries/database/prisma/integrations/integration.service', () => ({
  IntegrationService: class {},
}));

import { IntegrationSchedulePostTool } from './integration.schedule.post';

// Per-comment delay through the MCP schedule tool. Unit: minutes, the same as
// value[].delay in the public API and the composer's delay picker; the post
// workflow waits `delay` minutes after the previous item before a comment.
// PostsService and IntegrationService are the database boundary: replaced by
// recorders so the test sees the exact payload handed to createPost.

const integration = {
  id: 'integration-1',
  providerIdentifier: 'threads',
} as any;

function makeTool() {
  const created: any[] = [];
  const postsService = {
    validatePosts: jest.fn(async () => [
      { valid: true, errors: true, emptyContent: false, tooLong: false, name: 'threads' },
    ]),
    createPost: jest.fn(async (_org: string, body: any) => {
      created.push(body);
      return [{ postId: 'post-1', integration: integration.id }];
    }),
  };
  const integrationService = {
    getIntegrationById: jest.fn(async () => integration),
  };
  const tool = new IntegrationSchedulePostTool(
    postsService as any,
    integrationService as any
  ).run() as any;
  return { tool, created };
}

function context() {
  const store = new Map<string, string>();
  store.set('organization', JSON.stringify({ id: 'org-1' }));
  return { requestContext: { get: (k: string) => store.get(k), set: (k: string, v: string) => store.set(k, v) } };
}

const socialPost = (postsAndComments: any[]) => ({
  socialPost: [
    {
      integrationId: integration.id,
      isPremium: false,
      date: '2026-12-12T02:00:00.000Z',
      shortLink: false,
      type: 'schedule',
      postsAndComments,
      settings: [],
    },
  ],
});

describe('integrationSchedulePostTool per-comment delay', () => {
  it('keeps each entry delay and defaults a missing one to 0', async () => {
    const { tool, created } = makeTool();
    const input = tool.inputSchema.parse(
      socialPost([
        { content: '<p>main</p>', attachments: [] },
        { content: '<p>self-reply</p>', attachments: [], delay: 30 },
        { content: '<p>second reply</p>', attachments: [] },
      ])
    );

    await tool.execute(input, context());

    expect(created).toHaveLength(1);
    expect(created[0].posts[0].value.map((v: any) => [v.content, v.delay])).toEqual([
      ['<p>main</p>', 0],
      ['<p>self-reply</p>', 30],
      ['<p>second reply</p>', 0],
    ]);
  });

  it('rejects a negative or fractional delay', () => {
    const { tool } = makeTool();
    for (const delay of [-1, 1.5]) {
      const result = tool.inputSchema.safeParse(
        socialPost([
          { content: '<p>main</p>', attachments: [] },
          { content: '<p>reply</p>', attachments: [], delay },
        ])
      );
      expect(result.success).toBe(false);
    }
  });

  it('describes the delay unit for the model', () => {
    const { tool } = makeTool();
    const entry = tool.inputSchema.shape.socialPost.element.shape.postsAndComments.element;
    expect(entry.shape.delay.description).toMatch(/minutes/i);
  });
});
