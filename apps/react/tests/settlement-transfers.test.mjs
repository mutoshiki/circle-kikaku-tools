import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoomStore} from '../src/store/room-store.js';
import {transferView,prepareTransfer,settlementTransfers} from '../src/services/settlement-transfers.js';
import {fixture, createReference, plain} from './reference.mjs';
const setup=()=>createRoomStore({initial:structuredClone(fixture)});
const view=(s,kind='driver',name='仮参加者D')=>transferView(s.getSnapshot(),s.domain,kind,name);
test('records exact amounts, differences, cancellation, legacy round-trip and explicit corrections',()=>{
 const s=setup(), first=view(s); assert.equal(first.known,true);
 prepareTransfer(s,first);const recorded=view(s);assert.equal(recorded.actual,first.planned);assert.equal(recorded.remaining,0);
 let {state}=s.domain.settlementInput(s.getSnapshot()); state.cars['仮参加者D'].dist='150';s.command('settlement',{state});
 const changed=view(s);assert.equal(changed.actual,first.planned);assert.notEqual(changed.remaining,0);
 prepareTransfer(s,changed);const paid=view(s);assert.equal(paid.remaining,0);
 prepareTransfer(s,paid,{cancelId:paid.cancellable.at(-1).id});assert.equal(view(s).actual,first.planned);
 const reference=createReference();const legacy=reference.migrateAppData(s.getSnapshot());assert.deepEqual(plain(legacy.settlement.transferAccounts),plain(s.getSnapshot().settlement.transferAccounts));
 assert.deepEqual(s.domain.migrate(legacy).settlement.transferAccounts,s.getSnapshot().settlement.transferAccounts);
});
test('legacy marks remain unknown until explicitly entered and cannot cancel an acknowledgement',()=>{
 const s=setup();const old=view(s,'driver','仮参加者A');assert.equal(old.known,false);assert.throws(()=>prepareTransfer(s,old),/確認/);
 const before=JSON.stringify(s.getSnapshot());view(s,'driver','仮参加者A');assert.equal(JSON.stringify(s.getSnapshot()),before);
 prepareTransfer(s,old,{confirmActual:1234});const known=view(s,'driver','仮参加者A');assert.equal(known.actual,1234);assert.equal(known.cancellable.length,0);
 let {state}=s.domain.settlementInput(s.getSnapshot());state.driverPaid['仮参加者A']=!known.marker;s.command('settlement',{state});assert.equal(view(s,'driver','仮参加者A').known,false);
});
test('stale planned amount is rejected before a local write',()=>{const s=setup(),v=view(s);let {state}=s.domain.settlementInput(s.getSnapshot());state.rounding='10';s.command('settlement',{state});const before=JSON.stringify(s.getSnapshot());assert.throws(()=>prepareTransfer(s,v),/変更/);assert.equal(JSON.stringify(s.getSnapshot()),before);});
test('removed car remains visible as a historical refund account',()=>{
 const s=setup(),v=view(s);prepareTransfer(s,v);const room=structuredClone(s.getSnapshot());const id=Object.entries(room.participants).find(([,p])=>p.name==='仮参加者D')[0];delete room.participants[id];for(const [gid,g]of Object.entries(room.allocations.car.groups))if(g.ownerId===id)delete room.allocations.car.groups[gid];s.receiveRemote(room);
 const historical=settlementTransfers(s.getSnapshot(),s.domain).archived.find(a=>a.key===v.key);assert.equal(historical.name,'仮参加者D');assert.equal(historical.planned,0);assert.equal(historical.actual,v.planned);prepareTransfer(s,historical);assert.equal(settlementTransfers(s.getSnapshot(),s.domain).archived.find(a=>a.key===v.key).actual,0);
});
import {createFixtureServer,memoryStorage} from './helpers/fixture-transport.mjs';
import {createRoomSync} from '../src/sync/room-sync.js';
function client(server,id) {
 const transport=server.connect();const store=createRoomStore({initial:fixture,clientId:id});const storage=memoryStorage();
 const sync=createRoomSync({store,storage,transport,clientId:id,clock:{now:()=>10000},legacyLoadWrites:false});sync.start();return{store,sync,storage,transport};
}
const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
test('guarded receipt shares once, distinct targets merge and same target stale write is rejected',async()=>{
 const initial=setup().getSnapshot();const server=createFixtureServer(initial);const a=client(server,'a'),b=client(server,'b');try{
 await settle();let v=view(a.store);const intent=prepareTransfer(a.store,v);const done=a.sync.waitForIntent(intent.sequence);await a.sync.flush();assert.equal(await done,true);await settle();assert.equal(view(b.store).actual,v.planned);
 const one=view(a.store,'collection','仮参加者C'),two=view(b.store,'collection','仮参加者E');prepareTransfer(a.store,one);prepareTransfer(b.store,two);await Promise.all([a.sync.flush(),b.sync.flush()]);assert.equal(settlementTransfers(server.get(),a.store.domain).collections.find(v=>v.name==='仮参加者C').actual,one.planned);assert.equal(settlementTransfers(server.get(),a.store.domain).collections.find(v=>v.name==='仮参加者E').actual,two.planned);
 await settle();const av=view(a.store),bv=view(b.store);const ai=prepareTransfer(a.store,av,{cancelId:av.cancellable[0].id}), bi=prepareTransfer(b.store,bv,{cancelId:bv.cancellable[0].id});const pa=a.sync.waitForIntent(ai.sequence),pb=b.sync.waitForIntent(bi.sequence);await Promise.all([a.sync.flush(),b.sync.flush()]);assert.deepEqual([await pa,await pb],[true,false]);assert.equal(transferView(server.get(),a.store.domain,'driver','仮参加者D').actual,0);
 }finally{a.sync.dispose();b.sync.dispose();}
});
test('standalone member receipts keep slot identity and require amount review after count changes',()=>{
 const s=setup();let {state}=s.domain.settlementInput(s.getSnapshot());state.standalone={enabled:true,driverCount:'1',memberCount:'3'};s.command('settlement',{state});
 const original=view(s,'collection','参加者2');prepareTransfer(s,original);const key=original.key;
 ({state}=s.domain.settlementInput(s.getSnapshot()));state.standalone.driverCount='2';s.command('settlement',{state});const changed=view(s,'collection','参加者2');assert.equal(changed.key,key);assert.equal(changed.known,false);assert.equal(changed.recordedTotal,original.planned);prepareTransfer(s,changed,{confirmActual:original.planned});assert.equal(view(s,'collection','参加者2').known,true);
});
test('permission rejection restores the shared state without a receipt and offline replay stays pending',async()=>{
 const server=createFixtureServer(setup().getSnapshot());const c=client(server,'denied');try{await settle();const v=view(c.store);c.transport.failOnce(Object.assign(new Error('permission_denied'),{code:'PERMISSION_DENIED'}));const i=prepareTransfer(c.store,v);const done=c.sync.waitForIntent(i.sequence);await c.sync.flush();assert.equal(await done,false);assert.equal(view(c.store).actual,0);assert.equal(c.storage.read('outbox'),null);
 c.transport.setOnline(false);const j=prepareTransfer(c.store,view(c.store));const wait=c.sync.waitForIntent(j.sequence);await c.sync.flush();assert.equal(await wait,false);assert.equal(c.sync.getSnapshot().pendingSettlementTransfer,true);assert.ok(c.storage.read('outbox'));c.transport.setOnline(true);await settle();await c.sync.flush();assert.equal(c.sync.getSnapshot().pendingSettlementTransfer,false);assert.equal(transferView(server.get(),c.store.domain,'driver','仮参加者D').actual,v.planned);
 }finally{c.sync.dispose();}
});
test('same-name identities and invalid standalone name paths cannot write a guessed account',()=>{
 const s=setup();const room=structuredClone(s.getSnapshot());const entry=Object.entries(room.participants).find(([,p])=>p.name==='仮参加者D');room.participants.duplicate={...entry[1]};s.receiveRemote(room);assert.equal(view(s).validTarget,false);assert.throws(()=>prepareTransfer(s,view(s)),/区別/);
 const standalone=setup();let {state}=standalone.domain.settlementInput(standalone.getSnapshot());state.standalone={enabled:true,driverCount:'1',memberCount:'2',driverNames:['田中/鈴木']};standalone.command('settlement',{state});const bad=view(standalone,'driver','田中/鈴木');assert.equal(bad.validTarget,false);assert.throws(()=>prepareTransfer(standalone,bad),/名前に/);assert.equal(standalone.getSnapshot().settlement.transferAccounts,undefined);
});
test('zero and negative planned amounts and exemptions retain exact receipts',()=>{
 const s=setup();let {state}=s.domain.settlementInput(s.getSnapshot());state.driverReward='0';state.driverCollectionOffset=false;state.paid={};state.driverPaid={};state.cars=Object.fromEntries(['仮参加者A','仮参加者D'].map(name=>[name,{dist:'0',eco:'10',price:'170',extras:[]}]));s.command('settlement',{state});assert.equal(settlementTransfers(s.getSnapshot(),s.domain).complete,true);
 ({state}=s.domain.settlementInput(s.getSnapshot()));state.driverCollectionOffset=true;state.cars['仮参加者D']={dist:'100',eco:'10',price:'170',extras:[]};s.command('settlement',{state});const negative=view(s,'driver','仮参加者A');assert.ok(negative.planned<0);prepareTransfer(s,negative);assert.equal(view(s,'driver','仮参加者A').actual,negative.planned);
 const positive=transferView(s.getSnapshot(),s.domain,'collection','仮参加者C');prepareTransfer(s,positive);({state}=s.domain.settlementInput(s.getSnapshot()));state.organizerName='仮参加者C';state.organizerFree=true;s.command('settlement',{state});const free=transferView(s.getSnapshot(),s.domain,'collection','仮参加者C');assert.equal(free.planned,0);assert.equal(free.remaining,-positive.planned);prepareTransfer(s,free);assert.equal(transferView(s.getSnapshot(),s.domain,'collection','仮参加者C').actual,0);
});
test('a legacy flag changed away and back still requires a fresh amount confirmation',async()=>{
 const server=createFixtureServer(setup().getSnapshot());const a=client(server,'amount-a'),b=client(server,'old-b');try{await settle();prepareTransfer(a.store,view(a.store));await a.sync.flush();await settle();for(const flag of [false,true]){const {state}=b.store.domain.settlementInput(b.store.getSnapshot());state.driverPaid['仮参加者D']=flag;b.store.command('settlement',{state});await b.sync.flush();await settle();}assert.equal(view(a.store).marker,true);assert.equal(view(a.store).known,false);assert.equal(view(a.store).recordedTotal,view(a.store).planned);}finally{a.sync.dispose();b.sync.dispose();}
});

test('a vehicle with multiple driver tags has one receipt for its exact adjusted total',()=>{const s=setup();const id=Object.entries(s.getSnapshot().participants).find(([,p])=>p.name==='仮参加者C')[0];s.command('role',{id,type:'car',driver:true});const input=s.domain.settlementInput(s.getSnapshot());const result=s.domain.settlement.calculateSettlement(input.data,input.state);const calc=result.cars.find(c=>c.name==='仮参加者A');assert.equal(calc.driverNames.length,2);const v=view(s,'driver','仮参加者A');prepareTransfer(s,v,{confirmActual:0});prepareTransfer(s,view(s,'driver','仮参加者A'));assert.equal(view(s,'driver','仮参加者A').actual,calc.adjustedTotalPay);});
