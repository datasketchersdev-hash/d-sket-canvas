import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';

const api = '/api/v1';

function syntheticAccount() {
  const id = randomUUID();
  return {
    name: 'Self-host smoke test',
    email: `smoke-${id}@example.test`,
    password: `Canvas7-${randomUUID()}`,
  };
}

async function register(request: APIRequestContext) {
  const account = syntheticAccount();
  expect((await request.post(`${api}/auth/register`, { data: account })).status()).toBe(201);
  const { email, password } = account;
  const login = await request.post(`${api}/auth/login`, { data: { email, password } });
  expect(login.status()).toBe(200);
  return { authorization: `Bearer ${(await login.json()).accessToken}` };
}

test('serves the public landing page and its share image', async ({ page, request }) => {
  expect((await page.goto('/'))?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(ogImage).toBeTruthy();
  expect(new URL(ogImage ?? 'http://localhost/').pathname).toBe('/og-image-v2.jpg');
  const artwork = await request.get('/og-image-v2.jpg');
  expect(artwork.status()).toBe(200);
  expect(artwork.headers()['content-type']).toContain('image/jpeg');
});

test('self-host signup, editing and read-only sharing', async ({ request }) => {
  const headers = await register(request);
  const outsider = await register(request);
  const name = `Example canvas ${randomUUID()}`;
  const created = await request.post(`${api}/canvas`, { headers, data: { name } });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  const canvas = `${api}/canvas/${id}`;

  try {
    expect((await request.patch(canvas, { headers, data: { name: name + ' edited' } })).ok()).toBe(true);
    expect((await (await request.get(canvas, { headers })).json()).name).toBe(name + ' edited');
    expect([403, 404]).toContain((await request.get(canvas, { headers: outsider })).status());
    expect([403, 404]).toContain((await request.patch(canvas, {
      headers: outsider,
      data: { name: 'Unauthorized edit' },
    })).status());

    const share = await request.post(`${canvas}/share-links`, { headers, data: { role: 'viewer' } });
    expect(share.status()).toBe(201);
    const { link } = await share.json();
    const publicShare = await request.post(`${api}/share/${link.token}`);
    expect(publicShare.ok()).toBe(true);
    expect(await publicShare.json()).toMatchObject({
      requiresPassword: false,
      role: 'viewer',
      canvas: { id, name: name + ' edited' },
    });
    const publicPreview = await request.get(`${api}/shared/${link.token}`);
    expect(publicPreview.status()).toBe(200);
    expect(publicPreview.headers()['x-robots-tag']).toContain('noindex');
    expect(publicPreview.headers()['cache-control']).toContain('no-store');
    expect(await publicPreview.text()).toContain(name + ' edited');

    const protectedShare = await request.post(`${canvas}/share-links`, {
      headers,
      data: { role: 'viewer', password: randomUUID() },
    });
    expect(protectedShare.status()).toBe(201);
    const { link: protectedLink } = await protectedShare.json();
    const challenge = await request.post(`${api}/share/${protectedLink.token}`);
    expect(challenge.ok()).toBe(true);
    expect(await challenge.json()).toEqual({ requiresPassword: true, role: 'viewer' });
    const protectedPreview = await request.get(`${api}/shared/${protectedLink.token}`);
    expect(protectedPreview.status()).toBe(404);
    expect(await protectedPreview.text()).not.toContain(name);

    const sitemap = await request.get(`${api}/sitemap.xml`);
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).not.toContain(link.token);

    expect((await request.delete(`${canvas}/share-links/${link.id}`, { headers })).status()).toBe(204);
    expect([403, 404, 410]).toContain((await request.post(`${api}/share/${link.token}`)).status());
  } finally {
    expect((await request.delete(canvas, { headers })).ok()).toBe(true);
  }
});
