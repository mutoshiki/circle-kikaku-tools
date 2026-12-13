import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const fixture = JSON.parse(readFileSync(new URL('../fixtures/legacy-v4.json', import.meta.url)));
const pageErrors = new WeakMap();
const browserConsoleIssues = new WeakMap();

async function expectTextStyle(locator, { fontSize, fontWeight, lineHeight }) {
  const style = await locator.evaluate(element => {
    const computed = getComputedStyle(element);
    return [computed.fontSize, computed.fontWeight, Number.parseFloat(computed.lineHeight)];
  });
  expect(style.slice(0, 2)).toEqual([fontSize, fontWeight]);
  expect(style[2]).toBeCloseTo(lineHeight, 2);
}

async function openCarExpenseEditor(car) {
  const action = car.getByRole('button', { name: /費用を(?:入力|編集)/ });
  if (!await action.isVisible()) {
    const disclosure = car.locator('.settlement-car-toggle');
    if (await disclosure.getAttribute('aria-expanded') !== 'true') await disclosure.click();
  }
  await action.click();
}

async function startNoticeCapture(page) {
  await page.evaluate(() => {
    window.__settlementNotices = [];
    const collect = () => {
      const text = document.querySelector('.notification-region')?.textContent?.trim();
      if (text) window.__settlementNotices.push(text);
    };
    new MutationObserver(collect).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
}

async function capturedNotices(page) {
  return page.evaluate(() => window.__settlementNotices || []);
}

function contrastRatio(foreground, background) {
  const channel = value => {
    const normalized = value / 255;
    return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  };
  const luminance = color => {
    const [red, green, blue] = color.match(/[\d.]+/g).slice(0, 3).map(Number);
    return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
  };
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

test.beforeEach(async ({ page }, testInfo) => {
  const errors = [];
  const consoleIssues = [];
  pageErrors.set(page, errors);
  browserConsoleIssues.set(page, consoleIssues);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'warning' || message.type() === 'error') consoleIssues.push(`${message.type()}: ${message.text()}`); });
  const roomId = `SETTLEMENT-${testInfo.project.name}-${testInfo.retry}`;
  const initialFixture = structuredClone(fixture);
  if (testInfo.title === 'paid participant rows stay identifiable when another person recorded the collection') {
    initialFixture.settlement.paid = { '仮参加者B': true, '仮参加者C': true };
    initialFixture.settlement.paidBy = { '仮参加者B': '仮参加者A', '仮参加者C': '仮参加者A' };
  }
  if (testInfo.title === 'collection remains usable when participants have no cars') {
    initialFixture.cars = [];
    initialFixture.settlement.cars = {};
  }
  if (testInfo.title === 'settlement without cars opens vehicle setup') {
    initialFixture.cars = [];
    initialFixture.settlement.cars = {};
  }
  if (testInfo.title === 'collection progress is hidden when nobody needs to pay') {
    initialFixture.cars = [];
    initialFixture.settlement.cars = {};
    initialFixture.settlement.organizerFree = true;
    initialFixture.settlement.organizerName = '仮参加者F';
  }
  if (testInfo.title === 'settlement rows wrap long car names and format zero amount') {
    const oldName = initialFixture.cars[0].name;
    const longName = 'とても長い確認用のレンタカー車名とても長い確認用のレンタカー車名';
    initialFixture.cars[0].name = longName;
    initialFixture.settlement.cars[longName] = { ...initialFixture.settlement.cars[oldName], dist: '0', rentalType: 'times', extras: [] };
    delete initialFixture.settlement.cars[oldName];
    if (Object.hasOwn(initialFixture.settlement.driverPaid, oldName)) {
      initialFixture.settlement.driverPaid[longName] = initialFixture.settlement.driverPaid[oldName];
      delete initialFixture.settlement.driverPaid[oldName];
    }
    initialFixture.settlement.driverReward = '0';
    initialFixture.settlement.driverCollectionOffset = false;
  }
  if (testInfo.title === 'one payment category shows only its own details') {
    initialFixture.settlement.cars['仮参加者D'] = {
      ...initialFixture.settlement.cars['仮参加者D'],
      extras: [],
    };
    initialFixture.settlement.driverReward = '0';
    initialFixture.settlement.driverCollectionOffset = false;
  }
  if (testInfo.title === 'zero net payment preserves offsetting expense details') {
    initialFixture.settlement.cars['仮参加者D'] = {
      ...initialFixture.settlement.cars['仮参加者D'],
      dist: '0',
      rentalType: 'private',
      extras: [
        { id: 'zero-net-charge', name: '立替費用', amount: '100', type: 'split' },
        { id: 'zero-net-credit', name: '費用返金', amount: '100', type: 'club-minus' },
      ],
    };
    initialFixture.settlement.driverReward = '0';
    initialFixture.settlement.driverCollectionOffset = false;
  }
  if (testInfo.title === 'rounded negative zero is shown without a minus sign') {
    initialFixture.settlement.cars['仮参加者D'] = {
      ...initialFixture.settlement.cars['仮参加者D'],
      dist: '0',
      rentalType: 'private',
      extras: [{ id: 'tiny-credit', name: '少額返金', amount: '0.4', type: 'split-minus' }],
    };
    initialFixture.settlement.driverReward = '0';
    initialFixture.settlement.driverCollectionOffset = false;
  }
  if (testInfo.title === 'payment amounts fit narrow screens in both themes') {
    const oldName = initialFixture.cars[1].name;
    const longName = 'とても長い確認用のレンタカー車名とても長い確認用のレンタカー車名';
    initialFixture.cars[1].name = longName;
    initialFixture.settlement.cars[longName] = {
      ...initialFixture.settlement.cars['仮参加者D'],
      dist: '0',
      extras: [
        { id: 'wide-charge', name: 'とても長い費用名を折り返して表示するための確認用項目', amount: '12345678', type: 'split' },
        { id: 'wide-credit', name: '差し引き後の金額を負数で確認する費用名', amount: '23456789', type: 'split-minus' },
        { id: 'wide-club', name: '部費側の高額項目', amount: '12345678', type: 'club' },
      ],
    };
    delete initialFixture.settlement.cars[oldName];
    initialFixture.settlement.driverReward = '0';
    initialFixture.settlement.driverCollectionOffset = false;
  }
  if (testInfo.title === 'missing fuel settings do not show error notifications before the user opens a car') {
    initialFixture.settlement.cars['仮参加者A'] = {
      ...initialFixture.settlement.cars['仮参加者A'],
      dist: '',
      eco: '',
      price: '',
    };
  }
  if (testInfo.title === 'vehicle with no saved expense shows the unentered state') {
    initialFixture.settlement.cars['仮参加者A'] = { dist: '', eco: '', price: '', extras: [] };
    initialFixture.settlement.driverReward = '0';
    initialFixture.settlement.driverCollectionOffset = false;
    initialFixture.settlement.driverPaid = {};
  }
  if (testInfo.title === 'unentered vehicle payment can be undone without recording a new payment') {
    initialFixture.settlement.cars['仮参加者A'] = { dist: '', eco: '', price: '', extras: [] };
    initialFixture.settlement.driverReward = '0';
    initialFixture.settlement.driverCollectionOffset = false;
    initialFixture.settlement.driverPaid = { '仮参加者A': true };
  }
  if (testInfo.title === 'first expense save returns focus to the same vehicle disclosure') {
    initialFixture.settlement.cars['仮参加者A'] = { dist: '', eco: '', price: '', extras: [] };
    initialFixture.settlement.driverReward = '0';
    initialFixture.settlement.driverCollectionOffset = false;
  }
  if (testInfo.title === 'car expense candidates omit costs already on the current car') {
    initialFixture.settlement.cars['仮参加者A'].extras.push({ id: 'parking-a-shared', name: '駐車場', amount: '200', type: 'split' });
    initialFixture.settlement.cars['仮参加者D'].extras.push({ id: 'parking-d-shared', name: '駐車場', amount: '200', type: 'split' });
  }
  if (testInfo.title.startsWith('incomplete movement settings') || testInfo.title.startsWith('blank and partial movement')) {
    initialFixture.settlement.cars['仮参加者A'] = {
      ...initialFixture.settlement.cars['仮参加者A'],
      dist: '',
      eco: '',
      price: '',
    };
  }
  if (testInfo.title.startsWith('Times movement settings')) {
    initialFixture.settlement.cars['仮参加者A'] = {
      ...initialFixture.settlement.cars['仮参加者A'],
      rentalType: 'times',
      dist: '',
      eco: '',
      price: '',
    };
  }
  if (testInfo.title.startsWith('unrelated expenses save while movement cost is uncalculated')
    || testInfo.title.startsWith('expenses and collections remain usable with blank movement costs')
    || testInfo.title.startsWith('changing the per-person amount notifies after save')) {
    initialFixture.settlement.cars['仮参加者A'] = {
      ...initialFixture.settlement.cars['仮参加者A'],
      dist: '',
      eco: '',
      price: '',
    };
  }
  if (testInfo.title === 'collection uses a Carbon modal with one scrolling body, filters, copy, and excluded labels' || testInfo.title.startsWith('settlement responsive layout')) {
    initialFixture.settlement.organizerFree = true;
    initialFixture.cars[0].members.push(...Array.from({ length: 18 }, (_, index) => ({ name: `検証参加者${index + 1}`, grade: 1 })));
  }
  await page.addInitScript(({ key, value }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value)); }, {
    key: `sanpo-react:v1:${roomId}:room`, value: initialFixture,
  });
  await page.goto(`/?room=${roomId}`);
  await page.getByRole('tab', { name: '精算', exact: true }).click();
});

test.afterEach(async ({ page }) => {
  expect(browserConsoleIssues.get(page)).toEqual([]);
});

test('settings cancel/save, signed extras, collection state and reload', async ({ page }) => {
  await expect(page.locator('.settlement-car-list')).toBeVisible();
  await expect(page.getByRole('region', { name: '参加者から集金', exact: true })).toBeVisible();
  expect(await page.locator('.settlement-card').evaluateAll(cards => cards.map(card => card.classList.contains('settlement-collection-card') ? 'collection' : card.classList.contains('settlement-vehicles-card') ? 'vehicles' : 'other'))).toEqual(['collection', 'vehicles', 'other']);
  await expect(page.locator('.settlement-collection-summary')).toContainText('1人あたりの集金額');
  await expect(page.locator('.settlement-collection-summary__amount')).toHaveText(/^¥[\d,]+$/);
  await expect(page.getByRole('heading', { name: '精算状況' })).toHaveCount(0);
  await expect(page.getByText('精算モード', { exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: '精算設定' }).click();
  let settings = page.getByRole('dialog', { name: '精算設定を編集' });
  await settings.getByText('10円単位', { exact: true }).click();
  await startNoticeCapture(page);
  await page.getByRole('button', { name: 'キャンセル' }).click();
  expect(await capturedNotices(page)).toEqual([]);
  await page.getByRole('button', { name: '精算設定' }).click();
  settings = page.getByRole('dialog', { name: '精算設定を編集' });
  await expect(settings.getByRole('radio', { name: '100円単位' })).toBeChecked();
  await page.getByRole('button', { name: 'キャンセル' }).click();

  await page.getByRole('button', { name: '精算設定' }).click();
  settings = page.getByRole('dialog', { name: '精算設定を編集' });
  await settings.getByRole('button', { name: '次へ' }).click();
  await settings.getByRole('button', { name: '次へ' }).click();
  await expect(settings.getByRole('radio', { name: '支払額から差し引く' })).toBeVisible();
  await page.getByRole('button', { name: 'キャンセル' }).click();

  await page.getByRole('button', { name: '精算設定' }).click();
  settings = page.getByRole('dialog', { name: '精算設定を編集' });
  await settings.getByText('10円単位', { exact: true }).click();
  await settings.getByRole('button', { name: '次へ' }).click();
  await settings.getByLabel('1台あたりの協力代（円）').fill('700');
  await settings.getByRole('button', { name: '次へ' }).click();
  await expect(settings.locator('.settlement-settings-preview')).toBeVisible();
  await expect(settings.locator('.settlement-settings-preview')).toContainText('1人あたり ¥');
  await expect(settings.locator('.settlement-settings-preview')).toContainText(/すでに\d+人から集金済み/);
  await startNoticeCapture(page);
  await settings.getByRole('button', { name: '保存' }).click();
  expect((await capturedNotices(page)).join('\n')).toContain('精算設定を保存しました。');
  await page.getByRole('button', { name: '精算設定' }).click();
  settings = page.getByRole('dialog', { name: '精算設定を編集' });
  await expect(settings.getByRole('radio', { name: '10円単位' })).toBeChecked();
  await page.getByRole('button', { name: 'キャンセル' }).click();

  await openCarExpenseEditor(page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) }));
  await page.getByRole('button', { name: '新しい費用を追加' }).click();
  const modal = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  const lastRow = modal.locator('.settlement-cost-editor-form');
  await lastRow.getByLabel('費用名').dispatchEvent('compositionstart');
  await lastRow.getByLabel('費用名').fill('にほんごへんかんちゅう');
  await lastRow.getByLabel('費用名').dispatchEvent('compositionend', { data: '日本語変換中の返金' });
  await lastRow.getByLabel('費用名').fill('日本語変換中の返金');
  await lastRow.getByRole('textbox', { name: /金額（円）/ }).fill('300');
  await lastRow.getByText('部費', { exact: true }).click();
  await lastRow.getByRole('checkbox', { name: /^(?:部費|割勘)から差し引く$/ }).check({ force: true });
  await modal.getByRole('button', { name: '保存', exact: true }).click();
  await expect(modal.locator('.settlement-cost-editor')).toBeVisible();
  await modal.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();
  const carA = page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) });
  await carA.getByRole('button', { name: /支払い内訳/ }).click();
  await expect(carA.getByText('日本語変換中の返金')).toBeVisible();

  await page.getByRole('button', { name: '集金状況を見る' }).click();
  await page.getByRole('tab', { name: 'すべて' }).click();
  await page.locator('.settlement-collection-row__label[for="settlement-paid-仮参加者C"]').click();
  await expect(page.getByRole('dialog', { name: '集金済みにする' })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: '仮参加者Cの集金を記録' })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '集金状況' })).toHaveCount(0);
  const driverPaidBefore = await page.evaluate(() => JSON.parse(localStorage.getItem(`sanpo-react:v1:${new URL(location.href).searchParams.get('room')}:room`)).settlement.driverPaid);

  await page.reload();
  await page.getByRole('tab', { name: '精算', exact: true }).click();
  await page.getByRole('button', { name: '精算設定' }).click();
  settings = page.getByRole('dialog', { name: '精算設定を編集' });
  await expect(settings.getByRole('radio', { name: '10円単位' })).toBeChecked();
  await page.getByRole('button', { name: 'キャンセル' }).click();
  const reloadedCarA = page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) });
  await reloadedCarA.getByRole('button', { name: /支払い内訳/ }).click();
  await expect(reloadedCarA.getByText('日本語変換中の返金')).toBeVisible();
  await page.getByRole('button', { name: '集金状況を見る' }).click();
  await page.getByRole('tab', { name: 'すべて' }).click();
  await expect(page.getByRole('checkbox', { name: '仮参加者Cの集金を記録' })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '集金状況' })).not.toBeVisible();
  const driverPaidAfter = await page.evaluate(() => JSON.parse(localStorage.getItem(`sanpo-react:v1:${new URL(location.href).searchParams.get('room')}:room`)).settlement.driverPaid);
  expect(driverPaidAfter).toEqual(driverPaidBefore);
  await expect(page.locator('.settlement-car .settlement-payment-state')).toHaveCount(0);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('.application')).toHaveClass(/cds--g100/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(pageErrors.get(page)).toEqual([]);
});

test('settlement settings preview stays clear of the save actions on a short mobile screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 667 });
  await page.getByRole('button', { name: '精算設定', exact: true }).click();
  const settings = page.getByRole('dialog', { name: '精算設定を編集', exact: true });
  await settings.getByRole('button', { name: '次へ', exact: true }).click();
  await settings.getByLabel('1台あたりの協力代（円）').fill('700');
  await settings.getByRole('button', { name: '次へ', exact: true }).click();
  const preview = settings.locator('.settlement-settings-preview');
  await expect(preview).toBeVisible();
  const geometry = await settings.locator('.cds--modal-footer').evaluate(footer => {
    const bounds = selector => {
      const rect = footer.querySelector(selector).getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom };
    };
    const previewBounds = bounds('.settlement-settings-preview');
    const actionsBounds = bounds('.settlement-settings-footer__actions');
    const footerBounds = footer.getBoundingClientRect();
    return { previewBounds, actionsBounds, footerBottom: footerBounds.bottom, viewportHeight: innerHeight };
  });
  expect(geometry.actionsBounds.top).toBeGreaterThan(geometry.previewBounds.bottom);
  expect(geometry.actionsBounds.bottom).toBeLessThanOrEqual(geometry.footerBottom + 0.5);
  expect(geometry.footerBottom).toBeLessThanOrEqual(geometry.viewportHeight + 0.5);
  await expect(preview).toContainText('すでに');
  await settings.getByRole('button', { name: 'キャンセル', exact: true }).click();
  expect(pageErrors.get(page)).toEqual([]);
});

test('missing fuel settings do not show error notifications before the user opens a car', async ({ page }, testInfo) => {
  await expect(page.locator('.settlement-car-list')).toBeVisible();
  await expect(page.getByText(/ガソリン代を計算するため、.*を入力してください。/)).toHaveCount(0);
  const car = page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) });
  await expect(car.locator('.cds--tag')).toHaveCount(0);
  await expect(page.locator('.settlement-page > .cds--inline-notification')).toHaveCount(0);

  await openCarExpenseEditor(page.locator('.settlement-car').first());
  const dialog = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  await expect(dialog.locator('.cds--inline-notification')).toHaveCount(0);
  await expect(dialog.getByRole('heading', { name: '費用一覧' })).toBeVisible();
  await startNoticeCapture(page);
  await dialog.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect((await capturedNotices(page)).join('\n')).not.toContain('1人あたりの集金額が');
  await expect(dialog.getByText(/ガソリン代を計算するため/)).toHaveCount(0);
  await expect(page.locator('.settlement-collection-summary')).toContainText('¥');
  const calculatedCar = page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者D車/ }) });
  await expect(calculatedCar.getByRole('button', { name: /支払い内訳/ })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('blank-fuel-settlement.png'), animations: 'disabled' });

  await page.reload();
  await page.getByRole('tab', { name: '精算', exact: true }).click();
  await openCarExpenseEditor(page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) }));
  const reloadedDialog = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  await reloadedDialog.getByRole('button', { name: 'ガソリン代の計算条件を編集' }).click();
  await expect(reloadedDialog.locator('#settlement-distance')).toHaveValue('');
  await expect(reloadedDialog.locator('#settlement-eco')).toHaveValue('');
  await expect(reloadedDialog.locator('#settlement-price')).toHaveValue('');
});

test('vehicle with no saved expense shows the unentered state', async ({ page }) => {
  const car = page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) });
  const toggle = car.locator('.settlement-car-toggle');
  await expect(car.locator('.settlement-car-total strong')).toHaveText('費用未入力');
  const entry = car.getByRole('button', { name: '仮参加者A車の費用を入力', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(entry).toBeVisible();
  await expect(entry).toHaveClass(/cds--btn--ghost/);
  await expect(car.getByRole('button', { name: '仮参加者A車への支払いを記録' })).toHaveCount(0);
  await expect(car.getByText('費用を入力してください', { exact: true })).toBeVisible();
  await expect(car.locator('.settlement-car-expense-status')).toHaveCount(0);
  await entry.click();
  const editor = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  await expect(editor.locator('.settlement-cost-summary').filter({ hasText: 'ガソリン代' })).toContainText('未計算');
  await expect(editor.locator('.settlement-cost-summary__status').filter({ hasText: '移動距離・燃費・ガソリン単価が未入力' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(entry).toBeFocused();
  expect(pageErrors.get(page)).toEqual([]);
});

test('unentered vehicle payment can be undone without recording a new payment', async ({ page }) => {
  const car = page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) });
  await expect(car.getByText('支払済み（費用未入力）', { exact: true })).toBeVisible();
  const undo = car.getByRole('button', { name: '仮参加者A車の支払い記録を取り消す', exact: true });
  await expect(undo).toBeVisible();
  await undo.click();
  await expect(car.locator('.settlement-car-toggle')).toBeFocused();
  await expect(car.getByText('費用を入力してください', { exact: true })).toBeVisible();
  await expect(car.getByRole('button', { name: /支払いを記録|支払い記録を取り消す/ })).toHaveCount(0);
  await page.reload();
  await expect(car.getByText('費用を入力してください', { exact: true })).toBeVisible();
});

test('first expense save returns focus to the same vehicle disclosure', async ({ page }) => {
  const car = page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) });
  const entry = car.getByRole('button', { name: '仮参加者A車の費用を入力', exact: true });
  await entry.click();
  const editor = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  await editor.getByRole('button', { name: '新しい費用を追加', exact: true }).click();
  const form = editor.locator('.settlement-cost-editor-form');
  await form.getByLabel('費用名').fill('初回保存の確認費');
  await form.getByLabel('金額（円）').fill('100');
  await editor.getByRole('button', { name: '保存', exact: true }).click();
  await expect(editor.getByRole('heading', { name: '費用一覧' })).toBeVisible();
  await editor.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();
  await expect(car.getByRole('button', { name: '仮参加者A車の費用を編集', exact: true })).toHaveCount(0);
  await expect(car.locator('.settlement-car-toggle')).toBeFocused();
});

test('blank and partial movement settings stay uncalculated and preserve the draft on back', async ({ page }, testInfo) => {
  await openCarExpenseEditor(page.locator('.settlement-car').first());
  const dialog = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  await dialog.getByRole('button', { name: 'ガソリン代の計算条件を編集' }).click();

  const distance = dialog.locator('#settlement-distance');
  const efficiency = dialog.locator('#settlement-eco');
  const price = dialog.locator('#settlement-price');
  const apply = dialog.getByRole('button', { name: '保存', exact: true });
  await expect(dialog.getByRole('heading', { name: 'ガソリン代を設定' })).toBeVisible();
  await expect(dialog.locator('.settlement-movement-preview')).toContainText('未計算');
  await expect(apply).toBeEnabled();
  await expect(dialog.getByText(/計算する場合は、移動距離・燃費・ガソリン単価をすべて入力してください。/)).toBeVisible();

  await distance.fill('500');
  await efficiency.fill('12');
  await price.focus();
  await efficiency.press('Tab');
  await expect(price).not.toHaveAttribute('aria-invalid', 'true');
  await expect(apply).toBeEnabled();
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: '費用一覧' })).toBeVisible();
  await expect(dialog.locator('.settlement-cost-summary').filter({ hasText: 'ガソリン代' })).toContainText('未計算');

  await dialog.getByRole('button', { name: 'ガソリン代の計算条件を編集' }).click();
  await expect(distance).toHaveValue('');
  await expect(efficiency).toHaveValue('');
  await expect(price).toHaveValue('');
  await distance.fill('500');
  await efficiency.fill('12');
  await price.fill('170');
  await expect(apply).toBeEnabled();
  await dialog.locator('.cds--modal-content').evaluate(node => { node.scrollTop = node.scrollHeight; });
  await page.screenshot({ path: testInfo.outputPath('movement-complete.png'), animations: 'disabled' });
  await apply.click();
  await expect(dialog.getByRole('heading', { name: '費用一覧' })).toBeVisible();
  await expect(dialog.locator('.settlement-cost-summary').filter({ hasText: 'ガソリン代' })).toContainText('¥7,083');
});

test('expense save requires a name and amount but accepts an explicit zero', async ({ page }) => {
  await openCarExpenseEditor(page.locator('.settlement-car').first());
  const dialog = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  await dialog.getByRole('button', { name: '新しい費用を追加', exact: true }).click();
  const name = dialog.getByLabel('費用名');
  const amount = dialog.getByRole('textbox', { name: /金額（円）/ });
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(amount).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByText('費用名を入力してください。')).toBeVisible();
  await expect(dialog.getByText('金額を入力してください。')).toBeVisible();
  await name.fill('参加費返金');
  await amount.fill('0');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: '費用一覧' })).toBeVisible();
  await expect(dialog.locator('.settlement-cost-summary').filter({ hasText: '参加費返金' })).toContainText('¥0');
});

test('deducted expense preview follows the selected funding source and sign', async ({ page }) => {
  await openCarExpenseEditor(page.locator('.settlement-car').first());
  const editor = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  await editor.getByRole('button', { name: '新しい費用を追加', exact: true }).click();
  await editor.getByLabel('費用名').fill('差し引き確認');
  await editor.getByRole('textbox', { name: /金額（円）/ }).fill('200');
  await editor.getByRole('checkbox', { name: '割勘から差し引く', exact: true }).check({ force: true });
  await expect(editor.locator('.settlement-extra-preview')).toHaveText('集金から −¥200');
  await editor.locator('label.cds--radio-button__label').filter({ hasText: '部費' }).click();
  await expect(editor.getByLabel('部費', { exact: true })).toBeChecked();
  await expect(editor.locator('.settlement-extra-preview')).toHaveText('部費から −¥200');
  await editor.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(editor.getByRole('heading', { name: '費用一覧' })).toBeVisible();
  expect(pageErrors.get(page)).toEqual([]);
});

test('Times movement settings require only distance and apply the calculated amount', async ({ page }) => {
  await openCarExpenseEditor(page.locator('.settlement-car').first());
  const dialog = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  await dialog.getByRole('button', { name: 'タイムズ移動料金の計算条件を編集' }).click();

  const distance = dialog.locator('#settlement-distance');
  const apply = dialog.getByRole('button', { name: '保存', exact: true });
  await expect(dialog.getByRole('heading', { name: 'タイムズ移動料金を設定' })).toBeVisible();
  await expect(dialog.locator('.settlement-movement-preview')).toContainText('未計算');
  await expect(dialog.getByText(/計算する場合は、移動距離を入力してください。/)).toBeVisible();
  await expect(dialog.locator('#settlement-eco')).toHaveCount(0);
  await expect(dialog.locator('#settlement-price')).toHaveCount(0);
  await expect(apply).toBeEnabled();

  await apply.click();
  await expect(dialog.getByRole('heading', { name: '費用一覧' })).toBeVisible();
  await expect(dialog.locator('.settlement-cost-summary').filter({ hasText: 'タイムズ移動料金' })).toContainText('未計算');
  await dialog.getByRole('button', { name: 'タイムズ移動料金の計算条件を編集' }).click();

  await distance.fill('100');
  await dialog.getByRole('button', { name: 'Googleマップで距離を確認' }).click();
  await expect(dialog.locator('.distance-guide__step')).toHaveCount(4);
  await dialog.getByRole('button', { name: '戻る' }).click();
  await expect(dialog.locator('#settlement-distance')).toHaveValue('100');
  await expect(apply).toBeEnabled();
  await dialog.locator('.cds--modal-content').evaluate(node => { node.scrollTop = node.scrollHeight; });
  await apply.click();
  await expect(dialog.getByRole('heading', { name: '費用一覧' })).toBeVisible();
  await expect(dialog.locator('.settlement-cost-summary').filter({ hasText: 'タイムズ移動料金' })).not.toContainText('未計算');
});

test('expenses and collections remain usable with blank movement costs', async ({ page }) => {
  await openCarExpenseEditor(page.locator('.settlement-car').first());
  const dialog = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  await dialog.getByRole('button', { name: '新しい費用を追加', exact: true }).click();
  await dialog.getByLabel('費用名').fill('温泉代');
  await dialog.getByRole('textbox', { name: /金額（円）/ }).fill('1650');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog.locator('.settlement-cost-summary').filter({ hasText: 'ガソリン代' })).toContainText('未計算');
  await expect(dialog.locator('.settlement-cost-summary').filter({ hasText: '温泉代' })).toContainText('¥1,650');
  await dialog.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();

  const car = page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) });
  await expect(car.locator('.cds--tag')).toHaveCount(0);
  await car.getByRole('button', { name: /支払い内訳/ }).click();
  await expect(car.getByText('未計算', { exact: true })).toHaveCount(0);
  await expect(car.getByText('温泉代')).toBeVisible();

  await page.getByRole('button', { name: '集金状況を見る' }).click();
  const collection = page.getByRole('dialog', { name: '集金状況' });
  await collection.getByRole('tab', { name: 'すべて' }).click();
  await expect(collection.locator('.cds--inline-notification')).toHaveCount(0);
  await expect(collection.getByText('未確定', { exact: true })).toHaveCount(0);
  const firstUnpaidCheckbox = collection.getByRole('checkbox').first();
  await expect(firstUnpaidCheckbox).toBeEnabled();
  const firstUnpaidId = await firstUnpaidCheckbox.getAttribute('id');
  const stableCheckbox = collection.locator(`[id="${firstUnpaidId}"]`);
  const selectedName = firstUnpaidId.replace('settlement-paid-', '');
  const collectionRow = collection.locator('.settlement-collection-row:not(.excluded)').first();
  await stableCheckbox.check({ force: true });
  await expect(stableCheckbox).toBeChecked();
  await stableCheckbox.focus();
  await stableCheckbox.press('Space');
  await expect(stableCheckbox).not.toBeChecked();
  await collectionRow.getByText('未集金', { exact: true }).click();
  await expect(stableCheckbox).toBeChecked();
  await collection.locator('.cds--modal-footer .cds--btn--primary').click();
  await page.reload();
  await page.getByRole('tab', { name: '精算', exact: true }).click();
  await page.getByRole('button', { name: '集金状況を見る' }).click();
  const reloadedCollection = page.getByRole('dialog', { name: '集金状況' });
  await reloadedCollection.getByRole('tab', { name: 'すべて' }).click();
  await expect(reloadedCollection.getByRole('checkbox', { name: `${selectedName}の集金を記録` })).toBeChecked();
});

test('changing the per-person amount notifies after save and preserves collection records', async ({ page }) => {
  const firstCar = page.locator('.settlement-car').first();
  await page.getByRole('button', { name: '集金状況を見る' }).click();
  const collection = page.getByRole('dialog', { name: '集金状況' });
  await collection.getByRole('tab', { name: 'すべて' }).click();
  const checkbox = collection.getByRole('checkbox', { name: '仮参加者Cの集金を記録' });
  await collection.locator('.settlement-collection-row__label[for="settlement-paid-仮参加者C"]').click();
  await collection.locator('.cds--modal-footer .cds--btn--primary').click();

  await openCarExpenseEditor(firstCar);
  const dialog = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  await dialog.getByRole('button', { name: 'ガソリン代の計算条件を編集' }).click();
  await dialog.getByLabel('移動距離（km）').fill('100');
  await dialog.getByLabel('燃費（km/L）').fill('10');
  await dialog.getByLabel('ガソリン単価（円/L）').fill('200');
  await startNoticeCapture(page);
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  const notices = await capturedNotices(page);
  expect(notices.join('\n')).toMatch(/1人あたりの集金額が\s*¥[\d,]+\s*から\s*¥[\d,]+\s*に変更されました。\s*記録済みの集金状況を確認してください。/);
  await expect(dialog.getByRole('heading', { name: '費用一覧' })).toBeVisible();
  await dialog.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();
  await page.reload();
  await page.getByRole('tab', { name: '精算', exact: true }).click();
  await page.getByRole('button', { name: '集金状況を見る' }).click();
  const reloaded = page.getByRole('dialog', { name: '集金状況' });
  await reloaded.getByRole('tab', { name: 'すべて' }).click();
  await expect(reloaded.getByRole('checkbox', { name: '仮参加者Cの集金を記録' })).toBeChecked();
});

test('count-only settlement can record collections with blank movement costs', async ({ page }) => {
  await page.getByRole('button', { name: '精算設定' }).click();
  const settings = page.getByRole('dialog', { name: '精算設定を編集' });
  await settings.getByText('人数だけで精算', { exact: true }).click();
  await settings.locator('#settlement-driver-count').fill('1');
  await settings.locator('#settlement-member-count').fill('2');
  await expect(settings.getByRole('textbox', { name: /運転手\d+の名前/ })).toHaveCount(0);
  await settings.getByRole('button', { name: '次へ' }).click();
  await settings.getByRole('button', { name: '次へ' }).click();
  await settings.getByRole('button', { name: '保存' }).click();

  const driverCar = page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: '車出し1車' }) });
  await expect(driverCar.getByRole('button', { name: '費用を入力' })).toBeVisible();
  await expect(page.locator('.settlement-collection-summary__header')).toContainText('1人あたりの集金額');
  await expect(page.locator('.settlement-collection-summary__amount')).toHaveText(/^¥[\d,]+$/);
  await page.getByRole('button', { name: '集金状況を見る' }).click();
  const collection = page.getByRole('dialog', { name: '集金状況' });
  await collection.getByRole('tab', { name: 'すべて' }).click();
  const checkbox = collection.getByRole('checkbox').first();
  const payerCount = await collection.getByRole('checkbox').count();
  const progress = page.locator('.settlement-collection-summary__progress');
  await expect(progress).toHaveText(`未集金 ${payerCount}人 / 対象 ${payerCount}人`);
  const checkboxId = await checkbox.getAttribute('id');
  await checkbox.click({ force: true });
  const collector = page.getByRole('dialog', { name: '集金済みにする' });
  await collector.getByLabel('支払った人の名前（任意）').fill('記録担当');
  await collector.getByRole('button', { name: '集金済みにする' }).click();
  await collection.getByRole('tab', { name: 'すべて' }).click();
  await expect(collection.locator(`[id="${checkboxId}"]`)).toBeChecked();
  await expect(progress).toHaveText(`未集金 ${payerCount - 1}人 / 対象 ${payerCount}人`);
});

test('registered-participant collection records directly without asking for a collector', async ({ page }) => {
  await page.getByRole('button', { name: '集金状況を見る' }).click();
  const collection = page.getByRole('dialog', { name: '集金状況' });
  await collection.getByRole('tab', { name: 'すべて' }).click();
  await page.locator('.settlement-collection-row__label[for="settlement-paid-仮参加者C"]').click();
  await expect(page.getByRole('dialog', { name: '集金済みにする' })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: '仮参加者Cの集金を記録' })).toBeChecked();
  expect(pageErrors.get(page)).toEqual([]);
});

test('collection uses a Carbon modal with one scrolling body, filters, copy, and excluded labels', async ({ page }) => {
  const isChromium = page.context().browser().browserType().name() === 'chromium';
  if (isChromium) await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const viewportHeight = await page.evaluate(() => innerHeight);
  await expect(page.getByRole('button', { name: '集金状況を見る' })).toBeVisible();
  const dialog = page.getByRole('dialog', { name: '集金状況' });
  await expect(dialog).not.toBeVisible();
  await page.getByRole('button', { name: '集金状況を見る' }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('tab', { name: 'すべて' })).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.getByText(/集金\s*\d+\/\d+人/)).toHaveCount(0);
  await expect(dialog.getByText(/残り\s*¥/)).toHaveCount(0);
  await expect(dialog.getByText('集金不要', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: '集金状況を見る' })).toHaveAttribute('aria-controls', 'settlement-collection-modal');
  await expect(dialog.getByRole('list', { name: '集金対象者' })).toBeVisible();
  const initialModalLayout = await dialog.evaluate(node => {
    const rect = element => {
      const { x, y, width, height, right, bottom } = element.getBoundingClientRect();
      return { x, y, width, height, right, bottom };
    };
    const row = node.querySelector('.settlement-collection-row:not(.excluded)');
    const list = node.querySelector('.settlement-collection-list');
    const scrollBody = node.querySelector('.cds--modal-content');
    return {
      viewport: { width: innerWidth, height: innerHeight },
      page: { width: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth },
      modal: rect(node), body: rect(scrollBody), bodyScroll: { clientHeight: scrollBody.clientHeight, scrollHeight: scrollBody.scrollHeight, overflowY: getComputedStyle(scrollBody).overflowY },
      list: { overflowY: getComputedStyle(list).overflowY, scrollHeight: list.scrollHeight, clientHeight: list.clientHeight },
      row: rect(row), rowText: rect(row.querySelector('.cds--contained-list-item__content')),
      action: rect(row.querySelector('.cds--contained-list-item__action')),
      checkbox: rect(row.querySelector('.cds--checkbox-wrapper')),
    };
  });
  expect(initialModalLayout.modal.x).toBeGreaterThanOrEqual(0);
  expect(initialModalLayout.modal.right).toBeLessThanOrEqual(initialModalLayout.viewport.width);
  expect(initialModalLayout.modal.bottom).toBeLessThanOrEqual(viewportHeight);
  expect(initialModalLayout.checkbox.x).toBeGreaterThanOrEqual(initialModalLayout.row.right - 64);
  expect(initialModalLayout.page.width).toBeLessThanOrEqual(initialModalLayout.page.clientWidth);
  expect(initialModalLayout.bodyScroll.scrollHeight).toBeGreaterThan(initialModalLayout.bodyScroll.clientHeight);
  expect(initialModalLayout.bodyScroll.overflowY).toBe('auto');
  expect(initialModalLayout.list.overflowY).not.toBe('auto');
  const pageScrollBefore = await page.evaluate(() => document.scrollingElement.scrollTop);
  const scrollArea = dialog.locator('.cds--modal-content');
  await scrollArea.evaluate(node => { node.scrollTop = node.scrollHeight; });
  expect(await scrollArea.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.scrollingElement.scrollTop)).toBe(pageScrollBefore);
  await expect(dialog.getByRole('button', { name: '未集金の人をコピー' })).toBeVisible();
  await expect(dialog.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: '未集金の人をコピー' }).click();
  if (isChromium) expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('仮参加者');
  await dialog.getByRole('tab', { name: /未集金（\d+）/ }).click();
  await expect(dialog.getByText('集金不要', { exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: '未集金の人をコピー' })).toBeVisible();
  await dialog.getByRole('tab', { name: 'すべて' }).click();
  await expect(dialog.getByText('集金不要', { exact: true }).first()).toBeVisible();
  const collectionCheckbox = dialog.getByRole('checkbox', { name: '検証参加者1の集金を記録' });
  await collectionCheckbox.focus();
  await page.keyboard.press('Space');
  await expect(collectionCheckbox).toBeChecked();
  await page.keyboard.press('Space');
  await expect(collectionCheckbox).not.toBeChecked();
  const trigger = page.getByRole('button', { name: '集金状況を見る' });
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(dialog).toBeVisible();
  await dialog.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(pageErrors.get(page)).toEqual([]);
});

test('vehicle settlement keeps both payment amounts visible while cost details are collapsed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.settlement-car-list')).toBeVisible();
  await expect(page.locator('.settlement-vehicles-card').getByRole('heading', { name: '運転手への支払い', exact: true })).toBeVisible();
  const firstCar = page.locator('.settlement-car').first();
  await expect(firstCar.locator('.settlement-payment-state')).toHaveCount(0);
  await expect(firstCar.getByRole('button', { name: '支払い済みにする', exact: true })).toHaveCount(0);
  const disclosure = firstCar.locator('.settlement-car-toggle');
  await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  const sourceLabels = await firstCar.locator('.settlement-car-amount-label').allTextContents();
  const paymentMath = await firstCar.evaluate(node => {
    const parseAmount = text => Number(text.replace('−', '-').replace(/[^\d-]/g, ''));
    const amount = selector => parseAmount(node.querySelector(selector).textContent);
    return {
      total: amount('.settlement-car-total strong'),
      sources: [...node.querySelectorAll('.settlement-car-amount-value')].map(value => parseAmount(value.textContent)),
    };
  });
  if (sourceLabels.length === 2) {
    expect(sourceLabels).toEqual(['集金から', '部費から']);
    expect(paymentMath.sources).toHaveLength(2);
    expect(paymentMath.total).toBe(paymentMath.sources[0] + paymentMath.sources[1]);
    const sourceRows = await firstCar.locator('.settlement-car-amount-category').evaluateAll(nodes => nodes.map(node => {
      const cell = node.getBoundingClientRect();
      const label = node.querySelector('.settlement-car-amount-label').getBoundingClientRect();
      const amount = node.querySelector('.settlement-car-amount-value').getBoundingClientRect();
      return { cell, label, amount };
    }));
    expect(Math.abs(sourceRows[0].cell.top - sourceRows[1].cell.top)).toBeLessThanOrEqual(1);
    for (const { label, amount } of sourceRows) {
      expect(Math.abs((label.top + label.bottom) / 2 - (amount.top + amount.bottom) / 2)).toBeLessThanOrEqual(2);
      expect(label.right).toBeLessThanOrEqual(amount.left);
    }
    const rails = await firstCar.evaluate(car => ({
      section: car.closest('.settlement-vehicles-card').querySelector('.settlement-section-heading h2').getBoundingClientRect().left,
      name: car.querySelector('.settlement-car-name').getBoundingClientRect().left,
      sources: car.querySelector('.settlement-car-amounts').getBoundingClientRect().left,
    }));
    expect(Math.abs(rails.section - rails.name)).toBeLessThanOrEqual(1);
    expect(Math.abs(rails.name - rails.sources)).toBeLessThanOrEqual(1);
  } else {
    expect(sourceLabels).toHaveLength(1);
    expect(sourceLabels[0]).toMatch(/^全額(?:集金|部費)から$/);
    expect(paymentMath.total).toBeGreaterThan(0);
    expect(paymentMath.sources).toHaveLength(0);
  }
  await expect(page.locator('.settlement-check-row')).toHaveCount(0);
  await expect(page.locator('.settlement-status-grid')).toHaveCount(0);
  await expect(page.locator('.settlement-setting-list')).toHaveCount(0);
  await expect(firstCar.locator('.settlement-car-name')).toContainText('仮参加者A車');
  await expect(firstCar.locator('.settlement-car-total')).toBeVisible();
  await expect(disclosure).toContainText('仮参加者A車');
  await expect(disclosure).toContainText(/¥[\d,]+/);
  await expect(firstCar.locator('.settlement-car-amount-category')).toHaveCount(sourceLabels.length);
  const collectionToVehicleGap = await page.locator('.settlement-card').nth(1).evaluate(card => card.getBoundingClientRect().top - card.previousElementSibling.getBoundingClientRect().bottom);
  expect(collectionToVehicleGap).toBe(24);
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    const colors = await firstCar.evaluate(car => ({
      total: getComputedStyle(car.querySelector('.settlement-car-total strong')).color,
      vehicleName: getComputedStyle(car.querySelector('.settlement-car-name')).color,
      sourceLabel: getComputedStyle(car.querySelector('.settlement-car-amount-label')).color,
    }));
    expect(colors.total).toBe(colors.vehicleName);
    expect(colors.sourceLabel).not.toBe(colors.total);
  }
  const firstCarBox = await firstCar.boundingBox();
  expect(firstCarBox.height).toBeLessThan(240);
  await expect(firstCar.getByText('運転手への支払額', { exact: true })).toHaveCount(0);
  await expect(firstCar.getByText('費用小計', { exact: true })).toHaveCount(0);
});

test('settlement responsive layout fits viewports and captures key states', async ({ page }, testInfo) => {
  const project = testInfo.project.name;
  const widths = project === 'webkit-mobile' || project === 'chromium-mobile'
    ? [320, 374, 375, 390, 430, 671, 672, 768, 1280]
    : [671, 672, 768, 1280];
  const height = project === 'chromium-desktop' ? 900 : 844;
  const expectNoHorizontalOverflow = async () => {
    const metrics = await page.evaluate(() => ({
      viewport: innerWidth,
      document: document.documentElement.scrollWidth,
      documentClient: document.documentElement.clientWidth,
      body: document.body.scrollWidth,
      bodyClient: document.body.clientWidth,
    }));
    expect(metrics.document).toBeLessThanOrEqual(metrics.documentClient);
    expect(metrics.body).toBeLessThanOrEqual(metrics.bodyClient);
  };

  for (const width of widths) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => scrollTo(0, 0));
    await expectNoHorizontalOverflow();
    const vehicleSectionHeading = page.locator('.settlement-vehicles-card .settlement-section-heading h2');
    await expectTextStyle(vehicleSectionHeading, { fontSize: '20px', fontWeight: '400', lineHeight: 28 });
    const headingSpacing = await vehicleSectionHeading.evaluate(element => ({
      letterSpacing: getComputedStyle(element).letterSpacing,
      marginBlockEnd: Number.parseFloat(getComputedStyle(element.parentElement).marginBlockEnd),
    }));
    expect(headingSpacing.letterSpacing).toMatch(/^(?:normal|-?\d+(?:\.\d+)?px)$/);
    expect(headingSpacing.marginBlockEnd).toBeGreaterThanOrEqual(16);
    const capture = async state => {
      if (width !== 390 && width !== 1280) return;
      await page.screenshot({ path: testInfo.outputPath(`${width}-${state}.png`) });
    };

    await capture('A-top');
    const firstCar = page.locator('.settlement-car').first();
    const carHeight = (await firstCar.boundingBox()).height;
    expect(carHeight, `vehicle summary should stay compact at ${width}px`).toBeLessThan(220);
    await firstCar.screenshot({ path: testInfo.outputPath(`${width}-B-vehicle.png`) });
    await firstCar.getByRole('button', { name: /支払い内訳/ }).click();
    await expect(firstCar.getByText('費用小計', { exact: true })).toHaveCount(0);
    await expect(firstCar.getByText('運転手への支払額', { exact: true })).toHaveCount(0);
    await expect(firstCar.getByText('運転手の集金分', { exact: true })).toBeVisible();
    await expectNoHorizontalOverflow();
    await firstCar.screenshot({ path: testInfo.outputPath(`${width}-C-breakdown.png`) });
    await firstCar.getByRole('button', { name: /支払い内訳/ }).click();

    const trigger = page.getByRole('button', { name: '集金状況を見る' });
    await expect(trigger).toHaveCSS('block-size', '40px');
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: '集金状況' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('tab', { name: 'すべて' }).click();
    await expect(dialog.getByRole('checkbox')).toHaveCount(21);
    await expect(dialog.getByText('支払額から差し引き', { exact: true }).first()).toBeVisible();
    await capture('D-collection');
    const modalRect = await dialog.evaluate(node => {
      const { x, right, width: contentWidth, top, bottom, height: contentHeight } = node.getBoundingClientRect();
      return { x, right, width: contentWidth, top, bottom, height: contentHeight };
    });
    expect(modalRect.x).toBeGreaterThanOrEqual(0);
    expect(modalRect.right).toBeLessThanOrEqual(width);
    expect(modalRect.width).toBeGreaterThanOrEqual(320);
    expect(modalRect.top).toBeGreaterThanOrEqual(0);
    expect(modalRect.bottom).toBeLessThanOrEqual(height);
    const participantContent = await dialog.evaluate(node => {
      const body = node.querySelector('.cds--modal-content');
      const list = node.querySelector('.settlement-collection-list');
      const labels = [...node.querySelectorAll('.settlement-collection-row .cds--contained-list-item__content span, .settlement-collection-row .cds--contained-list-item__content strong')];
      const checkbox = node.querySelector('.settlement-collection-row:not(.excluded) .cds--checkbox-wrapper').getBoundingClientRect();
      const row = node.querySelector('.settlement-collection-row:not(.excluded)').getBoundingClientRect();
      return { labels: labels.map(element => ({ left: element.getBoundingClientRect().left, right: element.getBoundingClientRect().right })), checkbox: { left: checkbox.left, right: checkbox.right }, row: { left: row.left, right: row.right }, body: { clientHeight: body.clientHeight, scrollHeight: body.scrollHeight, overflowY: getComputedStyle(body).overflowY }, list: { clientHeight: list.clientHeight, scrollHeight: list.scrollHeight, overflowY: getComputedStyle(list).overflowY } };
    });
    expect(participantContent.labels.every(label => label.left >= modalRect.x && label.right <= modalRect.right)).toBe(true);
    expect(participantContent.checkbox.left).toBeGreaterThanOrEqual(participantContent.row.right - 64);
    expect(participantContent.body.scrollHeight).toBeGreaterThan(participantContent.body.clientHeight);
    expect(participantContent.body.overflowY).toBe('auto');
    expect(participantContent.list.overflowY).not.toBe('auto');
    await expectNoHorizontalOverflow();
    const scrollArea = dialog.locator('.cds--modal-content');
    const scrollMetrics = await scrollArea.evaluate(node => ({ top: node.scrollTop, height: node.clientHeight, scrollHeight: node.scrollHeight }));
    expect(scrollMetrics.scrollHeight).toBeGreaterThan(scrollMetrics.height);
    const pageTop = await page.evaluate(() => document.scrollingElement.scrollTop);
    await scrollArea.evaluate(node => { node.scrollTop = node.scrollHeight; });
    expect(await scrollArea.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.scrollingElement.scrollTop)).toBe(pageTop);
    await dialog.getByRole('checkbox').first().focus();
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(trigger).toBeFocused();
    await expectNoHorizontalOverflow();

    await page.evaluate(() => scrollTo(0, document.scrollingElement.scrollHeight));
    await capture('E-bottom');
    await expect(page.getByRole('button', { name: '精算メモを追加', exact: true })).toBeVisible();
    await expect(page.locator('#settlement-memo-editor')).toHaveCount(0);
    await page.getByRole('button', { name: '精算メモを追加' }).click();
    await expect(page.locator('#settlement-memo-editor')).toHaveAttribute('rows', '3');
    await page.getByRole('button', { name: 'キャンセル' }).click();
    await expectNoHorizontalOverflow();
  }
});

test('settlement progress wraps as groups and cost details avoid redundant type labels', async ({ page }) => {
  await expect(page.locator('.settlement-payment-summary')).toHaveCount(0);
  await expect(page.locator('.settlement-car-list')).toBeVisible();
  await expect(page.locator('.settlement-car .settlement-payment-state')).toHaveCount(0);

  const collectionSummary = page.locator('.settlement-collection-summary');
  await expect(collectionSummary).toContainText('1人あたりの集金額');
  await expect(collectionSummary.locator('.settlement-collection-summary__amount')).toHaveText(/^¥[\d,]+$/);

  const firstCar = page.locator('.settlement-car').first();
  const firstToggle = firstCar.locator('.settlement-car-toggle');
  await expect(firstToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(firstCar.getByRole('button', { name: /の費用を編集$/ })).toHaveCount(0);
  await firstToggle.click();
  await expect(firstCar.getByRole('button', { name: /の費用を編集$/ })).toBeVisible();
  const split = firstCar.locator('.settlement-cost-group').nth(0);
  const club = firstCar.locator('.settlement-cost-group').nth(1);
  await expect(split.getByText('高速代', { exact: true })).toBeVisible();
  await expect(split.getByText('高速代（割勘）', { exact: true })).toHaveCount(0);
  await expect(split.getByText('割引（割勘から差し引き）', { exact: true })).toBeVisible();
  await expect(club.getByText('駐車代', { exact: true })).toBeVisible();
  await expect(club.getByText('駐車代（部費）', { exact: true })).toHaveCount(0);
  await expect(split.getByRole('heading', { name: /^集金分の内訳/ })).toBeVisible();
  await expect(club.getByRole('heading', { name: /^部費分の内訳/ })).toBeVisible();
  await expect(firstCar.getByText('運転手への支払額', { exact: true })).toHaveCount(0);
  await expect(firstCar.locator('.settlement-cost-grand-total')).toHaveCount(0);
});

test('driver names appear only when a car has multiple drivers', async ({ page }) => {
  const carA = page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) });
  await expect(carA.getByText(/^運転手：/)).toHaveCount(0);
  await page.getByRole('tab', { name: '車割', exact: true }).click();
  const allocationCarA = page.getByRole('region', { name: 'A車', exact: true });
  await allocationCarA.getByRole('button', { name: '仮参加者Bの操作', exact: true }).click();
  await page.getByRole('menuitem', { name: '運転手にする', exact: true }).click();
  await page.getByRole('tab', { name: '精算', exact: true }).click();
  await expect(carA.getByText('運転手：仮参加者A、仮参加者B（車単位で一括支払い）', { exact: true })).toBeVisible();
  expect(pageErrors.get(page)).toEqual([]);
});

test('car expense list and item editor have one clear save boundary on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 703 });
  await openCarExpenseEditor(page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) }));
  const dialog = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  const list = dialog.locator('.settlement-cost-editor');
  await expect(dialog.getByRole('heading', { name: '費用一覧' })).toBeVisible();
  await expect(dialog.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '保存', exact: true })).toHaveCount(0);
  await expect(list.locator('.settlement-cost-list-item')).toHaveCount(4);
  const parkingRow = list.getByRole('listitem').filter({ hasText: '駐車代' });
  const originalAmount = await parkingRow.locator('.settlement-cost-summary__amount').textContent();

  await parkingRow.getByRole('button', { name: '駐車代を編集' }).click();
  const form = dialog.locator('.settlement-cost-editor-form');
  await expect(form.getByRole('radio', { name: '割勘' })).toBeVisible();
  await expect(form.getByRole('checkbox', { name: /^(?:部費|割勘)から差し引く$/ })).toBeVisible();
  await expect(form.getByText('入力した金額だけ、費用区分の費用を減らします。')).toHaveCount(0);
  await form.getByLabel('金額（円）').fill('9999');
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(list).toBeVisible();
  await expect(parkingRow.locator('.settlement-cost-summary__amount')).toHaveText(originalAmount.trim());

  await parkingRow.getByRole('button', { name: '駐車代を編集' }).click();
  await dialog.locator('.settlement-cost-editor-form').getByLabel('金額（円）').fill('9999');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(list.getByRole('listitem').filter({ hasText: '駐車代' }).locator('.settlement-cost-summary__amount')).toHaveText('¥9,999');

  await dialog.getByRole('button', { name: '新しい費用を追加', exact: true }).click();
  const addForm = dialog.locator('.settlement-cost-editor-form');
  await expect(dialog.getByRole('heading', { name: '費用を追加' })).toBeVisible();
  await addForm.getByLabel('費用名').fill('テスト中止費');
  await addForm.getByLabel('金額（円）').fill('10');
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(list.getByText('テスト中止費', { exact: true })).toHaveCount(0);

  await parkingRow.getByRole('button', { name: '駐車代を編集' }).click();
  await dialog.locator('.settlement-cost-editor-form').getByRole('button', { name: 'この費用を削除' }).click();
  await expect(list.getByText('駐車代', { exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: '元に戻す' }).click();
  await expect(list.getByText('駐車代', { exact: true })).toBeVisible();
  await list.getByRole('listitem').filter({ hasText: '駐車代' }).getByRole('button', { name: '駐車代を編集' }).click();
  await dialog.locator('.settlement-cost-editor-form').getByRole('button', { name: 'この費用を削除' }).click();
  await expect(list.getByText('駐車代', { exact: true })).toHaveCount(0);
  await dialog.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();
  await openCarExpenseEditor(page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) }));
  await expect(page.getByRole('dialog', { name: /^仮参加者A車：/ }).locator('.settlement-cost-editor').getByText('駐車代', { exact: true })).toHaveCount(0);
  await page.getByRole('dialog', { name: /^仮参加者A車：/ }).locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(pageErrors.get(page)).toEqual([]);
});

test('editing one expense has a real cancel boundary and saves once', async ({ page }) => {
  const car = page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) });
  await openCarExpenseEditor(car);
  const dialog = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  const list = dialog.locator('.settlement-cost-editor');
  const parking = list.getByRole('listitem').filter({ hasText: '駐車代' });
  const originalSummary = await parking.locator('.settlement-cost-summary__amount').textContent();

  await parking.getByRole('button', { name: '駐車代を編集' }).click();
  const editor = dialog.locator('.settlement-cost-editor-form');
  await editor.getByLabel('金額（円）').fill('9876');
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(list).toBeVisible();
  await expect(parking.locator('.settlement-cost-summary__amount')).toHaveText(originalSummary.trim());

  await parking.getByRole('button', { name: '駐車代を編集' }).click();
  await dialog.locator('.settlement-cost-editor-form').getByLabel('金額（円）').fill('9876');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(list.getByRole('listitem').filter({ hasText: '駐車代' }).locator('.settlement-cost-summary__amount')).toHaveText('¥9,876');
  await expect(dialog.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true })).toBeEnabled();
});

test('car expense candidates omit costs already on the current car', async ({ page }) => {
  const car = page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) });
  await openCarExpenseEditor(car);
  const dialog = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  const candidates = dialog.locator('.settlement-extra-candidates');
  await expect(candidates.getByText('駐車場', { exact: true })).toHaveCount(0);
  await expect(candidates.getByRole('button', { name: '追加' })).toHaveCount(1);
});

test('adding a suggested expense saves once and removes it from suggestions', async ({ page }) => {
  const car = page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) });
  await openCarExpenseEditor(car);
  const dialog = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  const suggestions = dialog.locator('.settlement-extra-candidates');
  const action = suggestions.getByRole('button', { name: '追加' });
  const candidateName = await suggestions.locator('.settlement-extra-candidate__details strong').textContent();
  await action.click();
  await expect(dialog.locator('.settlement-cost-editor').getByText(candidateName.trim(), { exact: true })).toBeVisible();
  await expect(suggestions.getByText(candidateName.trim(), { exact: true })).toHaveCount(0);
  await expect(page.getByText(`${candidateName.trim()}を追加しました。`)).toBeVisible();
  await expect(dialog.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true })).toBeVisible();
});

test('vehicle expense list actions stay clear and do not overlap amounts on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 703 });
  await openCarExpenseEditor(page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) }));
  const dialog = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  const list = dialog.locator('.settlement-cost-editor');
  const parkingRow = list.getByRole('listitem').filter({ hasText: '駐車代' });
  const editButton = parkingRow.getByRole('button', { name: '駐車代を編集' });
  const checkNoOverlap = async () => {
    const overlaps = await list.locator('.settlement-cost-list-item').evaluateAll(rows => rows.flatMap(row => {
      const amount = row.querySelector('.settlement-cost-summary__amount')?.getBoundingClientRect();
      return [...row.querySelectorAll('.cds--contained-list-item__action button')].map(button => {
        const action = button.getBoundingClientRect();
        return Boolean(amount && action.left < amount.right && action.right > amount.left && action.top < amount.bottom && action.bottom > amount.top);
      });
    }));
    expect(overlaps.every(overlap => !overlap)).toBe(true);
  };
  await checkNoOverlap();
  await page.setViewportSize({ width: 565, height: 703 });
  await checkNoOverlap();
  await page.setViewportSize({ width: 390, height: 703 });
  await editButton.click();
  const form = dialog.locator('.settlement-cost-editor-form');
  await expect(form.getByLabel('費用名')).toHaveValue('駐車代');
  await expect(dialog.getByRole('heading', { name: '費用を編集' })).toBeVisible();
  await expect(form.getByRole('button', { name: 'この費用を削除' })).toHaveClass(/cds--btn--danger--ghost/);
  await expect(dialog.getByRole('button', { name: 'キャンセル', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeVisible();
  await expect(dialog.getByText('金額を入力してください。')).toHaveCount(0);
  const modalMetrics = await dialog.locator('.cds--modal-content').evaluate(node => ({ client: node.clientWidth, scroll: node.scrollWidth }));
  expect(modalMetrics.scroll).toBeLessThanOrEqual(modalMetrics.client + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(pageErrors.get(page)).toEqual([]);
});

test('movement settings body scrolls within a short mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await openCarExpenseEditor(page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) }));
  const dialog = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  await dialog.getByRole('button', { name: 'ガソリン代の計算条件を編集' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(dialog.getByRole('heading', { name: 'ガソリン代を設定' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeVisible();
  const burdenGroup = dialog.getByRole('group', { name: '支払元' });
  await expect(burdenGroup).toBeVisible();
  await expect(burdenGroup.getByRole('radio', { name: '割勘' })).toBeVisible();
  await expect(burdenGroup.getByRole('radio', { name: '部費' })).toBeVisible();
  const movementLabels = await dialog.locator('.settlement-movement-form legend, .settlement-movement-section-title, .settlement-movement-preview span').allTextContents();
  expect(movementLabels).toEqual(['車の種類', 'ガソリン代の計算条件', '支払元', '186 km ÷ 18 km/L × 158 円/L ＝']);
  await expect(dialog.locator('#settlement-distance')).toHaveAttribute('inputmode', 'decimal');
  await expect(dialog.locator('#settlement-eco')).toHaveAttribute('inputmode', 'decimal');
  await expect(dialog.locator('#settlement-price')).toHaveAttribute('inputmode', 'decimal');
  const columns = await dialog.locator('.settlement-movement-form .form-grid').evaluate(node => getComputedStyle(node).gridTemplateColumns);
  expect(columns.split(' ').length).toBe(1);
  await expect(dialog.getByRole('heading', { name: 'ガソリン代の計算条件' })).toHaveCSS('font-size', '14px');
  const fieldStyle = await dialog.locator('.settlement-movement-form .cds--text-input').first().evaluate(node => ({
    background: getComputedStyle(node).backgroundColor,
    borderBottomStyle: getComputedStyle(node).borderBottomStyle,
  }));
  expect(fieldStyle.background).not.toBe('rgba(0, 0, 0, 0)');
  expect(fieldStyle.borderBottomStyle).toBe('solid');
  await expect(dialog.locator('.settlement-movement-preview')).toContainText('186 km ÷ 18 km/L × 158 円/L ＝¥1,633');
  await expect(dialog.locator('.settlement-movement-preview small')).toHaveCount(0);
  const distanceGuideButton = dialog.getByRole('button', { name: 'Googleマップで距離を確認' });
  const routeButtonLayout = await distanceGuideButton.evaluate(node => ({
    width: node.getBoundingClientRect().width,
    parentWidth: node.parentElement.getBoundingClientRect().width,
    styleWidth: getComputedStyle(node).inlineSize,
    isGhost: node.classList.contains('cds--btn--ghost'),
  }));
  expect(routeButtonLayout.width).toBeLessThan(routeButtonLayout.parentWidth);
  expect(routeButtonLayout.isGhost).toBe(true);
  expect(routeButtonLayout.styleWidth).not.toBe('100%');
  const content = dialog.locator('.cds--modal-content');
  const before = await content.evaluate(node => ({ clientHeight: node.clientHeight, scrollHeight: node.scrollHeight, scrollTop: node.scrollTop }));
  expect(before.scrollHeight).toBeGreaterThan(before.clientHeight);
  const horizontalOverflow = await dialog.evaluate(node => ({
    page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    modal: node.scrollWidth - node.clientWidth,
    body: node.querySelector('.cds--modal-content').scrollWidth - node.querySelector('.cds--modal-content').clientWidth,
  }));
  expect(horizontalOverflow.page).toBeLessThanOrEqual(0);
  expect(horizontalOverflow.modal).toBeLessThanOrEqual(1);
  expect(horizontalOverflow.body).toBeLessThanOrEqual(1);
  const headerBefore = await dialog.locator('.cds--modal-header').evaluate(node => node.getBoundingClientRect().toJSON());
  await content.hover();
  await page.mouse.wheel(0, 480);
  await expect.poll(() => content.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
  await content.evaluate(node => { node.scrollTop = Math.floor((node.scrollHeight - node.clientHeight) / 2); });
  await expect(page.locator('.settlement-movement-modal')).not.toHaveClass(/settlement-modal-at-bottom/);
  const middleScroll = await content.evaluate(node => ({ top: node.scrollTop, max: node.scrollHeight - node.clientHeight, mask: getComputedStyle(node).maskImage }));
  expect(middleScroll.top).toBeLessThan(middleScroll.max);
  expect(middleScroll.mask).not.toBe('none');
  const headerAfter = await dialog.locator('.cds--modal-header').evaluate(node => node.getBoundingClientRect().toJSON());
  expect(headerAfter.top).toBe(headerBefore.top);
  expect(headerAfter.bottom).toBe(headerBefore.bottom);
  expect(await dialog.locator('.cds--modal-header').evaluate(node => getComputedStyle(node).zIndex)).toBe('1');
  const footerBottom = await dialog.locator('.cds--modal-footer').evaluate(node => node.getBoundingClientRect().bottom);
  expect(footerBottom).toBeLessThanOrEqual(page.viewportSize().height);
  const containerSize = await dialog.evaluate(node => ({ scrollHeight: node.scrollHeight, clientHeight: node.clientHeight }));
  expect(containerSize.scrollHeight).toBeLessThanOrEqual(containerSize.clientHeight + 1);
  await content.evaluate(node => { node.scrollTop = node.scrollHeight; });
  await expect.poll(() => content.evaluate(node => node.scrollTop + node.clientHeight >= node.scrollHeight - 2)).toBe(true);
  await expect(page.locator('.settlement-movement-modal')).toHaveClass(/settlement-modal-at-bottom/);
  await expect.poll(() => content.evaluate(node => getComputedStyle(node).maskImage)).toBe('none');
  await expect(dialog.locator('.settlement-movement-preview')).toHaveCSS('opacity', '1');
  await distanceGuideButton.click();
  await expect(dialog.getByRole('heading', { name: 'Googleマップで移動距離を確認' })).toBeVisible();
  await expect(dialog.locator('.distance-guide__step')).toHaveCount(4);
  await dialog.getByRole('button', { name: '戻る', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'ガソリン代を設定' })).toBeVisible();
  expect(pageErrors.get(page)).toEqual([]);
});

test('car expense editor fits a desktop viewport without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openCarExpenseEditor(page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) }));
  const dialog = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  await expect(dialog.getByRole('heading', { name: '費用一覧' })).toBeVisible();
  await expect(dialog.locator('.settlement-cost-editor')).toBeVisible();
  await expect(dialog.getByRole('heading', { name: '企画内の費用' })).toBeVisible();
  await expect(dialog.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true })).toBeVisible();
  const dimensions = await dialog.evaluate(node => ({
    viewport: innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    modalClient: node.clientWidth,
    modalScroll: node.scrollWidth,
    contentClient: node.querySelector('.cds--modal-content').clientWidth,
    contentScroll: node.querySelector('.cds--modal-content').scrollWidth,
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
  expect(dimensions.body).toBeLessThanOrEqual(dimensions.viewport);
  expect(dimensions.modalScroll).toBeLessThanOrEqual(dimensions.modalClient + 1);
  expect(dimensions.contentScroll).toBeLessThanOrEqual(dimensions.contentClient + 1);
  expect(pageErrors.get(page)).toEqual([]);
});

test('人数だけで精算するdraft survives save and reload', async ({ page }) => {
  await page.getByRole('button', { name: '精算設定' }).click();
  const modal = page.getByRole('dialog', { name: '精算設定を編集' });
  await modal.getByText('人数だけで精算', { exact: true }).click();
  await modal.locator('#settlement-driver-count').fill('2');
  await modal.locator('#settlement-member-count').fill('4');
  await expect(modal.getByRole('textbox', { name: /運転手\d+の名前/ })).toHaveCount(0);
  await modal.getByRole('button', { name: '次へ' }).click();
  await modal.getByRole('button', { name: '次へ' }).click();
  await modal.getByRole('button', { name: '保存' }).click();

  for (const [number, name] of [[1, '第一運転手'], [2, '第二運転手']]) {
    await page.getByRole('button', { name: `車出し${number}車の操作`, exact: true }).click();
    await page.getByRole('menuitem', { name: '運転手の名前を編集', exact: true }).click();
    const nameDialog = page.getByRole('dialog', { name: '運転手の名前を編集', exact: true });
    await nameDialog.getByRole('textbox', { name: '運転手の名前（任意）' }).fill(name);
    await nameDialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(nameDialog).toHaveCount(0);
  }
  await expect(page.locator('.settlement-car-name', { hasText: '第一運転手車' })).toBeVisible();
  await expect(page.locator('.settlement-car-name', { hasText: '第二運転手車' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('tab')).toHaveText(['精算', 'タブを編集']);
  await page.getByRole('button', { name: '精算設定', exact: true }).click();
  const reloadedSettings = page.getByRole('dialog', { name: '精算設定を編集' });
  await expect(reloadedSettings.locator('#settlement-driver-count')).toHaveValue('2');
  await page.getByRole('button', { name: 'キャンセル' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(pageErrors.get(page)).toEqual([]);
});
test('vehicle settlement presents expense and breakdown with an accessible Carbon accordion', async ({ page }) => {
  const car = page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者D車/ }) });
  const settings = page.getByRole('button', { name: '精算設定' });
  await expect(settings).toHaveClass(/cds--btn--ghost/);
  await expect(car.locator('.settlement-car-total')).toBeVisible();
  await expect(car.locator('.settlement-car-menu')).toHaveCount(0);
  await expect(car.getByText('未払い', { exact: true })).toBeVisible();
  await expect(car.getByRole('button', { name: '仮参加者D車（レンタカー）への支払いを記録', exact: true })).toBeVisible();
  await expect(car.getByRole('button', { name: '支払い済みにする', exact: true })).toHaveCount(0);
  const amounts = car.locator('.settlement-car-amounts');
  await expect(amounts.locator('.settlement-car-amount-label')).toHaveText(['集金から', '部費から']);
  await expect(amounts.locator('.settlement-car-amount-value')).toHaveText(['¥2,200', '−¥100']);
  const disclosure = car.locator('.settlement-car-toggle');
  await expect(disclosure).toBeVisible();
  const storedRoomBeforeDisclosure = await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage).sort(([left], [right]) => left.localeCompare(right)))));
  await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  await expect(car.locator('.settlement-cost-list')).not.toBeVisible();
  await disclosure.focus();
  await page.keyboard.press('Enter');
  await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
  const editAction = car.getByRole('button', { name: '仮参加者D車（レンタカー）の費用を編集', exact: true });
  await expect(editAction).toBeVisible();
  await expect(editAction).toHaveClass(/cds--btn--ghost/);
  expect(await disclosure.evaluate(element => element.matches(':focus-visible'))).toBe(true);
  await page.keyboard.press('Space');
  await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  await disclosure.click();
  await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
  await expect(car.locator('.settlement-cost-group h4')).toHaveText(['集金分の内訳（¥2,200）', '部費分の内訳（−¥100）']);
  await expect(car.getByText('費用小計', { exact: true })).toHaveCount(0);
  await expect(car.getByText('支払総額', { exact: true })).toHaveCount(0);
  await expect(car.getByText('運転手への支払額', { exact: true })).toHaveCount(0);
  await expect(car.getByText('部費の支払額', { exact: true })).toHaveCount(0);
  await expect(car.getByText('切り上げ分', { exact: true })).toBeVisible();
  await expect(car.getByText('運転手の集金分', { exact: true })).toBeVisible();
  await expect(car.getByText('−¥100', { exact: true })).toHaveCount(2);
  expect(await car.locator('.settlement-cost-adjustments').first().evaluate(element => getComputedStyle(element).marginBlockStart)).toBe('8px');
  await expect(car.locator('.settlement-cost-grand-total')).toHaveCount(0);
  const storedRoomAfterDisclosure = await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage).sort(([left], [right]) => left.localeCompare(right)))));
  expect(storedRoomAfterDisclosure).toBe(storedRoomBeforeDisclosure);

  await openCarExpenseEditor(car);
  const editDialog = page.getByRole('dialog');
  await expect(editDialog).toBeVisible();
  await editDialog.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();
  await expect(car.getByRole('button', { name: '仮参加者D車（レンタカー）の費用を編集', exact: true })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(pageErrors.get(page)).toEqual([]);
});

test('settlement vehicle names and amounts use the shared type and spacing roles', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  const cars = page.locator('.settlement-car');
  const first = cars.first();
  const vehicleName = first.locator('.settlement-car-name');
  await expectTextStyle(vehicleName, { fontSize: '16px', fontWeight: '400', lineHeight: 22 });
  await expectTextStyle(first.locator('.settlement-car-total strong'), { fontSize: '20px', fontWeight: '400', lineHeight: 28 });
  await expectTextStyle(first.locator('.settlement-car-total'), { fontSize: '12px', fontWeight: '400', lineHeight: 16 });

  const rentalCar = cars.filter({ has: page.getByRole('heading', { name: /仮参加者D車/ }) });
  const rentalLabel = rentalCar.locator('.settlement-car-rental-label');
  await expectTextStyle(rentalLabel, { fontSize: '12px', fontWeight: '400', lineHeight: 16 });

  for (const amount of await page.locator('.settlement-car-amount-value').all()) {
    await expectTextStyle(amount, { fontSize: '14px', fontWeight: '400', lineHeight: 18 });
  }
  expect(await first.locator('.settlement-car-header').evaluate(element => getComputedStyle(element).rowGap)).toBe('8px');
  expect(await first.locator('.settlement-car-amount-category').first().evaluate(element => getComputedStyle(element).rowGap)).toBe('4px');
  const amountCategory = first.locator('.settlement-car-amount-category').first();
  const categoryLeft = await amountCategory.evaluate(element => element.getBoundingClientRect().left);
  const amountEdge = await amountCategory.locator('.settlement-car-amount-value').evaluate(element => element.getBoundingClientRect().right);
  const labelLeft = await amountCategory.locator('.settlement-car-amount-label').evaluate(element => element.getBoundingClientRect().left);
  expect(Math.abs(labelLeft - categoryLeft)).toBeLessThanOrEqual(1);
  expect(Math.abs(amountEdge - (await amountCategory.evaluate(element => element.getBoundingClientRect().right)))).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('settlement rows wrap long car names and format zero amount', async ({ page }) => {
  const longCar = page.locator('.settlement-car').filter({ has: page.locator('.settlement-car-name', { hasText: /とても長い確認用のレンタカー車名/ }) });
  await expect(longCar.locator('.settlement-car-total')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const tile = await longCar.boundingBox();
  const viewportWidth = await page.evaluate(() => innerWidth);
  expect(tile.x + tile.width).toBeLessThanOrEqual(viewportWidth);
  expect(await longCar.locator('.settlement-car-name').evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await expect(longCar.locator('.settlement-car-rental-label')).toHaveText('（レンタカー）');
  const amounts = longCar.locator('.settlement-car-amounts');
  await expect(amounts).toHaveCount(0);
  await expect(longCar.locator('.settlement-car-total strong')).toHaveText('¥0');
  const breakdown = longCar.locator('.settlement-car-toggle');
  await expect(breakdown).toBeVisible();
  await breakdown.click();
  await expect(longCar.getByText('内訳に表示する費用はありません。', { exact: true })).toHaveCount(1);
  await expect(longCar.locator('.settlement-cost-group')).toHaveCount(0);
});

test('expanded vehicle details do not overlap the next vehicle summary', async ({ page }) => {
  const vehicles = page.locator('.settlement-car');
  const firstCar = vehicles.nth(0);
  const nextCar = vehicles.nth(1);
  const disclosure = firstCar.getByRole('button', { name: /支払い内訳/ });
  await disclosure.click();
  await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const detailLayout = await firstCar.locator('.settlement-car-details').evaluate(details => {
      const list = details.querySelector('.settlement-cost-list');
      const bounds = element => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right, width: rect.width };
      };
      return {
        details: bounds(details),
        list: bounds(list),
        itemAmounts: [...details.querySelectorAll('.settlement-cost-item-amount')].map(bounds),
        adjustmentAmounts: [...details.querySelectorAll('.settlement-cost-adjustment strong')].map(bounds),
        unwrappedNames: [...details.querySelectorAll('.settlement-cost-item > span:first-child')].every(element => element.scrollWidth <= element.clientWidth),
        visibleAmountValues: [...details.querySelectorAll('.settlement-cost-item-amount, .settlement-cost-adjustment strong')].every(element => element.scrollWidth <= element.clientWidth),
        editButton: bounds(details.querySelector('.settlement-car-edit-action')),
      };
    });
    expect(Math.abs(detailLayout.details.right - detailLayout.list.right)).toBeLessThanOrEqual(1);
    expect(detailLayout.list.width).toBeGreaterThan(300);
    expect(detailLayout.itemAmounts.length).toBeGreaterThan(0);
    expect(detailLayout.adjustmentAmounts.length).toBeGreaterThan(0);
    for (const amount of [...detailLayout.itemAmounts, ...detailLayout.adjustmentAmounts]) {
      expect(Math.abs(detailLayout.list.right - amount.right)).toBeLessThanOrEqual(1);
    }
    expect(detailLayout.unwrappedNames).toBe(true);
    expect(detailLayout.visibleAmountValues).toBe(true);
    expect(Math.abs(detailLayout.editButton.left - detailLayout.details.left)).toBeLessThanOrEqual(1);
    expect(detailLayout.editButton.width).toBeLessThan(detailLayout.details.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await expect.poll(async () => {
    const detailEnd = await firstCar.locator('.settlement-cost-list').evaluate(element => element.getBoundingClientRect().bottom);
    const nextHeadingTop = (await nextCar.locator('.settlement-car-toggle .settlement-car-name').boundingBox()).y;
    return nextHeadingTop - detailEnd;
  }).toBeGreaterThanOrEqual(0);
});

test('one payment category shows only its own details', async ({ page }) => {
  const car = page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者D車/ }) });
  const amounts = car.locator('.settlement-car-amounts');
  await expect(amounts.locator('.settlement-car-amount-label')).toHaveText(['全額集金から']);
  await expect(amounts.locator('.settlement-car-amount-value')).toHaveCount(0);
  await expect(car.locator('.settlement-car-total strong')).toHaveText(/¥[\d,]+/);
  await car.getByRole('button', { name: /支払い内訳/ }).click();
  await expect(car.locator('.settlement-cost-group h4')).toHaveCount(0);
  await expect(car.getByText('割勘', { exact: true })).toHaveCount(0);
  await expect(car.getByText('部費', { exact: true })).toHaveCount(0);
  await expect(car.getByText('内訳に表示する費用はありません。', { exact: true })).toHaveCount(0);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const detailLayout = await car.locator('.settlement-car-details').evaluate(details => {
      const list = details.querySelector('.settlement-cost-list');
      const rect = element => element.getBoundingClientRect();
      const amount = details.querySelector('.settlement-cost-item-amount');
      const edit = details.querySelector('.settlement-car-edit-action');
      return { details: rect(details), list: rect(list), amount: rect(amount), edit: rect(edit), scrollWidth: document.documentElement.scrollWidth };
    });
    expect(Math.abs(detailLayout.details.right - detailLayout.list.right)).toBeLessThanOrEqual(1);
    expect(Math.abs(detailLayout.list.right - detailLayout.amount.right)).toBeLessThanOrEqual(1);
    expect(detailLayout.edit.width).toBeLessThan(detailLayout.details.width);
    expect(detailLayout.scrollWidth).toBeLessThanOrEqual(width);
  }
});

test('zero net payment preserves offsetting expense details', async ({ page }) => {
  const car = page.locator('.settlement-car').filter({ has: page.locator('.settlement-car-name', { hasText: /仮参加者D車/ }) });
  const amounts = car.locator('.settlement-car-amounts');
  await expect(car.locator('.settlement-car-total strong')).toHaveText('¥0');
  await expect(amounts.locator('.settlement-car-amount-label')).toHaveText(['集金分', '部費分']);
  await expect(amounts.locator('.settlement-car-amount-value')).toHaveText(['¥100', '−¥100']);
  await car.locator('.settlement-car-toggle').click();
  const itemGroups = car.locator('.settlement-cost-items');
  await expect(itemGroups).toHaveCount(2);
  for (const itemGroup of await itemGroups.all()) await expect(itemGroup).toHaveCSS('display', 'grid');
  await expect(car.locator('.settlement-cost-item').first()).toHaveCSS('display', 'flex');
  await expect(car.getByText('立替費用', { exact: true })).toBeVisible();
  await expect(car.getByText(/費用返金/)).toBeVisible();
  await expect(car.locator('.settlement-cost-group h4')).toHaveText(['集金分の内訳（¥100）', '部費分の内訳（−¥100）']);
  await expect(car.getByText('割勘', { exact: true })).toHaveCount(0);
  await expect(car.getByText('部費', { exact: true })).toHaveCount(0);
});

test('rounded negative zero is shown without a minus sign', async ({ page }) => {
  const car = page.locator('.settlement-car').filter({ has: page.locator('.settlement-car-name', { hasText: /仮参加者D車/ }) });
  await expect(car.locator('.settlement-car-total strong')).toHaveText('¥0');
  await expect(car.locator('.settlement-car-amounts')).toHaveCount(0);
  await car.locator('.settlement-car-toggle').click();
  await expect(car.getByText(/少額返金/)).toBeVisible();
  await expect(car.locator('.settlement-cost-item-amount')).toHaveText('¥0');
  await expect(car.locator('.settlement-cost-adjustment strong')).toHaveText('¥0');
  await openCarExpenseEditor(car);
  const editor = page.getByRole('dialog', { name: /仮参加者D車/ });
  const expenseSummary = editor.locator('.settlement-cost-summary').filter({ hasText: /少額返金/ });
  await expect(expenseSummary.locator('.settlement-cost-summary__amount')).toHaveText('¥0');
});

test('payment amounts fit narrow screens in both themes', async ({ page }) => {
  const car = page.locator('.settlement-car').filter({ has: page.locator('.settlement-car-name', { hasText: /とても長い確認用のレンタカー車名/ }) });
  const amounts = car.locator('.settlement-car-amounts');
  const disclosure = car.locator('.settlement-car-toggle');

  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    for (const width of [320, 374, 375, 390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const geometry = await amounts.evaluate(element => {
        const cells = [...element.querySelectorAll('.settlement-car-amount-category')].map(cell => {
          const bounds = cell.getBoundingClientRect();
          const label = cell.querySelector('.settlement-car-amount-label').getBoundingClientRect();
          const amount = cell.querySelector('.settlement-car-amount-value').getBoundingClientRect();
          return { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom, label, amount };
        });
        return { cells, width: element.getBoundingClientRect().width };
      });
      const [fontSize, numberFits, labelAndNumberContrast] = await page.evaluate(() => {
        const tile = document.querySelector('.settlement-vehicles-card');
        const background = getComputedStyle(tile).backgroundColor;
        const label = document.querySelector('.settlement-car-amount-label');
        const amount = document.querySelector('.settlement-car-amount-value');
        return [
          Number.parseFloat(getComputedStyle(label).fontSize),
          [...document.querySelectorAll('.settlement-car-amount-value')].every(element => element.scrollWidth <= element.clientWidth),
          [label, amount].map(element => ({ foreground: getComputedStyle(element).color, background })),
        ];
      });
      expect(fontSize).toBeGreaterThanOrEqual(14);
      expect(numberFits).toBe(true);
      for (const { foreground, background } of labelAndNumberContrast) expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(4.5);
      expect(await amounts.locator('.settlement-car-amount-label').allTextContents()).toEqual(['集金から', '部費から']);
      if (width < 375) {
        expect(geometry.cells[0].bottom).toBeLessThanOrEqual(geometry.cells[1].top);
        for (const cell of geometry.cells) {
          expect(Math.abs(cell.left - (await amounts.boundingBox()).x)).toBeLessThanOrEqual(1);
          expect(Math.abs(cell.amount.right - cell.right)).toBeLessThanOrEqual(1);
          expect(cell.label.bottom).toBeLessThanOrEqual(cell.amount.top);
        }
      } else if (width < 672) {
        for (const cell of geometry.cells) {
          expect(Math.abs(cell.left - (await amounts.boundingBox()).x)).toBeLessThanOrEqual(1);
          expect(cell.label.bottom).toBeLessThanOrEqual(cell.amount.top);
          expect(Math.abs(cell.amount.right - cell.right)).toBeLessThanOrEqual(1);
        }
      } else {
        expect(Math.abs((geometry.cells[0].right - geometry.cells[0].left) - (geometry.cells[1].right - geometry.cells[1].left))).toBeLessThanOrEqual(1);
        for (const cell of geometry.cells) {
          expect(Math.abs(cell.amount.right - cell.right)).toBeLessThanOrEqual(1);
          expect(Math.abs((cell.label.top + cell.label.bottom) / 2 - (cell.amount.top + cell.amount.bottom) / 2)).toBeLessThanOrEqual(4);
        }
      }
      await expect(car.locator('.settlement-car-name')).toHaveCSS('overflow-wrap', 'anywhere');
      await disclosure.click();
      await expect(car.getByText(/とても長い費用名を折り返して/)).toBeVisible();
      await expect(car.getByText(/¥23,456,789/)).toBeVisible();
      const detailLayout = await car.locator('.settlement-car-details').evaluate(details => {
        const list = details.querySelector('.settlement-cost-list');
        const rect = element => element.getBoundingClientRect();
        const names = [...details.querySelectorAll('.settlement-cost-item > span:first-child')];
        const amounts = [...details.querySelectorAll('.settlement-cost-item-amount, .settlement-cost-adjustment strong')];
        return {
          details: rect(details),
          list: rect(list),
          namesFit: names.every(element => element.scrollWidth <= element.clientWidth),
          amountsFit: amounts.every(element => element.scrollWidth <= element.clientWidth),
          pageFits: document.documentElement.scrollWidth <= innerWidth,
        };
      });
      expect(Math.abs(detailLayout.details.right - detailLayout.list.right)).toBeLessThanOrEqual(1);
      expect(detailLayout.namesFit).toBe(true);
      expect(detailLayout.amountsFit).toBe(true);
      expect(detailLayout.pageFits).toBe(true);
      await disclosure.click();
    }
  }
});

test('settlement memo stays summarized until lightweight inline editing is opened', async ({ page }) => {
  const memoCard = page.locator('.settlement-memo-card');
  await expect(memoCard.getByRole('heading', { name: '精算メモ', exact: true })).toHaveCount(0);
  await expect(memoCard.getByText('メモなし', { exact: true })).toHaveCount(0);
  await expect(memoCard.locator('textarea')).toHaveCount(0);
  const addMemo = memoCard.getByRole('button', { name: '精算メモを追加' });
  await addMemo.click();
  const textarea = memoCard.getByRole('textbox', { name: '精算メモ' });
  await expect(textarea).toBeFocused();
  await textarea.fill('下書き');
  await memoCard.getByRole('button', { name: 'キャンセル' }).click();
  await expect(memoCard.getByRole('heading', { name: '精算メモ', exact: true })).toHaveCount(0);
  await expect(addMemo).toBeFocused();
  await addMemo.click();
  await memoCard.getByRole('textbox', { name: '精算メモ' }).fill('高速料金は武内さんが立替済み。');
  await memoCard.getByRole('button', { name: '保存' }).click();
  await expect(memoCard.getByRole('button', { name: '編集', exact: true })).toBeFocused();
  await expect(memoCard.getByText('高速料金は武内さんが立替済み。', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: '精算', exact: true }).click();
  const savedMemo = page.locator('.settlement-memo-card');
  await expect(savedMemo.getByText('高速料金は武内さんが立替済み。', { exact: true })).toBeVisible();
  const editMemo = savedMemo.getByRole('button', { name: '編集', exact: true });
  await editMemo.click();
  await savedMemo.getByRole('textbox', { name: '精算メモ' }).fill('   \n');
  await savedMemo.getByRole('button', { name: '保存' }).click();
  await expect(savedMemo.getByRole('heading', { name: '精算メモ', exact: true })).toHaveCount(0);
  await expect(savedMemo.getByText('メモなし', { exact: true })).toHaveCount(0);
  await expect(savedMemo.getByRole('button', { name: '精算メモを追加', exact: true })).toBeFocused();
  await expect(pageErrors.get(page)).toEqual([]);
});

test('collection summary groups collection and settlement settings with focus returning to launchers', async ({ page }) => {
  const collection = page.getByRole('region', { name: '参加者から集金', exact: true });
  const collectionTrigger = collection.getByRole('button', { name: '集金状況を見る', exact: true });
  const settingsTrigger = collection.getByRole('button', { name: '精算設定', exact: true });
  await expect(collection).toBeVisible();
  await expect(collection.getByText('1人あたりの集金額', { exact: true })).toBeVisible();
  await expect(collection.getByText(/¥[\d,]+/, { exact: true })).toBeVisible();
  await expect(page.locator('.settlement-vehicles-card').getByRole('button', { name: '精算設定', exact: true })).toHaveCount(0);

  await collectionTrigger.focus();
  await collectionTrigger.press('Enter');
  const collectionDialog = page.getByRole('dialog', { name: '集金状況', exact: true });
  await expect(collectionDialog.getByRole('tab', { name: 'すべて', exact: true })).toHaveAttribute('aria-selected', 'true');
  await collectionDialog.getByRole('button', { name: '閉じる', exact: true }).last().click();
  await expect(collectionTrigger).toBeFocused();

  await settingsTrigger.focus();
  await settingsTrigger.press('Enter');
  const settingsDialog = page.getByRole('dialog', { name: '精算設定を編集', exact: true });
  await expect(settingsDialog).toBeVisible();
  await settingsDialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(settingsTrigger).toBeFocused();
});

test('collection remains usable when participants have no cars', async ({ page }) => {
  await expect(page.locator('.settlement-car')).toHaveCount(0);
  await expect(page.locator('.settlement-vehicles-card').getByRole('heading', { name: '運転手への支払い', exact: true })).toHaveCount(0);
  await expect(page.locator('.settlement-cars-empty')).toContainText('車が登録されていません');
  const collection = page.getByRole('region', { name: '参加者から集金', exact: true });
  const trigger = collection.getByRole('button', { name: '集金状況を見る', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: '集金状況', exact: true });
  await expect(dialog.locator('.settlement-collection-row')).toHaveCount(1);
  await dialog.getByRole('button', { name: '閉じる', exact: true }).last().click();
  await expect(trigger).toBeFocused();
});

test('settlement without cars opens vehicle setup', async ({ page }) => {
  await expect(page.getByText('車が登録されていません', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '車割を開く', exact: true }).click();
  await expect(page.getByRole('tab', { name: '車割', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('region', { name: '車割', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '車を追加', exact: true })).toBeVisible();
  expect(pageErrors.get(page)).toEqual([]);
});

test('collection progress is hidden when nobody needs to pay', async ({ page }) => {
  const collection = page.getByRole('region', { name: '参加者から集金', exact: true });
  await expect(collection.locator('.settlement-collection-summary__progress')).toHaveCount(0);
  await expect(collection.getByText('全員が集金対象外です', { exact: true })).toBeVisible();
  await expect(collection.getByRole('button', { name: '精算設定', exact: true }).first()).toBeVisible();
  await collection.getByRole('button', { name: '集金状況を見る', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '集金状況', exact: true });
  await expect(dialog.getByText('集金不要', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);
  await dialog.getByRole('tab', { name: /未集金（\d+）/, exact: true }).click();
  await expect(dialog.getByText('未集金の人はいません', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '未集金の人をコピー', exact: true })).toHaveCount(0);
  await expect(collection.locator('.settlement-collection-summary__progress')).toHaveCount(0);
});

test('collection completion, cancellation, empty unpaid state, and focus follow the actual payer set', async ({ page }) => {
  const progress = page.locator('.settlement-collection-summary__progress');
  await page.getByRole('button', { name: '集金状況を見る', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '集金状況', exact: true });
  await dialog.getByRole('tab', { name: 'すべて', exact: true }).click();
  const checkboxes = await dialog.getByRole('checkbox').evaluateAll(nodes => nodes.map(node => ({ id: node.id, checked: node.checked })));
  const payerCount = checkboxes.length;
  for (const person of checkboxes.filter(person => !person.checked)) {
    await dialog.locator(`.settlement-collection-row__label[for="${person.id}"]`).click();
  }
  await expect(progress).toHaveText(`集金完了 ${payerCount} / ${payerCount}人`);
  await expect(dialog.getByRole('button', { name: '未集金の人をコピー', exact: true })).toHaveCount(0);

  const firstCheckbox = checkboxes[0];
  await dialog.locator(`.settlement-collection-row__label[for="${firstCheckbox.id}"]`).click();
  await expect(progress).toHaveText(`未集金 1人 / 対象 ${payerCount}人`);
  await dialog.getByRole('tab', { name: '未集金（1）', exact: true }).click();
  await expect(dialog.getByRole('button', { name: '未集金の人をコピー', exact: true })).toBeVisible();
  await expect(dialog.getByRole('checkbox')).toHaveCount(1);
  await dialog.locator(`.settlement-collection-row__label[for="${firstCheckbox.id}"]`).click();
  await expect(progress).toHaveText(`集金完了 ${payerCount} / ${payerCount}人`);
  await expect(dialog.getByText('未集金の人はいません', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '未集金の人をコピー', exact: true })).toHaveCount(0);
  await expect(dialog.locator('.cds--content-switcher-btn[aria-selected="true"]')).toBeFocused();
});

test('paid participant rows stay identifiable when another person recorded the collection', async ({ page }) => {
  await page.getByRole('button', { name: '集金状況を見る', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '集金状況', exact: true });
  const rowFor = name => dialog.locator('.settlement-collection-row').filter({ hasText: name });
  const checkboxFor = name => dialog.getByRole('checkbox', { name: `${name}の集金を記録`, exact: true });

  await dialog.getByRole('tab', { name: 'すべて', exact: true }).click();
  for (const name of ['仮参加者B', '仮参加者C']) {
    await expect(rowFor(name)).toContainText(name);
    await expect(checkboxFor(name)).toBeChecked();
  }
  await dialog.getByRole('tab', { name: /未集金（\d+）/, exact: true }).click();
  await expect(checkboxFor('仮参加者B')).toHaveCount(0);
  await expect(checkboxFor('仮参加者C')).toHaveCount(0);
  await expect(checkboxFor('仮参加者E')).toBeVisible();

  await dialog.getByRole('tab', { name: 'すべて', exact: true }).click();
  await rowFor('仮参加者B').locator('.settlement-collection-row__label').click();
  await expect(checkboxFor('仮参加者B')).not.toBeChecked();
  await expect(rowFor('仮参加者B')).toContainText('未集金');

  await dialog.getByRole('tab', { name: /未集金（\d+）/, exact: true }).click();
  await expect(checkboxFor('仮参加者B')).toBeVisible();
  await expect(checkboxFor('仮参加者B')).not.toBeChecked();
  await rowFor('仮参加者B').locator('.settlement-collection-row__label').click();
  await dialog.getByRole('tab', { name: 'すべて', exact: true }).click();
  await expect(checkboxFor('仮参加者B')).toBeChecked();
  await expect(rowFor('仮参加者B')).toContainText('仮参加者B');
});

test('recording a collection shows a success toast', async ({ page }) => {
  await page.getByRole('button', { name: '集金状況を見る', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '集金状況', exact: true });
  await dialog.getByRole('tab', { name: 'すべて', exact: true }).click();
  const checkbox = dialog.getByRole('checkbox').nth(1);
  const payerCount = await dialog.getByRole('checkbox').count();
  await expect(dialog.getByText('集金不要', { exact: true })).toHaveCount(2);
  const progress = page.locator('.settlement-collection-summary__progress');
  await expect(progress).toHaveText(`未集金 ${payerCount - 1}人 / 対象 ${payerCount}人`);
  await expect(checkbox).not.toBeChecked();
  const checkboxId = await checkbox.getAttribute('id');
  await startNoticeCapture(page);
  await dialog.locator(`label.settlement-collection-row__label[for="${checkboxId}"]`).click();
  await expect(checkbox).toBeChecked();
  await expect(page.locator('.notification-region')).toContainText('仮参加者Cを集金済みにしました。');
  await expect(progress).toHaveText(`未集金 ${payerCount - 2}人 / 対象 ${payerCount}人`);
  await dialog.locator(`label.settlement-collection-row__label[for="${checkboxId}"]`).click();
  await expect(progress).toHaveText(`未集金 ${payerCount - 1}人 / 対象 ${payerCount}人`);
});

test('vehicle rows separate expense editing, full-width amounts and a labeled disclosure', async ({ page }) => {
  const vehicles = page.locator('.settlement-vehicles-card');
  await expect(vehicles.locator('.cds--accordion')).toHaveCount(1);
  const first = vehicles.locator('.settlement-car').nth(0);
  const second = vehicles.locator('.settlement-car').nth(1);
  const firstToggle = first.locator('.settlement-car-toggle');
  const secondToggle = second.locator('.settlement-car-toggle');
  await expect(firstToggle).toContainText('仮参加者A車');
  await expect(firstToggle).toContainText(/¥[\d,]+/);
  await expect(secondToggle).toContainText('仮参加者D車');
  await expect(secondToggle).toContainText(/¥[\d,]+/);
  await expect(firstToggle.locator('.settlement-car-name')).toHaveText('仮参加者A車');
  await expect(firstToggle.locator('.settlement-car-total strong')).toContainText(/¥[\d,]+/);
  const describedBy = (await firstToggle.getAttribute('aria-describedby')).split(/\s+/);
  expect(describedBy).toHaveLength(2);
  expect(describedBy).not.toContain('settlement-car-0-total');
  for (const id of describedBy) {
    const amountCategory = first.locator(`#${id}`);
    await expect(amountCategory).toBeVisible();
    await expect(amountCategory).toContainText(id.endsWith('-split') ? '集金から' : '部費から');
  }
  await expect(firstToggle).toHaveAttribute('aria-expanded', 'false');
  const panelId = await firstToggle.getAttribute('aria-controls');
  expect(panelId).toBeTruthy();
  await expect(first.locator(`#${panelId}`)).toHaveCount(1);
  const arrow = firstToggle.locator('.cds--accordion__arrow');
  const layout = await first.evaluate(car => {
    const bounds = selector => {
      const rect = car.querySelector(selector).getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, centerY: rect.top + rect.height / 2 };
    };
    return { name: bounds('.settlement-car-name'), total: bounds('.settlement-car-total'), amounts: bounds('.settlement-car-amounts'), toggle: bounds('.settlement-car-toggle'), arrow: bounds('.cds--accordion__arrow') };
  });
  expect(layout.name.top).toBeGreaterThanOrEqual(layout.toggle.top);
  expect(layout.total.top).toBeGreaterThanOrEqual(layout.toggle.top);
  expect(layout.name.right).toBeLessThanOrEqual(layout.arrow.left);
  expect(layout.total.right).toBeLessThanOrEqual(layout.arrow.left);
  expect(layout.amounts.top).toBeGreaterThanOrEqual(layout.toggle.bottom - 1);
  const collapsedArrowTransform = await arrow.evaluate(element => getComputedStyle(element).transform);
  await firstToggle.focus();
  await page.keyboard.press('Enter');
  await expect(firstToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(first.locator(`#${panelId}`)).toBeVisible();
  await expect.poll(() => arrow.evaluate(element => getComputedStyle(element).transform)).not.toBe(collapsedArrowTransform);
  await secondToggle.click();
  await expect(firstToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(secondToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(first.locator('.settlement-car-amounts')).toContainText('¥');
  await firstToggle.focus();
  await page.keyboard.press('Space');
  await expect(firstToggle).toHaveAttribute('aria-expanded', 'false');
  expect(pageErrors.get(page)).toEqual([]);
});

test('vehicle rows record payments while keeping expense editing inside the disclosure', async ({ page }) => {
  const car = page.locator('.settlement-car').first();
  await expect(car.getByText('支払済み', { exact: true })).toBeVisible();
  await expect(car.getByRole('button', { name: /の支払い記録を取り消す$/ })).toBeVisible();
  await expect(car.getByRole('button', { name: '支払い済みにする', exact: true })).toHaveCount(0);
  await expect(car.getByRole('button', { name: /その他の操作/ })).toHaveCount(0);
  const toggle = car.locator('.settlement-car-toggle');
  const expense = car.getByRole('button', { name: /の費用を編集$/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(expense).toHaveCount(0);
  await toggle.focus();
  await page.keyboard.press('Tab');
  await expect(car.getByRole('button', { name: /の支払い記録を取り消す$/ })).toBeFocused();
  await toggle.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(expense).toBeVisible();
  await expect(expense).toHaveClass(/cds--btn--ghost/);
  await expect(expense.locator('.cds--btn__icon')).toHaveCount(0);
  expect(await expense.evaluate(button => button.closest('h3'))).toBeNull();
  await expense.click();
  const editor = page.getByRole('dialog');
  await editor.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();
  await expect(expense).toBeFocused();
  await toggle.click();
  await expect(expense).not.toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('settlement WebKit text and control size audit', async ({ page }, testInfo) => {
  async function capture(label, screenshot) {
    const sizes = await page.evaluate(() => {
      const visible = element => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
      };
      const modal = [...document.querySelectorAll('.cds--modal.is-visible')].at(-1);
      const root = modal || document.querySelector('.settlement-page');
      const buttons = [...root.querySelectorAll('button')].filter(visible).map(button => {
        const rect = button.getBoundingClientRect();
        const label = (button.innerText || button.getAttribute('aria-label') || button.title || '').trim().replace(/\s+/g, ' ');
        return { label, height: Math.round(rect.height), width: Math.round(rect.width), fontSize: Number.parseFloat(getComputedStyle(button).fontSize), iconOnly: !button.innerText.trim() && !!button.querySelector('svg'), nonInteractive: button.classList.contains('cds--progress-step-button--unclickable'), focusSentinel: label === 'Focus sentinel' };
      });
      const textNodes = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const text = node.textContent.trim().replace(/\s+/g, ' ');
        if (!text || !visible(node.parentElement)) continue;
        textNodes.push({ text: text.slice(0, 55), tag: node.parentElement.tagName.toLowerCase(), fontSize: Number.parseFloat(getComputedStyle(node.parentElement).fontSize) });
      }
      const iconTargets = buttons.filter(button => button.iconOnly).map(({ label, height, width }) => ({ label, height, width }));
      const menuItems = [...document.querySelectorAll('.cds--overflow-menu-options__btn')].filter(visible).map(item => ({
        label: (item.innerText || item.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' '),
        height: Math.round(item.getBoundingClientRect().height),
        fontSize: Number.parseFloat(getComputedStyle(item).fontSize),
      }));
      return {
        buttonCount: buttons.length,
        textCount: textNodes.length,
        smallestButtonText: buttons.filter(button => button.label && !button.iconOnly && !button.focusSentinel && button.fontSize < 14),
        smallestButtons: buttons.filter(button => !button.nonInteractive && !button.focusSentinel && button.height < 32),
        iconTargetsBelow44: iconTargets.filter(target => target.height < 44 || target.width < 44),
        menuItems,
        smallestText: textNodes.filter(node => node.fontSize < 12).sort((a, b) => a.fontSize - b.fontSize).slice(0, 12),
        inputs: [...root.querySelectorAll('input,textarea')].filter(visible).map(input => ({ id: input.id, fontSize: Number.parseFloat(getComputedStyle(input).fontSize), height: Math.round(input.getBoundingClientRect().height) })),
      };
    });
    console.log(`SETTLEMENT_SIZE_AUDIT ${testInfo.project.name} ${label} ${JSON.stringify(sizes)}`);
    expect(sizes.smallestButtonText).toEqual([]);
    expect(sizes.smallestButtons).toEqual([]);
    expect(sizes.smallestText).toEqual([]);
    if (testInfo.project.name === 'webkit-mobile') {
      expect(sizes.iconTargetsBelow44).toEqual([]);
      if (sizes.menuItems.length) {
        expect(sizes.menuItems.every(item => item.height >= 47 && item.fontSize >= 16)).toBe(true);
      }
      expect(sizes.inputs.filter(input => input.height > 2).every(input => input.fontSize >= 16)).toBe(true);
    }
    if (screenshot) await page.screenshot({ path: testInfo.outputPath(screenshot), animations: 'disabled' });
    return sizes;
  }

  await capture('overview', 'settlement-overview.png');
  await page.getByRole('button', { name: '集金状況を見る' }).click();
  await capture('collection', 'settlement-collection.png');
  await page.locator('.settlement-collection-modal .cds--modal-footer button').last().click();

  await openCarExpenseEditor(page.locator('.settlement-car').first());
  const dialog = page.getByRole('dialog', { name: /^仮参加者A車：/ });
  await capture('expense-list', 'settlement-expense-list.png');
  await dialog.getByRole('button', { name: 'ガソリン代の計算条件を編集' }).click();
  await capture('expense-edit-action');
  await capture('movement-settings', 'settlement-movement.png');
  await dialog.getByRole('button', { name: 'Googleマップで距離を確認' }).click();
  await expect(dialog.locator('.distance-guide__step')).toHaveCount(4);
  await capture('distance-guide', 'settlement-distance-guide.png');
  await dialog.getByRole('button', { name: '戻る', exact: true }).click();
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await dialog.getByRole('button', { name: '駐車代を編集' }).click();
  await capture('expense-edit');
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await dialog.getByRole('button', { name: '新しい費用を追加', exact: true }).click();
  await capture('expense-fields', 'settlement-extra.png');
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await dialog.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();

  await page.getByRole('button', { name: '精算設定' }).click();
  const settings = page.getByRole('dialog', { name: '精算設定を編集' });
  await capture('settings-method', 'settlement-settings.png');
  await settings.getByRole('button', { name: '次へ' }).click();
  await capture('settings-reward');
  await settings.getByRole('button', { name: '次へ' }).click();
  await capture('settings-collection-rules');
  await settings.getByRole('button', { name: 'キャンセル' }).click();

  await page.getByRole('button', { name: '精算メモを追加' }).click();
  await capture('memo-editor');
  await page.getByRole('button', { name: 'キャンセル' }).click();
});
