import { createRoomStore } from '../../src/store/room-store.js';

// Ordinary room data, created with the same commands and form metadata as real projects.
// No debug-sample route, sample runtime, or special persistence adapter is used.
export const normalDriverNames = ['佐藤 太郎', '鈴木 花子', '高橋 健', '田中 葵', '伊藤 大輔'];
export const normalHostName = '山本 直人';
const passengerNames = ['中村 美咲', '小林 翔太', '加藤 遥', '吉田 優', '山田 海斗', '渡辺 桜', '松本 陸', '井上 結衣', '木村 悠', '林 陽菜', '清水 颯太', '斎藤 真央', '山崎 拓海', '森 七海', '池田 蓮', '橋本 楓', '阿部 健太', '石川 彩', '山口 航', '石井 紬', '長谷川 亮', '岡田 凛', '近藤 遼', '藤田 咲'];

export function createNormalLotteryRoom({ cars = 4, extraApplicants = 5 } = {}) {
  const store = createRoomStore({ initial: {}, clock: { now: () => 1796800000000 } });
  store.command('rename', { name: `秋の日帰り登山（検証用・${cars}台）` });
  store.command('addParticipants', { people: [{ name: normalHostName, grade: 3 }] });
  const applicants = {};
  for (let i = 0; i < cars; i++) applicants[`driver-${i + 1}`] = { name: normalDriverNames[i], grade: 4, canDrive: true, capacity: 4 };
  const passengers = cars * 5 + extraApplicants - cars - 1;
  for (let i = 1; i <= passengers; i++) applicants[`applicant-${i}`] = { name: passengerNames[i - 1], grade: (i % 4) + 1, canDrive: false, capacity: 0 };
  store.receiveApplicationMetadata({ kind: 'formApplicationSync', version: 2, formId: `normal-test-form-${cars}`, applicants });
  return structuredClone(store.getSnapshot());
}
