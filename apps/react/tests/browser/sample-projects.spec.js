import { test, expect } from '@playwright/test';

test('sample project links open in separate tabs without changing the source room', async ({ page, context }) => {
  const roomId = 'SAMPLE-PROJECTS-SOURCE';
  const storageKey = `sanpo-react:v1:${roomId}:room`;
  await context.route('https://mutoshiki.github.io/circle-kikaku-tools/**', route => route.fulfill({
    status: 200, contentType: 'text/html', body: '<title>Local ordinary room fixture</title>',
  }));
  await page.setViewportSize({ width: 390, height: 667 });
  await page.goto(`/?room=${roomId}&view=participants`);
  const sourceUrl = page.url();
  const sourceSnapshot = await page.evaluate(key => localStorage.getItem(key), storageKey);
  await page.getByRole('button', { name: 'その他の操作', exact: true }).click();
  await page.getByRole('menuitem', { name: 'サンプル企画', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'サンプル企画', exact: true });
  await expect(dialog.getByText('参加者名と費用は架空です。見本は別タブで開き、変更はほかの端末にも反映されます。')).toBeVisible();
  const links = dialog.getByRole('link', { name: /の見本を開く（別タブ）/ });
  await expect(links).toHaveCount(2);
  await expect(links.nth(0)).toBeFocused();
  const destinations = await links.evaluateAll(nodes => nodes.map(node => ({
    href: node.href,
    target: node.target,
    rel: node.rel,
  })));
  expect(destinations.map(({ href }) => new URL(href).searchParams.get('room'))).toEqual(['E2D46028', 'FBC8FADC']);
  expect(destinations.map(({ href }) => new URL(href).searchParams.get('view'))).toEqual(['participants', 'participants']);
  expect(destinations.every(({ target, rel }) => target === '_blank' && rel.includes('noopener') && rel.includes('noreferrer'))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (test.info().project.name.startsWith('chromium')) {
    await links.nth(0).focus();
    await page.keyboard.press('Tab');
    await expect(links.nth(1)).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(links.nth(0)).toBeFocused();
  } else {
    // In this WebKit automation profile, sequential Tab skipped anchors.
    // Verify both anchors still take keyboard focus and activate their new tabs.
    for (let index = 0; index < 2; index += 1) {
      await links.nth(index).focus();
      await expect(links.nth(index)).toBeFocused();
      const popupPromise = page.waitForEvent('popup');
      await page.keyboard.press('Enter');
      const popup = await popupPromise;
      await expect.poll(() => popup.url()).toContain(`room=${index === 0 ? 'E2D46028' : 'FBC8FADC'}`);
      await popup.close();
    }
  }

  for (let index = 0; index < 2; index += 1) {
    const popupPromise = page.waitForEvent('popup');
    await links.nth(index).click();
    const popup = await popupPromise;
    await expect.poll(() => popup.url()).toContain(`room=${index === 0 ? 'E2D46028' : 'FBC8FADC'}`);
    await expect(popup).toHaveTitle('Local ordinary room fixture');
    expect(await page.url()).toBe(sourceUrl);
    expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(sourceSnapshot);
    await popup.close();
  }

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'その他の操作', exact: true })).toBeFocused();
  expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(sourceSnapshot);
  for (const viewport of [{ width: 390, height: 667 }, { width: 1280, height: 900 }]) {
    await page.setViewportSize(viewport);
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      await page.getByRole('button', { name: 'その他の操作', exact: true }).click();
      await page.getByRole('menuitem', { name: 'サンプル企画', exact: true }).click();
      const visibleDialog = page.getByRole('dialog', { name: 'サンプル企画', exact: true });
      await visibleDialog.getByRole('link', { name: '手動登録の見本を開く（別タブ）' }).scrollIntoViewIfNeeded();
      await expect(visibleDialog.getByRole('link', { name: '手動登録の見本を開く（別タブ）' })).toBeVisible();
      const typography = await visibleDialog.evaluate(node => {
        const heading = getComputedStyle(node.querySelector('.sample-project h3'));
        const body = getComputedStyle(node.querySelector('.sample-projects > p'));
        return { heading: [heading.fontSize, heading.fontWeight, heading.lineHeight, heading.letterSpacing], body: [body.fontSize, body.fontWeight, body.lineHeight, body.letterSpacing] };
      });
      expect(typography.heading.slice(0, 2)).toEqual(['14px', '600']);
      expect(Number.parseFloat(typography.heading[2])).toBeCloseTo(18, 2);
      expect(typography.heading[3]).toBe('0.16px');
      expect(typography.body.slice(0, 2)).toEqual(['14px', '400']);
      expect(Number.parseFloat(typography.body[2])).toBeCloseTo(20, 2);
      expect(typography.body[3]).toBe('0.16px');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await visibleDialog.getByRole('button', { name: '閉じる', exact: true }).last().click();
      await expect(visibleDialog).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'その他の操作', exact: true })).toBeFocused();
    }
  }
});
