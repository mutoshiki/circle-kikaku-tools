import test from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE_PROJECTS, legacySampleRedirect } from '../src/services/sample-projects.js';

test('the two examples open ordinary shared rooms with full four/five-car rosters', () => {
  assert.equal(SAMPLE_PROJECTS.length, 2);
  assert.deepEqual(new Set(SAMPLE_PROJECTS.map(project => project.kind)), new Set(['form', 'manual']));
  assert.equal(new Set(SAMPLE_PROJECTS.map(project => project.href)).size, 2);
  for (const project of SAMPLE_PROJECTS) {
    const url = new URL(project.href);
    assert.equal(url.origin, 'https://mutoshiki.github.io');
    assert.equal(url.pathname, '/circle-kikaku-tools/');
    assert.match(url.searchParams.get('room'), /^[A-F0-9]{8}$/);
    assert.equal(url.searchParams.get('view'), 'participants');
    assert.deepEqual([...url.searchParams.keys()].sort(), ['room', 'view']);
    assert.ok([4, 5].includes(project.cars));
    assert.equal(project.people, project.cars * 5);
  }
});

test('an old synthetic sample bookmark opens the ordinary form project without reusing its room', () => {
  const target = legacySampleRedirect('https://mutoshiki.github.io/circle-kikaku-tools/?debugSample=all-tools&room=EXISTING&view=car');
  assert.equal(target, SAMPLE_PROJECTS.find(project => project.kind === 'form').href);
  assert.equal(legacySampleRedirect('https://mutoshiki.github.io/circle-kikaku-tools/?room=EXISTING'), null);
});
