import {test} from 'node:test';
import assert from 'node:assert/strict';
import {budgetDay, remainingPhotos, reserveAnalysis, dailyLimit, estimatePlate, photoInput, plateResult} from '../src/services/plate-analysis';

test('photo analysis is off unless configured with a positive daily maximum', () => {
  const previous = {...process.env};
  try {
    delete process.env.FITTRACK_PLATE_API_KEY;
    process.env.PLATE_DAILY_LIMIT='10';
    assert.equal(dailyLimit(),0);
    process.env.FITTRACK_PLATE_API_KEY='test';
    assert.equal(dailyLimit(),10);
    process.env.PLATE_DAILY_LIMIT='0';
    assert.equal(dailyLimit(),0);
  } finally { process.env=previous; }
});

test('photo input and provider output have bounded fields', async () => {
  assert.equal(photoInput.safeParse({image:'https://example.com/image.jpg'}).success,false);
  const input = photoInput.parse({image:'data:image/jpeg;base64,/9j/AAAA'});
  const item = {name:'Rice',grams:130,kcal:129,protein:3,carbs:28,fat:1};
  const result = {items:[item],uncertainty:'Portion size is approximate.'};
  assert.equal(plateResult.safeParse({...result,items:[{...item,grams:-10}]}).success,false);
  const data = await estimatePlate(input,async (_,options) => {
    const body = JSON.parse(String(options?.body));
    assert.equal(body.store,false);
    return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(result)}]}]});
  });
  assert.deepEqual(data,result);
  await assert.rejects(estimatePlate(input,async () => Response.json({status:'incomplete'})));
});

test('daily photo quotas reset at Romanian midnight in winter and summer', () => {
  assert.equal(budgetDay(new Date('2026-12-20T21:59:59Z')), '2026-12-20');
  assert.equal(budgetDay(new Date('2026-12-20T22:00:00Z')), '2026-12-21');
  assert.equal(budgetDay(new Date('2026-06-20T21:00:00Z')), '2026-06-21');
});

test('concurrent photo reservations respect both caps', {skip: !process.env.PLATE_TEST_MONGO}, async () => {
  const mongoose = (await import('mongoose')).default;
  await mongoose.connect(process.env.PLATE_TEST_MONGO!, {dbName:'plate_test_' + Date.now()});
  try {
    assert.equal(await remainingPhotos(5, 'first'), 3);
    const attempts = await Promise.all(Array.from({length:20}, () => reserveAnalysis(5, 'first')));
    assert.equal(attempts.filter(Boolean).length, 3);
    assert.equal(await remainingPhotos(5, 'first'), 0);
    assert.equal(await remainingPhotos(5, 'second'), 2);
    assert.equal(await reserveAnalysis(5, 'second'), true);
    assert.equal(await reserveAnalysis(5, 'second'), true);
    assert.equal(await reserveAnalysis(5, 'third'), false);
    assert.equal(await remainingPhotos(5, 'third'), 0);
  } finally { await mongoose.disconnect(); }
});
