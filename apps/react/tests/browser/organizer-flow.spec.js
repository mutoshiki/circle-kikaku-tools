import { test, expect } from '@playwright/test';
import { createNormalLotteryRoom, normalHostName, normalDriverNames } from '../helpers/normal-lottery-room.mjs';
import { createTemplateWorkspace, workspaceCacheKey } from '../../src/services/project-workspace.js';

for (const cars of [4,5]) test(`organizer remains fixed and badged in an ordinary full ${cars}-car room`,async({page})=>{
 const roomId=`ORGANIZER-${cars}-CARS`;const room=createNormalLotteryRoom({cars});
 const organizerName=cars===4 ? normalHostName : normalDriverNames[0];
 if(cars===4) {
  room.meta.participantSelectionConfirmed=true;
  room.meta.applicationSync.applicants.organizer={name:normalHostName,grade:3,canDrive:false,capacity:0,isOrganizer:true};
  const organizerId=Object.entries(room.participants).find(([,person])=>person.name===normalHostName)?.[0];
  room.meta.applicantParticipantIds={...(room.meta.applicantParticipantIds||{}),organizer:organizerId};
 }
 else room.meta.applicationSync.applicants['driver-1'].isOrganizer=true;
 await page.addInitScript(({roomId,room})=>{const key=`sanpo-react:v1:${roomId}:room`;if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(room));},{roomId,room});
 await page.goto(`/?room=${roomId}&view=participants`);
 const rosterRow=page.locator('.participant-row-copy').filter({hasText:organizerName});
 await expect(rosterRow.getByText('企画者',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:cars===4?'もう一度抽選':'参加者を抽選',exact:true}).click();
 await page.getByText('抽選条件を変更',{exact:true}).click();
 const fixed=page.getByRole('checkbox',{name:new RegExp(`${organizerName}を固定`)});
 await expect(fixed).toBeChecked();await expect(fixed).toBeDisabled();
 await page.getByRole('button',{name:'抽選する',exact:true}).click();
 const result=page.locator('.lottery-result-row').filter({hasText:organizerName});
 await expect(result.getByText('企画者',{exact:true})).toBeVisible();
 if(cars===5) await expect(result.getByText('運転手',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:`この${cars*5}人で確定`,exact:true}).click();
 await expect(page.getByText('確定済み',{exact:true})).toBeVisible();
 await page.reload();await expect(page.locator('.participant-row-copy').filter({hasText:organizerName}).getByText('企画者',{exact:true})).toBeVisible();
 await page.getByRole('tab',{name:'車割',exact:true}).click();
 await page.getByRole('button',{name:'ランダムに割り当てる',exact:true}).click();
 await page.getByRole('dialog').getByRole('button',{name:'割り当てる',exact:true}).click();
 await expect(page.getByText('全員割り当て済み',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

for(const partial of [false,true]) test(`optional organizer input stays collapsed and persists, with ${partial?'uncertain registration guidance':'queued submission'}`,async({page})=>{
 const roomId='ORGANIZER-CREATE';const room=createNormalLotteryRoom({cars:4});delete room.meta.applicationSync;
 const workspace=createTemplateWorkspace({templateId:'circle-event',now:1796800000000});
 await page.addInitScript(({roomId,room,workspace,workspaceKey,partial})=>{
   const key=`sanpo-react:v1:${roomId}:room`;if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(room));
   if(!localStorage.getItem(workspaceKey))localStorage.setItem(workspaceKey,JSON.stringify(workspace));
   window.__REACT_EXTERNAL_ADAPTERS__={prepareApplicationForm:async()=>({roomId,jobId:'a'.repeat(32),token:'h_'+'b'.repeat(64)}),formMakerSession:{prepare:async()=>({accepting:true}),listJobs:async()=>[],getJob:async()=>null,enqueue:async(input,options)=>{window.__organizerJob={input,options};return{...options,state:partial?'partial':'queued',...(partial?{result:{formId:'TestForm',formUrl:'https://docs.google.com/forms/d/e/TestForm/viewform',stepResults:{form:'completed',organizer:'unknown'}}}:{})};},getHandoffToken:()=>''}};
 },{roomId,room,workspace,workspaceKey:workspaceCacheKey(roomId),partial});
 await page.goto(`/?room=${roomId}&view=application-form`);
 const optIn=page.getByRole('checkbox',{name:'企画者として自分も参加する',exact:true});
 await expect(optIn).not.toBeChecked();await expect(page.locator('#organizer-name')).toHaveCount(0);
 if(partial) await optIn.press('Space');else await page.locator('label[for="include-organizer"]').click();await expect(optIn).toBeChecked();
 await page.getByRole('button',{name:'編集',exact:true}).click();
 for(const [field,value]of Object.entries({name:normalHostName,studentId:'TEST-0001',department:'架空学部',lineName:'やまもと'})) await page.locator(`#organizer-${field}`).fill(value);
 await page.locator('#organizer-grade').selectOption('3年');
 await page.locator('label[for="organizer-drive"]').click();await expect(page.getByRole('checkbox',{name:'車を出せる',exact:true})).toBeChecked();
 await page.locator('#organizer-carModel').fill('架空のテスト車');await page.locator('#organizer-capacity').fill('4');
 await expect(page.locator('#organizer-notes')).toBeHidden();
 if(partial) {await page.getByText('補足を入力（任意）',{exact:true}).click();await page.locator('#organizer-notes').fill('集合場所は駅前です。');await page.getByText('補足を入力（任意）',{exact:true}).click();await expect(page.locator('#organizer-notes')).toBeHidden();}
 await page.reload();await expect(page.locator('.form-maker-organizer__summary')).toContainText(normalHostName);await page.getByRole('button',{name:'編集',exact:true}).click();await expect(page.locator('#organizer-name')).toHaveValue(normalHostName);await expect(page.locator('#organizer-capacity')).toHaveValue('4');
 await page.getByText('日程・募集案内を追加（任意）',{exact:true}).click();
 const eventDate=page.getByLabel('実施日',{exact:true});const deadline=page.getByLabel('応募締切日',{exact:true});
 await expect(eventDate).toHaveAttribute('type','date');await expect(deadline).toHaveAttribute('type','date');
 await eventDate.fill('2026-10-20');await deadline.fill('2026-10-21');
 await expect(page.getByText('応募締切日は実施日以前の日付にしてください。',{exact:true})).toBeVisible();
 await deadline.fill('2026-10-20');await expect(page.getByText('応募締切日は実施日以前の日付にしてください。',{exact:true})).toHaveCount(0);
 await expect(eventDate).toHaveValue('2026-10-20');await expect(deadline).toHaveValue('2026-10-20');
 for(const colorScheme of ['light','dark']) {
  await page.emulateMedia({colorScheme});
  const fontSize=await page.locator('#organizer-name').evaluate(el=>Number.parseFloat(getComputedStyle(el).fontSize));
  expect(fontSize).toBeGreaterThanOrEqual(page.viewportSize().width<672?16:14);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.getByLabel('編集者のメールアドレス',{exact:true}).fill('editor@example.invalid');
 await page.getByRole('button',{name:'応募フォームを作成',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.__organizerJob)).toMatchObject({input:{eventDate:'2026-10-20',deadline:'2026-10-20',organizer:{name:normalHostName,studentId:'TEST-0001',grade:'3年',canDrive:true,capacity:'4'}}});
 if(partial) await expect(page.getByText('企画者の回答登録が完了していません。',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
