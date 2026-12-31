import { test, expect } from '@playwright/test';

const examples = [
  { type: 'hike', name: '黒斑山登山', prep: '班割を作る' },
  { type: 'ski', name: '白馬スキー・スノーボード', prep: '車割を作る' },
  { type: 'outing', name: '安曇野お出かけ', prep: '車割を作る' },
];

const stages = [
  ['new', '参加者を募る', '応募フォームを作る'],
  ['issued', '参加者を募る', '応募リンクをコピー'],
  ['recruiting', '参加者を募る', '応募者を見る'],
  ['closed', '参加者を決めて発表', '応募者を確認して参加者を決める'],
  ['confirmed', '開催前の準備', '車割を作る'],
  ['prep', '開催前の準備'],
  ['expenses', '集金と支払い', '車の費用を入力する'],
  ['collection', '集金と支払い', '集金・返金を記録する'],
  ['funding', '集金と支払い', '部費の受け取りを記録する'],
  ['payout', '集金と支払い', 'ドライバーへの支払いを記録する'],
  ['complete', '集金と支払い'],
];

for (const example of examples) {
  test(`${example.type} home guides all eleven lifecycle stages`, async ({ page }) => {
    test.setTimeout(90_000);
    const dark = example.type === 'ski';
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { async writeText(value) { window.__copiedApplicationLink = value; } },
      });
    });
    const externalRequests = [];
    page.on('request', request => {
      if (/firebaseio\.com|firebasedatabase\.app|google\.com\/forms\/|script\.google\.com/i.test(request.url())) {
        externalRequests.push(request.url());
      }
    });
    for (const [stage, phase, label] of stages) {
      await test.step(stage, async () => {
        await page.goto(`/?debugStage=${example.type}:${stage}`);
        const projectTitle = page.getByRole('heading', { level: 1, name: '企画ホーム', exact: true });
        await expect(projectTitle).toBeVisible();
        await expect(page.getByRole('banner')).toContainText(example.name);
        const next = page.getByRole('region', { name: '今できる作業' });
        const current = page.locator('[aria-current="step"]');
        await expect(current).toHaveCount(stage === 'complete' ? 0 : 1);
        if (stage !== 'complete') await expect(current).toContainText(phase);
        const button = stage === 'prep' ? example.prep : label;
        if (button) {
          const primary = next.getByRole('button', { name: button, exact: true });
          await expect(primary).toBeInViewport();
        } else {
          await expect(next.getByText('精算が完了しました', { exact: true })).toBeVisible();
        }

        if (stage === 'new') {
          await expect(page.locator('.application')).toHaveClass(dark ? /cds--g100/ : /cds--g10/);
          await expect(page.getByText('応募締切', { exact: true })).toHaveCount(0);
          await expect(page.getByText('開催日', { exact: true })).toHaveCount(0);
          expect((await projectTitle.boundingBox()).x).toBeGreaterThanOrEqual(16);
          await expect(page.getByRole('button', { name: '既に別のGoogleフォームで募集した場合はこちら' })).toBeVisible();
          const typography = await projectTitle.evaluate(element => {
            const style = getComputedStyle(element);
            return [style.fontSize, style.fontWeight, style.lineHeight, style.letterSpacing];
          });
          expect(typography.every(Boolean)).toBe(true);
          expect(parseFloat(typography[2])).toBeGreaterThan(parseFloat(typography[0]));
        }
        if (stage === 'issued') {
          await expect(next).toContainText('リンクをコピーして、らくらく連絡網で参加者を募集してください。');
          await next.getByRole('button', { name: '応募リンクをコピー', exact: true }).click();
          expect(await page.evaluate(() => window.__copiedApplicationLink)).toMatch(/^https:\/\/docs\.google\.com\/forms\//);
          await expect(page.getByText('応募リンクをコピーしました。らくらく連絡網の募集文に貼り付けてください。')).toBeVisible();
          await expect(page.locator('[aria-current="step"]')).toContainText('参加者を募る');
        }
        if (stage === 'recruiting') {
          await expect(next).toContainText(/応募 \d+件/);
          await expect(next).toContainText('参加者はまだ確定していません。');
        }
        if (stage === 'closed') {
          await expect(next).toContainText('応募締切を過ぎました');
          await expect(next).toContainText('最後の回答');
        }
        if (stage === 'prep' || stage === 'expenses') {
          for (const task of ['登山計画書', '書類用の引き継ぎ']) {
            await expect(page.getByRole('region', { name: '機能' }).getByRole('button', { name: task, exact: true })).toHaveCount(example.type === 'hike' ? 1 : 0);
          }
        }
        if (stage === 'funding') await expect(next).toContainText('部費の受け取り待ち');
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      });
    }
    expect(externalRequests).toEqual([]);
  });
}

test('debug scenarios isolate and reset only the selected type', async ({ page }) => {
  const showNew = type => page.goto(`/?debugStage=${type}:new`);
  const register = async name => {
    await page.getByRole('button', { name: '既に別のGoogleフォームで募集した場合はこちら' }).click();
    const dialog = page.getByRole('dialog', { name: '参加者を登録' });
    await dialog.getByText('参加が決まった人', { exact: true }).click();
    await dialog.getByRole('textbox', { name: '回答表', exact: true }).fill(`氏名\n${name}`);
    await dialog.getByRole('button', { name: '読み取り結果を確認' }).click();
    await expect(dialog.getByText(name, { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: '参加者を登録', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  };
  const next = page.getByRole('region', { name: '今できる作業' });
  await showNew('ski');
  await register('スキー検証 参加者');
  await showNew('hike');
  await register('登山検証 参加者');
  await showNew('outing');
  await expect(next.getByRole('button', { name: '応募フォームを作る', exact: true })).toBeVisible();
  await page.getByText('デバッグ用の企画・段階を選ぶ', { exact: true }).click();
  await page.getByLabel('企画の種類', { exact: true }).selectOption('ski');
  await expect(page).toHaveURL(/debugStage=ski(?:%3A|:)new/);
  await expect(next.getByRole('button', { name: '車割を作る', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '企画作成直後に戻す', exact: true }).click();
  await expect(next.getByRole('button', { name: '応募フォームを作る', exact: true })).toBeVisible();

  await showNew('hike');
  await expect(next.getByRole('button', { name: '車割を作る', exact: true })).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('DEBUG-')))).toEqual([]);
  await page.goto('/');
  await expect(page.getByText('白馬スキー・スノーボード（デバッグ）', { exact: true })).toHaveCount(0);
  await expect(page.getByText('デバッグ用の企画・段階を選ぶ', { exact: true })).toHaveCount(0);
});

test('hike document tools show maintenance while car and settlement remain reachable', async ({ page }) => {
  for (const [label, status] of [
    ['登山計画書', '登山計画書メーカーは改修中です'],
    ['書類用の引き継ぎ', '書類用の引き継ぎは改修中です'],
  ]) {
    await page.goto('/?debugStage=hike:confirmed');
    const tools = page.getByRole('region', { name: '機能', exact: true });
    const entry = tools.getByRole('button', { name: label, exact: true });
    await expect(entry).toHaveAccessibleDescription('改修中');
    await expect(tools.getByRole('button', { name: '車割', exact: true })).toBeVisible();
    await expect(tools.getByRole('button', { name: '精算', exact: true })).toBeVisible();
    await entry.press('Enter');
    await expect(page.getByRole('heading', { name: status, exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'CSVを作成', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'CSVをプレビュー', exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
