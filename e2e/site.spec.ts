import { test, expect, type Page } from '@playwright/test';

/** Collects uncaught page errors and console errors so each test can assert on a clean console. */
function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) {
      errors.push(`console: ${m.text()}`);
    }
  });
  return errors;
}

test.describe('landing page', () => {
  test('renders every section with the 0.4.0 content and a clean console', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    await expect(page).toHaveTitle(/pip-it-up/);
    await expect(page.locator('header.fixed')).toContainText('v0.4.0');

    for (const id of ['hero', 'features', 'browser-support', 'comparison', 'roadmap']) {
      await expect(page.locator(`section#${id}`), id).toBeAttached();
    }

    const features = page.locator('#features');
    await expect(features).toContainText('Electron Desktop Engine');
    await expect(features).toContainText('Fonts, Shadow DOM & Themes');
    await expect(features).toContainText('Tested in Real Browsers');
    await expect(features).toContainText('Honest Errors');
    await expect(features).toContainText('Route-Persistent PiP');

    const support = page.locator('#browser-support');
    await expect(support).toContainText('Electron PiP');
    await expect(support).toContainText('151+');
    await expect(support).toContainText('Video PiP');

    const roadmap = page.locator('#roadmap');
    await expect(roadmap).toContainText('Vue and Svelte bindings');
    await expect(roadmap).toContainText('v1.0 stable release');

    expect(errors).toEqual([]);
  });

  test('theme toggle switches and persists', async ({ page }) => {
    await page.goto('/');
    const html = page.locator('html');
    await page.locator('#theme-toggle').click();
    const first = await html.getAttribute('class');
    expect(first).toMatch(/\b(dark|light)\b/);
    await page.reload();
    await expect(html).toHaveClass(new RegExp(`\\b${first!.match(/dark|light/)![0]}\\b`));
    await page.locator('#theme-toggle').click();
    expect(await html.getAttribute('class')).not.toBe(first);
  });

  test('navbar links to docs', async ({ page }) => {
    await page.goto('/');
    await page.locator('header.fixed').getByRole('link', { name: /documentation/i }).click();
    await expect(page).toHaveURL(/\/docs/);
  });

  test('hero demo hydrates', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('astro-island[client="load"]').first()).not.toHaveAttribute('ssr', /.+/, { timeout: 10_000 });
  });
});

test.describe('docs', () => {
  test('every section opens and renders content with no errors', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/docs');
    const nav = page.locator('aside nav');
    await expect(nav).toBeVisible();
    for (const name of ['GitHub Repository', '@pip-it-up/core', '@pip-it-up/react', 'Playground']) {
      await expect(nav.getByRole('link', { name, exact: true })).toBeAttached();
    }
    const buttons = nav.getByRole('button');
    const count = await buttons.count();
    expect(count).toBeGreaterThanOrEqual(26);

    for (let i = 0; i < count; i++) {
      const btn = buttons.nth(i);
      const title = (await btn.innerText()).trim();
      await btn.click();
      await expect(page.locator('main h1'), title).toHaveText(title);
      await expect(page.locator('pre, table, p').first(), title).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test('new 0.3.0 and 0.4.0 sections exist and deep-link by hash', async ({ page }) => {
    for (const [hash, text] of [
      ['upgrading-0-4-0', 'electron/electron#39633'],
      ['electron-recipe', 'registerPipItUpWindowHandler'],
      ['upgrading-0-3-0', 'open() now rejects'],
      ['errors-reference', 'ERR_OPEN_ABORTED'],
      ['native-video-pip', 'webkitSetPresentationMode'],
      ['core-gotchas', 'Cross-origin iframes'],
      ['core-security', 'Trusted Types'],
      ['vanilla-route-persistence', 'registerTeardown'],
      ['react-gotchas', 'updateRoot'],
      ['react-errors', 'ERR_SHUTTLE_MOVE_FAILED'],
      ['create-pip-options', 'disallowReturnToOpener'],
    ] as const) {
      await page.goto(`/docs#${hash}`);
      await expect(page.locator('body'), hash).toContainText(text);
    }
  });

  test('old #upgrading link still resolves', async ({ page }) => {
    await page.goto('/docs#upgrading');
    await expect(page.locator('body')).toContainText('Upgrading to 0.2.0');
  });

  test('search finds new content and shows results', async ({ page }) => {
    await page.goto('/docs');
    await page.getByPlaceholder('Search docs...').fill('ERR_OPEN_ABORTED');
    await expect(page.locator('aside')).toContainText('Errors & Rejections');
    await page.getByPlaceholder('Search docs...').fill('zzzz-no-such-thing');
    await expect(page.locator('aside nav')).toHaveCount(0);
  });

  test('internal doc links point at real sections', async ({ page }) => {
    await page.goto('/docs#upgrading-0-3-0');
    await page.locator('a[href="#errors-reference"]').first().click();
    await expect(page.locator('body')).toContainText('PipOpenErrorCode');
  });

  test('quickstart leads to settings and upgrades live under migration guides', async ({ page }) => {
    await page.goto('/docs#quickstart');
    const next = page.getByRole('navigation', { name: 'Read next' });
    await next.getByRole('button', { name: /Next.*createPip Settings/ }).click();
    await expect(page.locator('main h1')).toHaveText('createPip Settings');
    const migrations = page.locator('aside nav > div').filter({ hasText: 'Migration Guides' });
    await expect(migrations.getByRole('button')).toHaveCount(3);
  });

  test('all article links resolve and stale slugs start at the section top', async ({ page }) => {
    await page.goto('/docs#heading-quickstart--removed-2');
    await expect(page.locator('main h1')).toHaveText('Quickstart');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    const { docsData } = await import('../src/data/docsData');
    const sections = docsData.flatMap((category) => category.sections);
    const links = sections.flatMap(({ content }) =>
      Array.from(content.matchAll(/href="#([^"]+)"/g), (match) => match[1]));
    for (const hash of new Set(links)) {
      const id = hash.replace(/^heading-/, '').split('--')[0];
      const target = sections.find((section) => section.id === id);
      expect(target, hash).toBeDefined();
      await page.goto('/docs#' + hash);
      await expect(page.locator('main h1')).toHaveText(target!.title);
      if (hash !== id) await expect(page.locator('#' + hash)).toBeInViewport();
    }
  });

  test('outline links can be shared directly', async ({ page }) => {
    await page.goto('/docs#quickstart');
    const outlineLink = page.getByRole('navigation', { name: 'On this page' })
      .getByRole('link', { name: 'Vanilla JavaScript' });
    await outlineLink.click();
    await expect(page).toHaveURL(/#heading-quickstart--vanilla-javascript$/);
    const heading = page.getByRole('heading', { name: 'Vanilla JavaScript', level: 2 });
    await expect(heading).toBeInViewport();
    await page.goBack();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await page.goForward();
    await expect(heading).toBeInViewport();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Quickstart', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Vanilla JavaScript', level: 2 })).toBeInViewport();
  });

  test('serves real HTML and searches text visible to readers', async ({ page, request }) => {
    const html = await (await request.get('/docs')).text();
    expect(html).toMatch(/<h1[^>]*>Introduction<\/h1>/);
    expect(html).toContain('id="docs-sidebar"');
    await page.goto('/docs#heading-quickstart-1');
    await expect(page.locator('main h1')).toHaveText('Quickstart');
    const search = page.getByPlaceholder('Search docs...');
    await search.fill('<PipWrapper');
    await expect(page.locator('aside')).toContainText('React Components');
    await search.fill('code-block');
    await expect(page.locator('aside')).toContainText('No results');
  });

  test('publishes the machine-readable docs index', async ({ request }) => {
    const response = await request.get('/llms.txt');
    expect(response.ok()).toBeTruthy();
    expect(response.headers()['content-type']).toContain('text/plain');
    const index = await response.text();
    expect(index).toContain('https://pip-it-up.vercel.app/docs#quickstart');
    expect(index).toContain('https://pip-it-up.vercel.app/llms-full.txt');
    const full = await (await request.get('/llms-full.txt')).text();
    expect(full).toContain('<PipTrigger');
    expect(full).toContain('pip-instance-N');
    expect(full).toContain('## Migration Guides');
    expect(full).not.toMatch(/class="text-|&lt;|&gt;|&amp;|<td>|<dd>/);
    expect(full).toContain('#### Vanilla JavaScript');
  });

  test('code blocks get copy buttons', async ({ page }) => {
    await page.goto('/docs#quickstart');
    const snippet = page.locator('.docs-snippet').first();
    await expect(snippet.getByRole('button', { name: 'Copy code' })).toBeVisible();
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await snippet.getByRole('button', { name: 'Copy code' }).click();
    await expect(snippet.getByRole('button', { name: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('npm install @pip-it-up/react');
  });
});
