import test from 'node:test';
import assert from 'node:assert/strict';
import { createAllocatedNormalLotteryRoom } from './helpers/normal-lottery-room.mjs';

for (const cars of [4, 5]) test(`${cars}-car ordinary browser fixture contains full shared rosters`, () => {
  const room = createAllocatedNormalLotteryRoom({ cars });
  assert.equal(room.meta.participantSelectionConfirmed, true);
  assert.equal(Object.keys(room.meta.applicationSync.applicants).length, cars * 5);
  assert.equal(Object.keys(room.participants).length, cars * 5);
  const groups = Object.values(room.allocations.car.groups);
  assert.equal(groups.length, cars);
  for (const group of groups) {
    assert.equal(group.capacity, 5);
    assert.equal(Object.values(room.allocations.car.placements).filter(placement => placement.kind === 'member' && placement.groupId === group.id).length, 5);
  }
  assert.equal(Object.values(room.allocations.car.placements).filter(placement => placement.kind === 'waiting').length, 0);
  assert.equal(Object.values(room.allocations.team.groups).length, cars);
});
