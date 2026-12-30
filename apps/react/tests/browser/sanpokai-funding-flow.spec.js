import { test, expect } from '@playwright/test';
import { createEventWorkspace, projectEventTypeCacheKey, workspaceCacheKey } from '../../src/services/project-workspace.js';
import { createNormalLotteryRoom, normalDriverNames } from '../helpers/normal-lottery-room.mjs';
import { collectionDialog, collectionRow, collect, correctActual, cancelCollection } from './transfer-actions.js';

for (const fundingMode of ['later', 'same-day', 'zero']) {
  test(`a ski organizer can finish settlement with ${fundingMode} club funds`, async ({ page: index, context }) => {
    const projectName = '架空のスキー企画';
    const driver = '架空 運転手';
    const passenger = '架空 参加者';
    await context.addInitScript(() => {
      let copied = '';
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { async writeText(value) { copied = value; }, async readText() { return copied; } },
      });
    });

    await index.goto('/');
    const creation = index.waitForEvent('popup');
    await index.getByRole('link', { name: '新しい企画を作成', exact: true }).click();
    const page = await creation;
    const openSettlementTask = label => page.getByRole('navigation', { name: '精算の作業', exact: true })
      .getByRole('tab', { name: label, exact: true }).click();
    await page.getByRole('textbox', { name: '企画名（任意）' }).fill(projectName);
    await page.locator('label[for="project-type-ski"]').click();
    await page.getByRole('button', { name: '企画を作成', exact: true }).click();
    await expect(page).toHaveURL(/[?&]room=[A-Z0-9]{8}/);
    const projectUrl = new URL(page.url());
    const roomId = projectUrl.searchParams.get('room');
    expect(roomId).toMatch(/^[A-Z0-9]{8}$/);

    await page.getByRole('button', { name: '既に別のGoogleフォームで募集した場合はこちら' }).click();
    const importDialog = page.getByRole('dialog', { name: '参加者を登録' });
    await importDialog.getByText('参加が決まった人', { exact: true }).click();
    await importDialog.getByRole('textbox', { name: '回答表', exact: true }).fill('氏名\t学年\t車出し\n' + driver + '\t3\t可\n' + passenger + '\t2\tいいえ');
    await importDialog.getByRole('button', { name: '読み取り結果を確認' }).click();
    await expect(importDialog.getByText(driver, { exact: true })).toBeVisible();
    await expect(importDialog.getByText(passenger, { exact: true })).toBeVisible();
    await importDialog.getByRole('button', { name: '参加者を登録', exact: true }).click();
    await page.getByRole('link', { name: '企画ホームへ' }).click();
    await page.getByRole('button', { name: '車割を作る', exact: true }).click();
    await page.getByRole('button', { name: 'ランダムに割り当てる', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '割り当てる', exact: true }).click();
    await expect(page.getByText('全員割り当て済み', { exact: true })).toBeVisible();

    await page.getByRole('link', { name: '企画ホームへ' }).click();
    await page.getByRole('button', { name: '車の費用を入力する', exact: true }).click();
    await page.getByRole('button', { name: /の費用を入力$/ }).first().click();
    const expense = page.getByRole('dialog');
    await expense.getByRole('button', { name: /ガソリン代の計算条件を(?:入力|編集)/ }).click();
    await expense.getByLabel('移動距離（km）').fill('100');
    await expense.getByLabel('燃費（km/L）').fill('10');
    await expense.getByLabel('ガソリン単価（円/L）').fill('200');
    await expense.getByRole('button', { name: '保存', exact: true }).click();
    if (fundingMode !== 'zero') {
      await expense.getByRole('button', { name: '新しい費用を追加' }).click();
      await expense.getByLabel('費用名').fill('架空の駐車場代');
      await expense.getByLabel('金額（円）').fill('1200');
      await expense.getByRole('radio', { name: '部費', exact: true }).check({ force: true });
      await expense.getByRole('button', { name: '保存', exact: true }).click();
    }
    await expense.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();

    await page.getByRole('button', { name: '費用と精算額を確認した' }).click();
    await openSettlementTask('集金・返金');
    await page.getByRole('button', { name: '集金を記録する' }).click();
    const collection = collectionDialog(page);
    await collection.getByRole('tab', { name: /^未精算（/ }).click();
    await collect(page, passenger);
    await expect(collection.getByRole('button', { name: '集金を記録', exact: true })).toHaveCount(0);
    await collection.getByRole('button', { name: '閉じる', exact: true }).last().click();

    const funding = page.locator('#settlement-funding');
    await openSettlementTask('部費');
    if (fundingMode === 'zero') {
      await expect(funding.getByRole('status')).toHaveText('部費の受け取りは不要です');
      await expect(funding.getByRole('button', { name: /受取額を記録|LINE用の文面/ })).toHaveCount(0);
      await openSettlementTask('支払い');
      await page.getByRole('button', { name: '支払いを記録', exact: true }).click();
      await expect(page.getByRole('region', { name: '精算', exact: true }).getByText('精算が完了しました', { exact: true })).toBeVisible();
      return;
    }
    if (fundingMode === 'same-day') {
      await funding.getByRole('button', { name: '手元にある・受取額を記録' }).click();
      await funding.getByLabel('これまでに受け取った部費の合計（円）').fill('1200');
      await funding.getByRole('button', { name: '受取額を保存' }).click();
      await expect(funding.getByRole('status')).toHaveText('受け取り済み');
      await openSettlementTask('集金・返金');
      await page.getByRole('button', { name: '集金を記録する' }).click();
      await collection.getByRole('tab', { name: 'すべて', exact: true }).click();
      await correctActual(page, passenger, 500);
      await expect(collectionRow(page, passenger)).toContainText('受け渡し済み ¥500');
      await collect(page, passenger);
      await cancelCollection(page, passenger);
      await expect(collectionRow(page, passenger)).toContainText('受け渡し済み ¥500');
      await expect(collectionRow(page, passenger).getByRole('button', { name: '追加集金を記録', exact: true })).toBeVisible();
      await collection.getByRole('button', { name: '閉じる', exact: true }).last().click();
      await openSettlementTask('車の費用');
      await page.getByRole('button', { name: /の費用を編集$/ }).first().click();
      await expense.getByRole('button', { name: '新しい費用を追加' }).click();
      await expense.getByLabel('費用名').fill('追加の部費対象');
      await expense.getByLabel('金額（円）').fill('800');
      await expense.getByRole('radio', { name: '部費', exact: true }).check({ force: true });
      await expense.getByRole('button', { name: '保存', exact: true }).click();
      await expense.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();
      await expect(page.getByRole('button', { name: '費用と精算額を確認した' })).toBeVisible();
      await openSettlementTask('部費');
      await expect(funding.getByRole('status')).toHaveText('あと 800円 必要');
      await expect(funding.getByRole('button', { name: '後日受け取る・LINE用の文面を表示' })).toHaveCount(0);
      await openSettlementTask('車の費用');
      await page.getByRole('button', { name: '費用と精算額を確認した' }).click();
      await openSettlementTask('部費');
      await funding.getByRole('button', { name: '手元にある・受取額を記録' }).click();
      await funding.getByLabel('これまでに受け取った部費の合計（円）').fill('2000');
      await funding.getByRole('button', { name: '受取額を保存' }).click();
      await expect(funding.getByRole('status')).toHaveText('受け取り済み');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.reload();
      await openSettlementTask('部費');
      await expect(funding.getByRole('status')).toHaveText('受け取り済み');
      await openSettlementTask('集金・返金');
      await page.getByRole('button', { name: '集金を記録する' }).click();
      await collection.getByRole('tab', { name: 'すべて', exact: true }).click();
      await expect(collectionRow(page, passenger)).toContainText('受け渡し済み ¥500');
      await collect(page, passenger);
      await collection.getByRole('button', { name: '閉じる', exact: true }).last().click();
      await openSettlementTask('支払い');
      await page.getByRole('button', { name: '支払いを記録', exact: true }).click();
      await expect(page.getByRole('region', { name: '精算', exact: true }).getByText('精算が完了しました', { exact: true })).toBeVisible();
      return;
    }
    await funding.getByRole('button', { name: '後日受け取る・LINE用の文面を表示' }).click();
    const draft = await funding.getByRole('textbox', { name: 'LINE用の文面', exact: true }).inputValue();
    const shareUrl = new URL('/?room=' + roomId, projectUrl);
    expect(draft).toContain(projectName);
    expect(draft).toContain('1,200円');
    expect(draft).toContain(shareUrl.href);
    await funding.getByRole('button', { name: 'LINE用の文面をコピー', exact: true }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(draft);
    await funding.getByRole('button', { name: 'LINEで連絡した', exact: true }).click();
    await expect(funding.getByRole('status')).toContainText('LINE連絡済み・受け取り待ち');

    await index.reload();
    const projectRow = index.getByRole('listitem').filter({ hasText: projectName });
    const projectLink = projectRow.getByRole('link', { name: new RegExp(projectName + 'を開く') });
    await expect(projectLink).toHaveAttribute('href', new RegExp('room=' + roomId));
    await expect(projectRow.getByText(/部費の受け取り待ち/)).toBeVisible();
    const reopening = index.waitForEvent('popup');
    await projectLink.click();
    const later = await reopening;
    await later.getByRole('button', { name: '部費の受け取りを記録する', exact: true }).click();
    const reopenedFunding = later.locator('#settlement-funding');
    await expect(reopenedFunding.getByRole('status')).toContainText('LINE連絡済み・受け取り待ち');
    await reopenedFunding.getByRole('button', { name: '部費を受け取った', exact: true }).click();
    await reopenedFunding.getByLabel('これまでに受け取った部費の合計（円）').fill('1200');
    await reopenedFunding.getByRole('button', { name: '受取額を保存' }).click();
    await expect(reopenedFunding.getByRole('status')).toHaveText('受け取り済み');
    await later.getByRole('navigation', { name: '精算の作業', exact: true }).getByRole('tab', { name: '支払い', exact: true }).click();
    await later.getByRole('button', { name: '支払いを記録', exact: true }).click();
    await expect(later.locator('.settlement-transfer-summary').getByText(/受け渡し済み/)).toBeVisible();
    await later.getByRole('link', { name: '企画ホームへ' }).click();
    await expect(later.getByRole('region', { name: '今できる作業' }).getByText('精算が完了しました', { exact: true })).toBeVisible();
    await index.reload();
    await expect(projectRow.getByText('精算完了', { exact: true })).toBeVisible();
    expect(await later.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

for (const eventType of ['hike', 'ski', 'outing']) {
  test(`a typed organizer edits and refreshes the ${eventType} announcement`, async ({ page }) => {
    await page.addInitScript(() => {
      let copied = '';
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { async writeText(value) { copied = value; }, async readText() { return copied; } },
      });
    });
    const roomId = 'SANPOKAI-ANNOUNCEMENT-' + eventType;
    const room = createNormalLotteryRoom({ cars: 4 });
    room.meta.applicationSync.formUrl = 'https://docs.google.com/forms/d/e/SyntheticTestForm/viewform';
    room.meta.applicationSync.deadline = '2020-01-01';
    room.meta.applicationSync.responseCount = Object.keys(room.meta.applicationSync.applicants).length;
    await page.addInitScript(entries => {
      for (const [key, value] of entries) {
        if (!localStorage.getItem(key)) localStorage.setItem(key, value);
      }
    }, [
      [projectEventTypeCacheKey(roomId), eventType],
      [workspaceCacheKey(roomId), JSON.stringify(createEventWorkspace(eventType))],
      ['sanpo-react:v1:' + roomId + ':room', JSON.stringify(room)],
    ]);
    await page.goto('/?room=' + roomId);
    await page.getByRole('button', { name: '応募者を確認して参加者を決める', exact: true }).click();
    await page.getByRole('button', { name: '参加者を抽選', exact: true }).click();
    await page.getByRole('button', { name: '抽選する', exact: true }).click();
    await page.getByRole('button', { name: 'この20人で確定', exact: true }).click();
    await expect(page.getByText('確定済み', { exact: true })).toBeVisible();
    const launch = page.getByRole('button', { name: '発表文を作成', exact: true });
    await launch.press('Enter');
    const announcement = page.getByRole('dialog', { name: '参加者発表文を作成' });
    const body = announcement.getByRole('textbox', { name: '発表文（確認してからコピー）' });
    await expect(body).toBeFocused();
    const draft = await body.inputValue();
    for (const driver of normalDriverNames.slice(0, 4)) expect(draft).toContain('○' + driver);
    const confirmedNames = await page.evaluate(id => Object.values(JSON.parse(localStorage.getItem('sanpo-react:v1:' + id + ':room')).participants).map(person => person.name), roomId);
    for (const { name } of Object.values(room.meta.applicationSync.applicants)) {
      if (confirmedNames.includes(name)) expect(draft).toContain(name);
      else expect(draft).not.toContain(name);
    }
    expect(draft).not.toContain('サークルボックス前');
    const edited = draft.replace('集合時間：［記入］', '集合時間：08:40').replace('集合場所：［記入］', '集合場所：駅の東口').replace('補足：［必要に応じて記入］', '雨具を持参してください。');
    await body.fill(edited);
    await announcement.getByRole('button', { name: '発表文をコピー' }).press('Enter');
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(edited);
    await page.keyboard.press('Escape');
    await expect(announcement).toHaveCount(0);
    await expect(launch).toBeFocused();
    await page.getByRole('button', { name: 'もう一度抽選', exact: true }).click();
    await page.getByRole('spinbutton', { name: '参加人数', exact: true }).fill('19');
    await page.getByRole('button', { name: '抽選する', exact: true }).click();
    await page.getByRole('button', { name: 'この19人で確定', exact: true }).click();
    await page.getByRole('dialog', { name: '参加者を確定しますか？' }).getByRole('button', { name: '確定する', exact: true }).click();
    await launch.click();
    const copy = announcement.getByRole('button', { name: '発表文をコピー' });
    await expect(copy).toBeDisabled();
    await expect(body).toHaveValue(edited);
    await announcement.getByRole('button', { name: '最新の名簿で作り直す' }).press('Enter');
    await expect(body).toHaveValue(/参加者は19人です。/);
    await expect(copy).toBeEnabled();
    await announcement.getByText('前の下書きを見る', { exact: true }).click();
    await expect(announcement.getByRole('textbox', { name: '前の下書き', exact: true })).toHaveValue(edited);
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: '企画ホームへ', exact: true }).click();
    await expect(page.getByRole('button', { name: /発表文を(?:作る|編集・コピー)/ })).toBeVisible();
    const tasks = ['車割'];
    if (eventType === 'hike') tasks.push('班割', '登山計画書', '学務の引き継ぎ');
    for (const task of tasks) {
      await expect(page.getByRole('region', { name: '機能' }).getByRole('button', { name: task, exact: true })).toBeVisible();
    }
  });
}
