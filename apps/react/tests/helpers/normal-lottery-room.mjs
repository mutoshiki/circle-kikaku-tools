import { createRoomStore } from '../../src/store/room-store.js';
import { lotteryCandidates, lotteryConditionsKey } from '../../src/services/participant-lottery.js';

// Ordinary room data, created with the same commands and form metadata as real projects.
// No debug-sample route, sample runtime, or special persistence adapter is used.
export const normalDriverNames = ['佐藤 太郎', '鈴木 花子', '高橋 健', '田中 葵', '伊藤 大輔'];
export const normalHostName = '山本 直人';
const passengerNames = ['中村 美咲', '小林 翔太', '加藤 遥', '吉田 優', '山田 海斗', '渡辺 桜', '松本 陸', '井上 結衣', '木村 悠', '林 陽菜', '清水 颯太', '斎藤 真央', '山崎 拓海', '森 七海', '池田 蓮', '橋本 楓', '阿部 健太', '石川 彩', '山口 航', '石井 紬', '長谷川 亮', '岡田 凛', '近藤 遼', '藤田 咲'];

export function createNormalLotteryRoom({ cars = 4, extraApplicants = 5 } = {}) {
  const store = createRoomStore({ initial: { meta: { participantSelectionConfirmed: false } }, clock: { now: () => 1796800000000 } });
  store.command('rename', { name: `秋の日帰り登山（検証用・${cars}台）` });
  store.command('addParticipants', { people: [{ name: normalHostName, grade: 3 }] });
  const applicants = {};
  for (let i = 0; i < cars; i++) applicants[`driver-${i + 1}`] = { name: normalDriverNames[i], grade: 4, canDrive: true, capacity: 4 };
  const passengers = cars * 5 + extraApplicants - cars - 1;
  for (let i = 1; i <= passengers; i++) applicants[`applicant-${i}`] = { name: passengerNames[i - 1], grade: (i % 4) + 1, canDrive: false, capacity: 0 };
  store.receiveApplicationMetadata({ kind: 'formApplicationSync', version: 2, formId: `normal-test-form-${cars}`, applicants });
  return structuredClone(store.getSnapshot());
}

export function createAllocatedNormalLotteryRoom({ cars = 4 } = {}) {
  const store = createRoomStore({ initial: createNormalLotteryRoom({ cars, extraApplicants: 1 }), clock: { now: () => 1796800000000 } });
  const initial = store.getSnapshot();
  const candidates = lotteryCandidates(initial, store.domain.applicants);
  const applicants = candidates.filter(candidate => candidate.responseKey);
  const vehicles = Object.fromEntries(applicants.filter(candidate => candidate.vehicle).map(candidate => [candidate.key, { enabled: true, capacity: 4 }]));
  store.command('confirmLottery', {
    conditionsKey: lotteryConditionsKey(initial),
    selectedKeys: applicants.map(candidate => candidate.key),
    vehicles,
  });

  const room = store.getSnapshot();
  const driverIds = applicants.filter(candidate => candidate.vehicle).map(candidate => room.meta.applicantParticipantIds[candidate.responseKey]);
  const participantIds = Object.keys(room.participants);
  const remaining = participantIds.filter(id => !driverIds.includes(id));
  const groups = [];
  for (let index = 0; index < cars; index += 1) {
    const ownerId = driverIds[index];
    store.command('createGroup', { type: 'car', ownerId, capacity: 5 });
    const group = Object.values(store.getSnapshot().allocations.car.groups).find(item => item.ownerId === ownerId);
    groups.push(group.id);
  }
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
    remaining.slice(groupIndex * 4, groupIndex * 4 + 4).forEach((id, index) => store.command('move', { id, type: 'car', groupId: groups[groupIndex], order: index + 1 }));
  }

  const teamGroups = [];
  for (let index = 0; index < cars; index += 1) {
    const ownerId = participantIds[index * 5];
    store.command('createGroup', { type: 'team', ownerId, capacity: 5 });
    teamGroups.push(Object.values(store.getSnapshot().allocations.team.groups).find(item => item.ownerId === ownerId).id);
  }
  for (let groupIndex = 0; groupIndex < teamGroups.length; groupIndex += 1) {
    participantIds.slice(groupIndex * 5, groupIndex * 5 + 5).filter(id => id !== participantIds[groupIndex * 5]).forEach((id, index) => store.command('move', { id, type: 'team', groupId: teamGroups[groupIndex], order: index + 1 }));
  }
  const driverNames = driverIds.map(id => store.getSnapshot().participants[id].name);
  store.command('settlement', { state: {
    rounding: '100', organizerFree: false, organizerName: driverNames[0],
    driverCollectionOffset: true, driverCollectionFree: false, driverReward: '1000', driverRewardType: 'split',
    cars: Object.fromEntries(driverNames.map((name, index) => [name, {
      dist: '180', eco: String([15, 18, 12, 16, 14][index]), price: '165',
      extras: [
        { id: `fixture-highway-${index}`, name: '高速道路料金（往復）', amount: '3500', type: 'split' },
        { id: `fixture-parking-${index}`, name: '登山口の駐車場代', amount: '1000', type: 'split' },
      ],
    }])),
    paid: Object.fromEntries(Object.entries(store.getSnapshot().participants).filter(([, participant], index) => index % 3 === 0).map(([, participant]) => [participant.name, true])),
    driverPaid: { [driverNames[0]]: true },
  } });
  return structuredClone(store.getSnapshot());
}
