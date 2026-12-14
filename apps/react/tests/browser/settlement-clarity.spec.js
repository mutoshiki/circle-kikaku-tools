import { test, expect } from '@playwright/test';
import { fixture } from '../reference.mjs';
async function open(page, edit = () => {}) {
 const room = structuredClone(fixture); edit(room);
 await page.addInitScript(room=>{const key='sanpo-react:v1:CLARITY:room';if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(room));},room);
 await page.goto('/?room=CLARITY&view=seisan');
}
test('collection, payment cancellation in details, totals and reload',async({page})=>{await open(page,room=>{room.settlement.driverPaid={};});const car=page.locator('.settlement-car').first();await car.getByRole('button',{name:'支払いを記録',exact:true}).click();await expect(car.getByText(/受け渡し済み/)).toBeVisible();await page.reload();await expect(car.getByText(/受け渡し済み/)).toBeVisible();await car.locator('.settlement-car-toggle').click();await expect(car.getByText('費用小計')).toBeVisible();await car.getByRole('button',{name:'受け渡し履歴を確認'}).click();await page.getByRole('dialog',{name:/受け渡し記録/}).getByRole('button',{name:/の記録を取り消す/}).click();await expect(car.getByRole('button',{name:'支払いを記録',exact:true})).toBeVisible();await page.getByRole('button',{name:'精算全体の内訳',exact:true}).click();await expect(page.getByText('集金予定額',{exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);});
test('unentered expenses are provisional, existing records can be cancelled',async({page})=>{await open(page,room=>{room.settlement.cars={};room.settlement.driverReward='0';room.settlement.driverCollectionOffset=false;});await expect(page.getByText(/人（暫定）/)).toBeVisible();const car=page.locator('.settlement-car').first();await car.getByRole('button',{name:'記録金額を確認',exact:true}).click();const dialog=page.getByRole('dialog',{name:/受け渡し記録/});await dialog.getByRole('spinbutton').fill('0');await dialog.getByRole('button',{name:'金額を確認して保存'}).click();await expect(car.getByRole('button',{name:/費用を入力/})).toBeVisible();await expect(car.getByRole('button',{name:'支払いを記録',exact:true})).toHaveCount(0);});
test('explicit zero and negative transfer direction',async({page})=>{
 await open(page,room=>{room.settlement.driverReward='0';room.settlement.cars={'仮参加者A':{dist:'0',eco:'10',price:'170',extras:[]},'仮参加者D':{dist:'100',eco:'10',price:'170',extras:[]}};room.settlement.driverPaid={};});
 const car=page.locator('.settlement-car').first();
 await expect(car.getByText('運転手から受け取る額',{exact:true})).toBeVisible();
 await car.getByRole('button',{name:'受け取りを記録',exact:true}).click();
 await expect(car.getByText(/受け渡し済み/)).toBeVisible();
});
test('explicit zero is payment unnecessary and records can be complete',async({page})=>{
 await open(page,room=>{room.settlement.driverReward='0';room.settlement.driverCollectionOffset=false;room.settlement.cars=Object.fromEntries(room.cars.map(c=>[c.name,{dist:'0',eco:'10',price:'170',extras:[]}]));room.settlement.paid={};room.settlement.driverPaid={};});
 await expect(page.getByText('支払い不要',{exact:true})).toHaveCount(2);
 await expect(page.getByText('精算が完了しました',{exact:true})).toBeVisible();
});
import { createSettlementDomain } from '../../src/domain/generated/settlement.js';
import { createProjectDomain } from '../../src/services/project-domain.js';
test('five full vehicles remain usable without horizontal overflow',async({page},testInfo)=>{
 const room=createProjectDomain({settlement:createSettlementDomain()}).createSampleAppData({carCount:5});
 room.settlement.driverPaid={};
 await page.addInitScript(room=>localStorage.setItem('sanpo-react:v1:FIVE-CARS:room',JSON.stringify(room)),room);
 await page.goto('/?room=FIVE-CARS&view=seisan');
 await expect(page.locator('.settlement-car')).toHaveCount(5);
 await page.getByRole('button',{name:'精算全体の内訳',exact:true}).click();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:testInfo.outputPath('five-cars.png'),fullPage:true});
});

test('expense warnings expose a correction action outside the disclosure',async({page})=>{
 await open(page,room=>{room.settlement.cars['仮参加者A'].eco='';});
 const car=page.locator('.settlement-car').first();
 await expect(car.locator('.settlement-car-toggle')).toHaveAttribute('aria-expanded','false');
 await car.getByRole('button',{name:'仮参加者A車の費用を確認',exact:true}).click();
 await expect(page.getByRole('dialog',{name:/仮参加者A車/})).toBeVisible();
});
