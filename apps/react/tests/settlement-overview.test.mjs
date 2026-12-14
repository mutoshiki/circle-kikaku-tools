import test from 'node:test';
import assert from 'node:assert/strict';
import { getSettlementOverview } from '../src/components/settlement/overview.js';
const settlement = { isTimesRentalCar: () => false, isDriverRewardExtra: () => false, isTimesDistanceFeeExtra: () => false, isGasMovementFeeExtra: () => false, isTimesTimeFeeExtra: () => false, hasMeaningfulExtra: () => true };
const result = { cars: [{name:'A',adjustedTotalPay:100}], paidCount:2,payerCount:2 };
const state = { cars:{ A:{dist:'0',eco:'10',price:'170'} },driverPaid:{A:true} };
test('overview distinguishes missing expenses from explicit zero and does not mutate records',()=>{
 const before=JSON.stringify(state);
 assert.equal(getSettlementOverview({},state,result,settlement).recordsComplete,true);
 assert.equal(JSON.stringify(state),before);
 const missing={...state,cars:{}};
 assert.equal(getSettlementOverview({},missing,result,settlement).incomplete,1);
 assert.equal(getSettlementOverview({},missing,result,settlement).recordsComplete,false);
});
test('negative transfers need a record, zero transfers do not, and invalid expenses prevent completion',()=>{
 assert.equal(getSettlementOverview({}, {...state,driverPaid:{}}, {...result,cars:[{name:'A',adjustedTotalPay:-100}]},settlement).pending,1);
 assert.equal(getSettlementOverview({}, {...state,driverPaid:{}}, {...result,cars:[{name:'A',adjustedTotalPay:0}]},settlement).recordsComplete,true);
 assert.equal(getSettlementOverview({},state,result,settlement,['error']).recordsComplete,false);
 assert.equal(getSettlementOverview({}, {...state,cars:{A:{dist:'-5',eco:'10',price:'170'}}},result,settlement).provisional,true);
});
