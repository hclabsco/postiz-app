import { LinkedinProvider } from './linkedin.provider';

// The personal LinkedIn channel shares the "Colliedesk Publisher" app (264633271) with the page
// channel. The app holds only the Community Management API, which LinkedIn does not allow next to
// "Sign In with LinkedIn using OpenID Connect": `openid`/`profile` are not grantable and
// /v2/userinfo answers 403. Scopes read from the app's Auth tab on 11/12/2026:
const GRANTED =
  'r_member_postAnalytics,r_organization_followers,r_organization_social,rw_organization_admin,' +
  'r_organization_social_feed,w_member_social,r_member_profileAnalytics,w_organization_social,' +
  'r_basicprofile,w_organization_social_feed,w_member_social_feed,r_1st_connections_size';

// LinkedIn's API is the external boundary: global fetch is replaced by a recorder.
type Call = { url: string; method: string };

function linkedin() {
  const calls: Call[] = [];
  (global as any).fetch = jest.fn(async (url: string, options: any = {}) => {
    const method = options.method || 'GET';
    calls.push({ url, method });
    const path = new URL(url).pathname;
    if (path === '/oauth/v2/accessToken') {
      return Response.json({
        access_token: 'token-new',
        expires_in: 5184000,
        refresh_token: 'refresh-new',
        scope: GRANTED,
      });
    }
    if (path === '/v2/userinfo') {
      return Response.json(
        { status: 403, serviceErrorCode: 100, message: 'Not enough permissions to access: userinfo.GET.NO_VERSION' },
        { status: 403 }
      );
    }
    if (path === '/v2/me') {
      return Response.json({
        id: 'aB3xYz09Qk',
        localizedFirstName: 'Chính',
        localizedLastName: 'Hoàng',
        vanityName: 'chinh-hoang',
      });
    }
    return Response.json({}, { status: 404 });
  });
  return calls;
}

describe('LinkedinProvider (personal) on a Community Management API app', () => {
  const provider = new LinkedinProvider();

  beforeEach(() => {
    process.env.LINKEDIN_CLIENT_ID = 'client-test';
    process.env.LINKEDIN_CLIENT_SECRET = 'secret-test';
    process.env.FRONTEND_URL = 'https://postiz.hclabs.co';
  });

  it('asks only for scopes the app grants', async () => {
    const { url } = await provider.generateAuthUrl();
    const asked = new URL(url).searchParams.get('scope')!.split(' ');
    expect(asked.sort()).toEqual(
      ['r_basicprofile', 'r_organization_social', 'rw_organization_admin', 'w_member_social', 'w_organization_social'].sort()
    );
  });

  it('connects the member from /v2/me', async () => {
    const calls = linkedin();
    const result = await provider.authenticate({ code: 'code-1', codeVerifier: 'v' });
    expect(result).toMatchObject({
      id: 'aB3xYz09Qk',
      accessToken: 'token-new',
      refreshToken: 'refresh-new',
      name: 'Chính Hoàng',
      username: 'chinh-hoang',
    });
    expect(calls.some((c) => c.url.includes('/v2/userinfo'))).toBe(false);
  });

  it('refreshes the token without /v2/userinfo', async () => {
    const calls = linkedin();
    const result = await provider.refreshToken('refresh-old');
    expect(result).toMatchObject({
      id: 'aB3xYz09Qk',
      accessToken: 'token-new',
      refreshToken: 'refresh-new',
      name: 'Chính Hoàng',
      username: 'chinh-hoang',
    });
    expect(calls.some((c) => c.url.includes('/v2/userinfo'))).toBe(false);
  });
});
