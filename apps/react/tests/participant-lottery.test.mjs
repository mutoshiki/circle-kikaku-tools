import test from 'node:test';
import assert from 'node:assert/strict';
import { drawParticipants, lotteryCandidates, lotteryConditionsKey, validateLottery, secureRandomIndex } from '../src/services/participant-lottery.js';
import { createRoomStore } from '../src/store/room-store.js';
import { fixture } from './reference.mjs';

function setup() {
 const raw=structuredClone(createRoomStore({initial:fixture}).getSnapshot()); raw.participants={}; raw.participantTombstones={};
 raw.allocations.car.groups={}; raw.allocations.car.placements={}; raw.allocations.team.groups={}; raw.allocations.team.placements={}; raw.settlement={};
 raw.meta={applicationSync:{kind:'formApplicationSync',version:2,applicants:{a:{name:'運転手A',canDrive:true,capacity:2},b:{name:'運転手B',canDrive:true,capacity:1},c:{name:'応募者C'},d:{name:'応募者D'}}}};
 return createRoomStore({initial:raw});
}

test('organizer is mandatory without a car and cannot be omitted from a crafted confirmation', () => {
 const raw=structuredClone(setup().getSnapshot());raw.meta.applicationSync.applicants.c.isOrganizer=true;
 const store=createRoomStore({initial:raw});const candidates=lotteryCandidates(store.getSnapshot(),store.domain.applicants);
 const validation=validateLottery(candidates,{vehicles:{},fixed:[],count:1});
 assert.deepEqual(validation.required,['a:c']);
 assert.throws(()=>store.command('confirmLottery',{conditionsKey:lotteryConditionsKey(store.getSnapshot()),selectedKeys:['a:d'],vehicles:{}}),/運転手|企画者/);
 store.command('confirmLottery',{conditionsKey:lotteryConditionsKey(store.getSnapshot()),selectedKeys:['a:c'],vehicles:{}});
 const reloaded=createRoomStore({initial:structuredClone(store.getSnapshot())});
 assert.equal(lotteryCandidates(reloaded.getSnapshot(),reloaded.domain.applicants).find(c=>c.responseKey==='c').organizer,true);
});

test('organizer stays mandatory when their car is unused, and a same-named different response is not an organizer',()=>{
 const raw=structuredClone(setup().getSnapshot());raw.meta.applicationSync.applicants.a.isOrganizer=true;
 raw.meta.applicationSync.applicants.b.name=raw.meta.applicationSync.applicants.a.name;
 const store=createRoomStore({initial:raw});const candidates=lotteryCandidates(store.getSnapshot(),store.domain.applicants);
 assert.equal(candidates.find(c=>c.responseKey==='b').organizer,false);
 assert.ok(validateLottery(candidates,{vehicles:{'a:a':{enabled:false,capacity:2}},fixed:[],count:1}).required.includes('a:a'));
});
test('a manually edited organizer role persists as an override and controls the draw required set',()=>{
 const store=setup();
 store.command('addParticipants',{people:[{name:'手入力企画者'}]});
 const id=Object.keys(store.getSnapshot().participants).find(key=>store.getSnapshot().participants[key].name==='手入力企画者');
 const base=store.getSnapshot();
 const session=store.beginEdit({kind:'participant-edit',participantId:id});
 session.draft.meta.participantOrganizerOverrides={...(session.draft.meta.participantOrganizerOverrides||{}),[id]:true};
 const intent=store.commitEdit(session);
 assert.equal(intent.patch[`meta/participantOrganizerOverrides/${id}`],true);
 const remote=createRoomStore({initial:store.domain.sync.applyEntityPatchToObject(base,intent.patch)});
 const candidate=lotteryCandidates(remote.getSnapshot(),remote.domain.applicants).find(item=>item.key===`p:${id}`);
 assert.equal(candidate.organizer,true);
 assert.ok(validateLottery(lotteryCandidates(remote.getSnapshot(),remote.domain.applicants),{vehicles:{},fixed:[],count:1}).required.includes(`p:${id}`));
 const remove=remote.beginEdit({kind:'participant-edit',participantId:id});
 remove.draft.meta.participantOrganizerOverrides[id]=false;
 const removed=remote.commitEdit(remove);
 const updated=createRoomStore({initial:remote.domain.sync.applyEntityPatchToObject(remote.getSnapshot(),removed.patch)});
 const updatedCandidates=lotteryCandidates(updated.getSnapshot(),updated.domain.applicants);
 assert.equal(updatedCandidates.find(item=>item.key===`p:${id}`).organizer,false);
 assert.ok(!validateLottery(updatedCandidates,{vehicles:{},fixed:[],count:1}).required.includes(`p:${id}`));
 updated.command('deleteParticipant',{id});
 assert.deepEqual(updated.getSnapshot().meta.participantOrganizerOverrides,{});
});
test('a saved participant can turn off an organizer role supplied by their application response',()=>{
 const initial=structuredClone(setup().getSnapshot());
 initial.meta.applicationSync.applicants.c.isOrganizer=true;
 const store=createRoomStore({initial});
 store.command('confirmLottery',{conditionsKey:lotteryConditionsKey(store.getSnapshot()),selectedKeys:['a:c'],vehicles:{}});
 const id=store.getSnapshot().meta.applicantParticipantIds.c;
 assert.equal(lotteryCandidates(store.getSnapshot(),store.domain.applicants).find(item=>item.responseKey==='c').organizer,true);
 const session=store.beginEdit({kind:'participant-edit',participantId:id});
 session.draft.meta.participantOrganizerOverrides={};
 session.draft.meta.participantOrganizerOverrides[id]=false;
 store.commitEdit(session);
 const reloaded=createRoomStore({initial:structuredClone(store.getSnapshot())});
 const candidates=lotteryCandidates(reloaded.getSnapshot(),reloaded.domain.applicants);
 assert.equal(candidates.find(item=>item.responseKey==='c').organizer,false);
 assert.ok(!validateLottery(candidates,{vehicles:{},fixed:[],count:1}).required.includes('a:c'));
});
test('draw fixes drivers, samples without replacement, and validates count boundaries',()=>{
 assert.deepEqual(drawParticipants({keys:['a','b','c','d'],fixed:['a'],count:3},()=>0),['a','c','d']);
 for(const count of [-1,0,1.5,5]) assert.throws(()=>drawParticipants({keys:['a','b','c','d'],fixed:['a'],count},()=>0));
 assert.equal(new Set(drawParticipants({keys:['a','b','c'],fixed:['a'],count:3})).size,3);
 assert.equal(secureRandomIndex(1),0);
});
test('capacity excludes drivers, missing capacity blocks, manual candidates are counted once',()=>{
 const store=setup();const candidates=lotteryCandidates(store.getSnapshot(),store.domain.applicants);
 assert.equal(candidates.length,4);
 assert.equal(validateLottery(candidates,{vehicles:{'a:a':{enabled:true,capacity:2}},fixed:[],count:3}).seats,3);
 assert.ok(validateLottery(candidates,{vehicles:{'a:a':{enabled:true,capacity:''}},fixed:[],count:3}).error);
 assert.equal(validateLottery(candidates,{vehicles:{'a:a':{enabled:true,capacity:0}},fixed:[],count:1}).error,'');
});
test('lottery confirmation persists vehicle choices, rejects stale drafts, and explicitly readds with a new ID',()=>{
 const store=setup(); const before=store.getSnapshot();const key=lotteryConditionsKey(before);
 const intent=store.command('confirmLottery',{conditionsKey:key,selectedKeys:['a:a','a:b','a:c'],vehicles:{'a:a':{enabled:true,capacity:2},'a:b':{enabled:false,capacity:1}}});
 const room=store.getSnapshot();assert.equal(Object.keys(room.participants).length,3);assert.equal(Object.keys(room.allocations.car.groups).length,1);
 assert.equal(room.meta.participantSelectionConfirmed,true);assert.ok(intent.precondition.length);
 assert.throws(()=>store.command('confirmLottery',{conditionsKey:key,selectedKeys:[],vehicles:{}}),/変わ/);
 const remote=createRoomStore({initial:before});remote.receiveRemote(store.domain.sync.applyEntityPatchToObject(before,intent.patch));
 assert.deepEqual(remote.getSnapshot().meta.participantVehicleSelection,room.meta.participantVehicleSelection);
 store.command('syncApplicantDetails');assert.equal(Object.keys(store.getSnapshot().allocations.car.groups).length,1);
 const oldId=store.getSnapshot().meta.applicantParticipantIds.c;store.command('deleteParticipant',{id:oldId});
 store.command('syncApplicantDetails');assert.equal(store.getSnapshot().participants[oldId],undefined);
 store.command('confirmLottery',{conditionsKey:lotteryConditionsKey(store.getSnapshot()),selectedKeys:['a:a','a:b','a:c'],vehicles:{'a:a':{enabled:true,capacity:2},'a:b':{enabled:false,capacity:1}}});
 const next=store.getSnapshot();assert.notEqual(next.meta.applicantParticipantIds.c,oldId);assert.ok(next.participantTombstones[oldId]);assert.ok(next.participants[next.meta.applicantParticipantIds.c]);
});

test('driver-only capacity stays zero through confirmation, legacy migration and allocation', () => {
 const store=setup();store.command('confirmLottery',{conditionsKey:lotteryConditionsKey(store.getSnapshot()),selectedKeys:['a:a','a:c'],vehicles:{'a:a':{enabled:true,capacity:0},'a:b':{enabled:false,capacity:1}}});
 const room=store.getSnapshot();assert.equal(Object.values(room.allocations.car.groups)[0].capacity,0);
 assert.equal(store.domain.migrate(room).allocations.car.groups[Object.keys(room.allocations.car.groups)[0]].capacity,0);
 store.command('randomize', {type:'car'});
 const member=store.getSnapshot().meta.applicantParticipantIds.c;
 assert.equal(store.getSnapshot().allocations.car.placements[member].kind,'waiting');
 const oldKey=store.domain.randomization.getRandomizationConditionsKey(store.getSnapshot(),'car');
 store.command('capacity',{type:'car',groupId:Object.keys(room.allocations.car.groups)[0],capacity:1});
 assert.notEqual(store.domain.randomization.getRandomizationConditionsKey(store.getSnapshot(),'car'),oldKey);
});

test('explicit car edits replace the imported vehicle policy and manual cars survive no-drive answers', () => {
 const store=setup(); store.command('confirmLottery', { conditionsKey:lotteryConditionsKey(store.getSnapshot()), selectedKeys:['a:a','a:c'], vehicles:{'a:a':{enabled:true,capacity:2},'a:b':{enabled:false,capacity:1}} });
 const id=store.getSnapshot().meta.applicantParticipantIds.a;
 const groupId=Object.keys(store.getSnapshot().allocations.car.groups)[0];
 store.command('capacity',{type:'car',groupId,capacity:50});store.command('syncApplicantDetails');
 assert.equal(store.getSnapshot().allocations.car.groups[groupId].capacity,50);
 const app=structuredClone(store.getSnapshot().meta.applicationSync);app.applicants.a.canDrive=false;store.receiveApplicationMetadata(app);store.command('syncApplicantDetails');
 assert.equal(store.getSnapshot().allocations.car.groups[groupId].capacity,50);
 store.command('deleteGroup',{type:'car',groupId});store.command('syncApplicantDetails');
 assert.equal(Object.keys(store.getSnapshot().allocations.car.groups).length,0);
 store.command('createGroup',{type:'car',ownerId:id,capacity:4});store.command('syncApplicantDetails');
 assert.equal(Object.values(store.getSnapshot().allocations.car.groups)[0].capacity,4);
});
test('case and whitespace variants cannot silently merge lottery candidates',()=>{
 const store=setup();const app=structuredClone(store.getSnapshot().meta.applicationSync);
 app.applicants.a.name=' A ';app.applicants.b.name='a';store.receiveApplicationMetadata(app);
 const candidates=lotteryCandidates(store.getSnapshot(),store.domain.applicants);
 assert.ok(validateLottery(candidates,{vehicles:{},fixed:[],count:2}).error);
});
test('duplicate applicant identity normalization matches full-width and repeated whitespace before lottery',()=>{
 const store=setup();const app=structuredClone(store.getSnapshot().meta.applicationSync);
 app.applicants.a.name='佐藤 太郎';app.applicants.b.name='佐藤　　太郎';store.receiveApplicationMetadata(app);
 const candidates=lotteryCandidates(store.getSnapshot(),store.domain.applicants);
 assert.equal(candidates.find(item=>item.responseKey==='a').ambiguous,true);
 assert.equal(candidates.find(item=>item.responseKey==='b').ambiguous,true);
 assert.match(validateLottery(candidates,{vehicles:{},fixed:[],count:2}).error,/同名/);
});

test('sheet applicants persist separately from Google form metadata and are confirmed through the lottery', () => {
  const raw = structuredClone(setup().getSnapshot());
  delete raw.meta.applicationSync;
  const store = createRoomStore({ initial: raw });
  const intent = store.command('importApplicants', { people: [{ name: '外部応募者A' }, { name: '外部応募者B' }] });
  assert.ok(Object.keys(intent.patch).some(path => path.startsWith('meta/importedApplicants/')));
  assert.equal(store.getSnapshot().meta.applicationSync, undefined);
  assert.deepEqual(Object.keys(store.getSnapshot().participants), []);
  assert.equal(store.getSnapshot().meta.participantSelectionConfirmed, false);

  const remote = createRoomStore({ initial: store.domain.sync.applyEntityPatchToObject(raw, intent.patch) });
  const candidates = lotteryCandidates(remote.getSnapshot(), remote.domain.applicants);
  assert.equal(candidates.length, 2);
  remote.command('confirmLottery', { conditionsKey: lotteryConditionsKey(remote.getSnapshot()), selectedKeys: [candidates[0].key], vehicles: {} });
  assert.equal(Object.keys(remote.getSnapshot().participants).length, 1);
  assert.equal(remote.getSnapshot().meta.participantSelectionConfirmed, true);
  assert.equal(remote.getSnapshot().meta.applicationSync, undefined);
});
