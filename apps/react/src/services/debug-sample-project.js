import { createProjectDomain } from './project-domain.js';
import { prepareSettlementFunding, settlementFunding } from './settlement-funding.js';
import { prepareTransfer, settlementTransfers, transferView } from './settlement-transfers.js';

const SAMPLE_TITLE = '秋の登山企画（サンプル）';
const SAMPLE_PEOPLE = [
  '佐藤 花子', '鈴木 翔太', '田中 美咲', '伊藤 悠真', '渡辺 結衣',
  '山本 陽菜', '中村 大樹', '小林 莉子', '加藤 拓海', '吉田 葵',
  '山田 陸', '松本 彩花', '井上 颯太'
];
const SAMPLE_NON_PARTICIPANTS = ['森田 玲奈', '中島 悠'];
const sampleEventDate = now => new Date(Number(now) - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** Build one coherent, obviously synthetic project for safe cross-tool QA. */
export function createDebugSampleProject({ projectDomain, now = Date.now(), fixture } = {}) {
  if (!projectDomain?.createSampleAppData || !projectDomain?.createFormLinkedSampleData) {
    throw new TypeError('Sample project data source is unavailable');
  }
  const base = projectDomain.createSampleAppData({ carCount: fixture?.cars || 3 });
  const form = projectDomain.createFormLinkedSampleData();
  const names = new Map();
  const safeName = value => {
    const name = String(value || '').trim();
    if (!names.has(name)) names.set(name, (fixture?.names || SAMPLE_PEOPLE)[names.size] || `参加者${String(names.size + 1).padStart(2, '0')}`);
    return names.get(name);
  };
  const oldCarPlan = base.carPlans.find(plan => plan.templateType === 'car');
  const safeCars = new Map((oldCarPlan?.cars || []).map(car => [car.name, safeName(car.name)]));
  const renamePlan = plan => ({
    ...plan,
    waiting: (plan.waiting || []).map(person => ({ ...person, name: safeName(person.name) })),
    cars: (plan.cars || []).map((car, index) => ({
      ...car,
      name: safeName(car.name),
      members: (car.members || []).map(person => ({ ...person, name: safeName(person.name) })),
    })),
  });
  const carPlans = base.carPlans.map(renamePlan);
  const carPlan = carPlans.find(plan => plan.templateType === 'car');
  const settlementCars = Object.fromEntries(Object.entries(base.settlement.cars || {}).map(([name, value]) => [safeCars.get(name) || name, value]));
  const peopleByName = new Map((carPlan?.cars || []).flatMap(car => [
    [{ name: car.name, grade: car.driverGrade }],
    car.members || [],
  ].flat()).map(person => [person.name, person]));
  const driverCapacities = new Map((carPlan?.cars || []).map(car => [car.name, car.capacity]));
  const applicants = Object.fromEntries([
    ...[...peopleByName.values()].map((person, index) => [`sample-a${String(index + 1).padStart(2, '0')}`, {
      name: person.name,
      grade: person.grade,
      canDrive: driverCapacities.has(person.name),
      capacity: driverCapacities.get(person.name) || 0,
      updatedAt: now - 30 * 24 * 60 * 60 * 1000 + index * 60 * 1000,
    }]),
    ...(fixture?.extra || SAMPLE_NON_PARTICIPANTS).map((name, index) => [`sample-a${String(peopleByName.size + index + 1).padStart(2, '0')}`, {
      name,
      grade: index === 0 ? 2 : 1,
      canDrive: false,
      capacity: 0,
      updatedAt: now - 29 * 24 * 60 * 60 * 1000 + index * 60 * 1000,
    }]),
  ]);
  const eventDate = sampleEventDate(now);
  const organizerName = carPlan?.cars?.[0]?.name || '';
  const participantNames = [...peopleByName.keys()];
  const driverNames = [...driverCapacities.keys()];
  const collectionNames = participantNames.filter(name => name !== organizerName);
  return {
    ...base,
    roomName: fixture ? fixture.title + "（デバッグ）" : SAMPLE_TITLE,
    eventDate,
    carPlans,
    waiting: carPlan?.waiting || [],
    cars: carPlan?.cars || [],
    settlement: {
      ...base.settlement,
      organizerName,
      cars: settlementCars,
      routeStops: fixture?.stops || ['新宿駅西口', '高峰高原ビジターセンター'],
      paid: Object.fromEntries(collectionNames.map(name => [name, true])),
      paidBy: Object.fromEntries(collectionNames.map(name => [name, organizerName])),
      driverPaid: Object.fromEntries(driverNames.map(name => [name, true])),
    },
    lastUpdatedAt: now,
    lastUpdatedBy: 'debug-sample',
    overview: {
      ...base.overview,
      memo: fixture?.memo || '下山後に登山口で点呼し、忘れ物を確認してから解散しました。',
      timetableItems: fixture?.itinerary || [
        { time: '06:30', title: '新宿駅西口集合・点呼' },
        { time: '07:00', title: '新宿駅西口を出発' },
        { time: '09:30', title: '高峰高原ビジターセンター到着・準備' },
        { time: '10:00', title: '登山開始' },
        { time: '12:10', title: '黒斑山山頂・昼食' },
        { time: '12:30', title: '下山開始' },
        { time: '16:34', title: '高峰高原ビジターセンター到着・点呼' },
        { time: '17:00', title: '現地出発' },
        { time: '19:30', title: '新宿駅西口到着・解散' },
      ],
    },
    meta: {
      ...(base.meta || {}),
      applicationSync: {
        ...form.meta.applicationSync,
        title: fixture?.title || SAMPLE_TITLE,
        eventDate,
        date: eventDate,
        syncedAt: now,
        responseCount: Object.keys(applicants).length,
        applicants,
        sample: true,
      },
    },
  };
}

export const DEBUG_SAMPLE_PROJECT_TITLE = SAMPLE_TITLE;

export const DEBUG_STAGES = Object.freeze(['new', 'issued', 'recruiting', 'closed', 'confirmed', 'prep', 'expenses', 'collection', 'funding', 'payout', 'complete']);

const fixtures = {
  hike: { title: '黒斑山登山', cars: 3, names: SAMPLE_PEOPLE, extra: SAMPLE_NON_PARTICIPANTS, stops: ['高峰高原', '黒斑山'] },
  ski: { title: '白馬スキー・スノーボード', cars: 4, names: ['石井 蒼', '阿部 澪', '橋本 海', '池田 楓', '斎藤 凛', '三浦 陽', '岡田 翼', '藤田 凪', '村上 光', '近藤 柚', '長谷川 蓮', '福田 望', '遠藤 優', '青木 碧', '坂本 結', '藤井 晴', '西村 湊', '井口 颯'], extra: ['吉岡 栞', '高木 陸'], stops: ['松本駅', '白馬のゲレンデ'], memo: '滑走を終えたらレンタル用品を返却し、駐車場に集合。', itinerary: [{ time: '07:00', title: '松本駅集合' }, { time: '09:00', title: 'レンタル受付' }, { time: '15:00', title: 'レンタル返却・点呼' }] },
  outing: { title: '安曇野お出かけ', cars: 2, names: ['原 夏帆', '大野 悠斗', '今井 小春', '石田 凛太郎', '小川 美月', '高橋 樹', '小野 椿', '金子 潤', '上田 景'], extra: ['堀田 奏', '平野 航'], stops: ['松本駅', '安曇野の公園'], memo: '公園を散策したあと、駐車場に集合。', itinerary: [{ time: '09:00', title: '松本駅集合' }, { time: '10:00', title: '公園到着・散策' }, { time: '14:00', title: '駐車場で点呼' }] },
};

const localDebugAllowed = env => !env.VITE_REACT_SYNC_MODE || env.VITE_REACT_SYNC_MODE === 'local';

export function allowsLegacyDebugSample(href, env) {
  return localDebugAllowed(env) && new URL(href).searchParams.get('debugSample') === 'all-tools';
}

export function resolveDebugScenario(href, env) {
  if (!localDebugAllowed(env)) return null;
  const [eventType, stage, ...extra] = (new URL(href).searchParams.get('debugStage') || '').split(':');
  return !extra.length && Object.hasOwn(fixtures, eventType) && DEBUG_STAGES.includes(stage) ? { eventType, stage } : null;
}

export function seedDebugScenario(store, { eventType, stage }, now = Date.now()) {
  const fixture = fixtures[eventType];
  const phase = DEBUG_STAGES.indexOf(stage);
  if (stage === 'new') {
    const room = store.domain.canonical.emptyRoom();
    room.roomName = fixture.title + '（デバッグ）';
    store.command('restore', { value: room, source: 'debug-stage' });
    return;
  }

  const projectDomain = createProjectDomain({ settlement: store.domain.settlement });
  const sample = createDebugSampleProject({ projectDomain, now, fixture });
  const date = offset => new Date(now + offset * 864e5).toISOString().slice(0, 10);
  const deadline = date(phase < 3 ? 2 : -2);
  const eventDate = date(phase < 6 ? 7 : -1);
  const room = phase < 4 ? store.domain.canonical.emptyRoom() : store.domain.migrate(sample);
  room.roomName = sample.roomName;
  room.meta ||= {};
  const applicants = stage === 'issued' ? {} : sample.meta.applicationSync.applicants;
  room.meta.applicationSync = {
    ...sample.meta.applicationSync, eventDate, date: eventDate, deadline,
    formUrl: 'https://docs.google.com/forms/d/e/DEBUG_ONLY_NOT_A_REAL_FORM/viewform',
    applicants, responseCount: Object.keys(applicants).length,
  };
  if (phase < 4) room.meta.participantSelectionConfirmed = false;
  if (phase >= 4) {
    room.meta.participantSelectionConfirmed = true;
    room.meta.participantSelectionMode = 'saved-roster';
    if (phase === 4) room.allocations = store.domain.canonical.emptyRoom().allocations;
    if (phase === 5) {
      const type = eventType === 'hike' ? 'team' : 'car';
      room.allocations[type].placements = {};
    }
    if (eventType !== 'hike') room.allocations.team = store.domain.canonical.emptyRoom().allocations.team;
    const { paidByParticipantId, paidCollectorByParticipantId, driverPaidByParticipantId, ...settlement } = room.settlement;
    const firstVehicle = Object.values(settlement.carsByParticipantId || {})[0];
    if (firstVehicle) firstVehicle.extras.push({ name: '駐車場代（部費）', type: 'club', amount: '1200' });
    room.settlement = phase <= 6 ? { ...settlement, carsByParticipantId: {}, carsByName: {} } : settlement;
  }
  store.command('restore', { value: room, source: 'debug-stage' });
  if (phase < 7) return;
  const fundingView = () => settlementFunding(store.getSnapshot(), store.domain);
  prepareSettlementFunding(store, fundingView(), { action: 'approve' });
  if (phase === 7) return;
  const recordTransfers = kind => {
    const rows = settlementTransfers(store.getSnapshot(), store.domain)[kind];
    for (const { kind: transferKind, name } of rows) {
      const view = transferView(store.getSnapshot(), store.domain, transferKind, name);
      if (view.remaining) prepareTransfer(store, view);
    }
  };
  recordTransfers('collections');
  const amount = fundingView().remaining;
  if (amount > 0) {
    prepareSettlementFunding(store, fundingView(), { action: 'request' });
    if (phase === 8) return;
    prepareSettlementFunding(store, fundingView(), { action: 'receive', amount });
  }
  if (phase === 10) recordTransfers('drivers');
}


export function debugScenarioNamespace({ eventType, stage }) {
  return `sanpo-debug-stage:v1:DEBUG-${eventType.toUpperCase()}-${stage.toUpperCase()}:`;
}

export function debugScenarioLocation(href, { eventType, stage }) {
  const url = new URL(href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('debugStage', `${eventType}:${stage}`);
  return url.href;
}

export function resetDebugScenario(storage, scenario) {
  const prefix = debugScenarioNamespace(scenario);
  for (let index = storage.length - 1; index >= 0; index--) {
    const key = storage.key(index);
    if (key?.startsWith(prefix)) storage.removeItem(key);
  }
}
