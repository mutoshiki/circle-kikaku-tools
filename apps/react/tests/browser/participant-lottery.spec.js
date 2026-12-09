import { test, expect } from '@playwright/test';
import { fixture } from '../reference.mjs';
import { createRoomStore } from '../../src/store/room-store.js';
import { createTemplateWorkspace, workspaceCacheKey } from '../../src/services/project-workspace.js';
const roomId='LOTTERY-BROWSER'; const key=`sanpo-react:v1:${roomId}:room`;
const initial=structuredClone(createRoomStore({initial:fixture}).getSnapshot());
initial.participants={};initial.participantTombstones={};initial.settlement={};
for(const allocation of Object.values(initial.allocations)){allocation.groups={};allocation.placements={};}
initial.meta={applicationSync:{kind:'formApplicationSync',version:2,applicants:{a:{name:'運転手A',canDrive:true,capacity:2},b:{name:'運転手B',canDrive:true,capacity:1},c:{name:'応募者C',grade:2},d:{name:'応募者D',grade:3}}}};
async function start(page){
 await page.addInitScript(({key,initial})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(initial));},{key,initial});
 await page.goto(`/?room=${roomId}&view=participants`);
 await page.getByRole('button',{name:'参加者を抽選',exact:true}).click();
}
test('lottery draft uses seats, keeps drivers, permits reviewed adjustments and saves only on confirmation',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await start(page);
 for(const colorScheme of ['light','dark']){
  await page.emulateMedia({colorScheme});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.getByRole('checkbox',{name:'運転手Bの車を使う',exact:true}).uncheck({force:true});
 await expect(page.getByLabel('参加人数',{exact:true})).toHaveValue('3');
 await expect(page.getByRole('checkbox',{name:'運転手Aを固定（運転手）',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'抽選する',exact:true}).click();
 await expect(page.getByRole('checkbox',{name:'運転手Aを参加者に含める',exact:true})).toBeChecked();
 const snapshot=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
 expect(Object.keys(snapshot.participants||{})).toHaveLength(0);
 await page.getByRole('button',{name:'名簿へ戻る',exact:true}).click();
 await expect(page.getByRole('button',{name:'参加者を抽選',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'参加者を抽選',exact:true}).click();
 await page.getByRole('checkbox',{name:'運転手Bの車を使う',exact:true}).uncheck({force:true});
 await page.getByRole('button',{name:'抽選する',exact:true}).click();
 await page.getByRole('button',{name:'再抽選',exact:true}).click();
 await page.getByRole('button',{name:'参加者を確定',exact:true}).click();
 const confirm=page.getByRole('dialog',{name:'参加者を確定しますか？',exact:true});
 await confirm.getByRole('button',{name:'キャンセル',exact:true}).click();
 await expect(page.getByRole('button',{name:'参加者を確定',exact:true})).toBeFocused();
 await page.getByRole('button',{name:'参加者を確定',exact:true}).click();
 await page.getByRole('dialog').getByRole('button',{name:'確定する',exact:true}).click();
 await expect(page.getByText('確定済み',{exact:true})).toBeVisible();
 await page.reload();
 const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
 expect(Object.keys(saved.participants)).toHaveLength(3);
 expect(Object.values(saved.participants).some(p=>p.name==='運転手A')).toBe(true);
 expect(Object.keys(saved.allocations.car.groups)).toHaveLength(1);
 expect(errors).toEqual([]);
});
test('missing capacity and invalid counts block drawing; changes discard the old result',async({page})=>{
 await start(page);
 await page.getByLabel('運転手Aの同乗可能人数',{exact:true}).fill('');
 await expect(page.getByRole('button',{name:'抽選する',exact:true})).toBeDisabled();
 await page.getByLabel('運転手Aの同乗可能人数',{exact:true}).fill('0');
 await page.getByLabel('参加人数',{exact:true}).fill('1');
 await expect(page.getByRole('button',{name:'抽選する',exact:true})).toBeDisabled();
 await page.getByLabel('参加人数',{exact:true}).fill('4');
 await expect(page.getByText('参加人数が車の乗車可能人数を超えています',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'抽選する',exact:true}).click();
 await expect(page.getByRole('region',{name:'抽選結果',exact:true})).toBeVisible();
 await page.getByLabel('参加人数',{exact:true}).fill('3');
 await expect(page.getByRole('region',{name:'抽選結果',exact:true})).toHaveCount(0);
});
test('tab editor is a permanent tab with keyboard navigation even when every tool is hidden',async({page})=>{
 const workspace=createTemplateWorkspace({templateId:'personal'});
 for(const tool of Object.values(workspace.tools))tool.pinned=false;
 await page.addInitScript(({key,workspace})=>localStorage.setItem(key,JSON.stringify(workspace)),{key:workspaceCacheKey('LOTTERY-TABS'),workspace});
 await page.goto('/?room=LOTTERY-TABS&view=tools');
 const edit=page.getByRole('tab',{name:'タブを編集',exact:true});
 await expect(edit).toHaveAttribute('aria-selected','true');
 await expect(page.getByRole('tab')).toHaveCount(1);
 await page.getByRole('button',{name:'その他の操作',exact:true}).click();
 await expect(page.getByRole('menuitem',{name:'タブを編集',exact:true})).toHaveCount(0);
 await page.keyboard.press('Escape');
 await page.getByRole('checkbox',{name:'参加者',exact:true}).check({force:true});
 const participants=page.getByRole('tab',{name:'参加者',exact:true});
 await expect(participants).toBeVisible();
 await edit.focus();await page.keyboard.press('ArrowLeft');await page.keyboard.press('Enter');
 await expect(participants).toHaveAttribute('aria-selected','true');
});

test('zero-person confirmation has its own empty state',async({page})=>{
 await start(page);
 for(const name of ['運転手Aの車を使う','運転手Bの車を使う']) await page.getByRole('checkbox',{name,exact:true}).uncheck({force:true});
 await page.getByLabel('参加人数',{exact:true}).fill('0');
 await page.getByRole('button',{name:'抽選する',exact:true}).click();
 await page.getByRole('button',{name:'参加者を確定',exact:true}).click();
 await page.getByRole('dialog').getByRole('button',{name:'確定する',exact:true}).click();
 await expect(page.getByText('参加者は0人で確定しています。「参加者を抽選」から変更できます。',{exact:true})).toBeVisible();
});
