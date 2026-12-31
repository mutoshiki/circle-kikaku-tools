import {test,expect} from '@playwright/test';
import {fixture} from '../reference.mjs';
async function open(page,old=false){const initial=structuredClone(fixture);if(!old)initial.settlement.driverPaid={};await page.addInitScript(room=>{const key='sanpo-react:v1:TRANSFER-QA:room';if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(room));},initial);await page.goto('/?room=TRANSFER-QA&view=seisan');}
test('driver amount, cancellation and reload persist through the ordinary room',async({page})=>{
 await open(page);const car=page.locator('.settlement-car').first();
 await car.getByRole('button',{name:'支払いを記録',exact:true}).click();
 await expect(car.getByText(/受け渡し済み/)).toBeVisible();
 await page.reload();await expect(car.getByText(/受け渡し済み/)).toBeVisible();
 await car.locator('.settlement-car-toggle').click();await car.getByRole('button',{name:'受け渡し履歴を確認'}).click();
 const dialog=page.getByRole('dialog',{name:'仮参加者Aの受け渡し記録'});await expect(dialog).toBeVisible();await dialog.getByRole('button',{name:/の記録を取り消す/}).click();
 await expect(car.getByRole('button',{name:'支払いを記録',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('legacy amount is not guessed and can be confirmed explicitly',async({page})=>{
 await open(page,true);const car=page.locator('.settlement-car').first();await expect(car.getByText('以前の記録金額を確認してください')).toBeVisible();
 await car.getByRole('button',{name:'記録金額を確認',exact:true}).click();const dialog=page.getByRole('dialog');
 await expect(dialog.getByRole('button',{name:'金額を確認して保存'})).toBeDisabled();
 await dialog.getByRole('spinbutton',{name:'受け渡し済み額（円）'}).fill('1000');await dialog.getByRole('button',{name:'金額を確認して保存'}).click();
 await expect(car.getByText('受け渡し済み ¥1,000',{exact:true})).toBeVisible();await expect(car.getByText(/差額/)).toBeVisible();await expect(car.getByRole('button',{name:'追加支払いを記録',exact:true})).toBeFocused();
});
test('collection difference and refund controls are reachable',async({page})=>{
 await open(page);await page.getByRole('button',{name:'集金を記録する',exact:true}).click();const dialog=page.getByRole('dialog',{name:'集金状況',exact:true});
 const row=dialog.locator('.settlement-collection-row').filter({hasText:'仮参加者C'});await row.getByRole('button',{name:'集金を記録',exact:true}).click();
 await expect(row.getByText('集金済み',{exact:true})).toBeVisible();await row.getByRole('button',{name:'記録を確認',exact:true}).click();
 const record=page.getByRole('dialog',{name:'仮参加者Cの受け渡し記録'});await expect(record).toBeVisible();await record.getByRole('button',{name:'受け渡し済み額を訂正'}).click();
 await record.getByRole('spinbutton',{name:'受け渡し済み額（円）'}).fill('10000');await record.getByRole('button',{name:'金額を確認して保存'}).click();await expect(row.getByRole('button',{name:'返金を記録',exact:true})).toBeVisible();
});
import {createRoomStore} from '../../src/store/room-store.js';
import {transferView,prepareTransfer} from '../../src/services/settlement-transfers.js';
test('last participant deletion keeps historical refund controls accessible',async({page})=>{
 const store=createRoomStore({initial:fixture});const view=transferView(store.getSnapshot(),store.domain,'driver','仮参加者D');prepareTransfer(store,view);const room=structuredClone(store.getSnapshot());room.participants={};room.allocations.car.groups={};room.allocations.car.placements={};room.allocations.team.groups={};room.allocations.team.placements={};
 await page.addInitScript(room=>localStorage.setItem('sanpo-react:v1:ARCHIVED-QA:room',JSON.stringify(room)),room);await page.goto('/?room=ARCHIVED-QA&view=seisan');const archived=page.getByRole('region',{name:'対象外の受け渡し記録'});await expect(archived).toContainText('仮参加者D');await archived.getByRole('button',{name:'記録と返金を確認'}).click();const dialog=page.getByRole('dialog',{name:'仮参加者Dの受け渡し記録'});await expect(dialog.getByText('運転手から受け取る残額',{exact:true})).toBeVisible();await expect(dialog.getByText('実際にお金を受け渡したあとで、記録してください。',{exact:true})).toBeVisible();await dialog.getByRole('button',{name:'受け取りを記録',exact:true}).click();await expect(archived).toHaveCount(0);
});
test('a fee edit preserves historical amounts and creates a separate difference receipt',async({page})=>{
 await open(page);const car=page.locator('.settlement-car').first();await car.getByRole('button',{name:'支払いを記録',exact:true}).click();const actual=await car.getByText(/受け渡し済み/).textContent();await car.locator('.settlement-car-toggle').click();await car.getByRole('button',{name:/費用を編集$/}).click();const editor=page.getByRole('dialog',{name:/仮参加者A車/});await editor.getByRole('button',{name:'ガソリン代の計算条件を編集'}).click();await editor.getByLabel('移動距離（km）').fill('500');await editor.getByRole('button',{name:'保存',exact:true}).click();await editor.locator('.cds--modal-footer').getByRole('button',{name:'閉じる',exact:true}).click();await expect(car.getByText(/受け渡し済み/)).toHaveText(actual);await car.getByRole('button',{name:'追加支払いを記録',exact:true}).click();const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('sanpo-react:v1:TRANSFER-QA:room')).settlement.transferAccounts);expect(Object.values(Object.values(stored).find(account=>account.kind==='driver').events)).toHaveLength(2);
});
