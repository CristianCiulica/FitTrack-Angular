import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measurementInput } from '../src/models/body-measurement.model';

test('strict optional measurements with a revision and no account overrides', () => {
  const valid = { revision: 1, cm: {waist: 80.5, rightArm: 30, leftArm: 32} };
  assert.deepEqual(measurementInput.parse(valid),valid);
  for (const cm of [{}, {waist:0}, {hips:401}, {waist:'80'}, {invalid:30}, {neck:Infinity}]) {
    assert.equal(measurementInput.safeParse({...valid, cm}).success,false);
  }
  assert.equal(measurementInput.safeParse({...valid,userId:'other'}).success,false);
  assert.equal(measurementInput.safeParse({...valid,revision:-1}).success,false);
});
