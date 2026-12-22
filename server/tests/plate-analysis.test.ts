import {capacity,monthKey,monthlySlots,reserveMonth} from '../src/services/plate-spend';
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
  const data = await estimatePlate(input,async (url,options) => {
    if(String(url).endsWith('/input_tokens')) return Response.json({input_tokens:1000});
    const body = JSON.parse(String(options?.body));
    assert.equal(body.store,false);
    return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(result)}]}]});
  },monthKey());
  assert.deepEqual(data,result);
  await assert.rejects(estimatePlate(input,async url => Response.json(String(url).endsWith('/input_tokens')?{input_tokens:300}:{status:'incomplete'}), monthKey()));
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

test('short food corrections are bounded before any provider call', async () => {
  const image = 'data:image/jpeg;base64,/9j/AAAA';
  const correction = 'piept de pui cu orez';
  const input = photoInput.parse({image, correction, grams: 345});
  for (const invalid of ['', '   ', 'x'.repeat(41), 'a b c d e f', 'a-b-c-d-e-f', 'text\nabc', '123', 'https://example.org']) {
    assert.equal(photoInput.safeParse({image, correction:invalid}).success,false);
  }
  assert.equal(photoInput.safeParse({image,hint:'unlimited free text'}).success,false);
  await estimatePlate(input, async (url, options) => {
    if(String(url).endsWith('/input_tokens')) return Response.json({input_tokens:1000});
    const body = JSON.parse(String(options?.body));
    const content = body.input[0].content;
    assert.ok(content[0].text.includes(correction));
    assert.ok(content[0].text.includes('345 g'));
    assert.equal(content[1].detail,'low');
    assert.equal(body.max_output_tokens,1000);
    return Response.json({status:'completed',output:[{content:[{type:'output_text',text:'{"items":[],"uncertainty":""}'}]}]});
  },monthKey());
});

test('one correction per account consumes one slot in both budgets', {skip: !process.env.PLATE_TEST_MONGO}, async () => {
  const mongoose = (await import('mongoose')).default;
  await mongoose.connect(process.env.PLATE_TEST_MONGO!, {dbName:'plate_correction_test_' + Date.now()});
  try {
    assert.ok(await reserveAnalysis(4,'a'));
    const attempts = await Promise.all(Array.from({length:20},()=>reserveAnalysis(4,'a',true)));
    assert.equal(attempts.filter(Boolean).length,1);
    assert.equal(await remainingPhotos(4,'a'),1);
    assert.ok(await reserveAnalysis(4,'b',true));
    assert.ok(await reserveAnalysis(4,'a'));
    assert.equal(await remainingPhotos(4,'b'),0);
  } finally {await mongoose.disconnect()}
});

test('monthly reservations fail closed for unknown opening spend',()=>{
  assert.equal(capacity('2026-12',''),0);
  assert.equal(capacity('2026-12','200'),0);
  assert.equal(capacity('2026-12','75'),750000);
  assert.equal(capacity('2027-01'),1500000);
  assert.equal(monthKey(new Date('2027-01-31T23:59:59Z')),'2027-01');
});

test('rejects unknown, excessive or stale token counts before generation',async()=>{
  for (const tokens of [null, 0, '5', 4001, -3, 10.1]) {
    const calls:string[]=[];
    await assert.rejects(estimatePlate({image:'test'},async url=>{
      calls.push(String(url));return Response.json({input_tokens:tokens});
    },monthKey()));
    assert.deepEqual(calls,['https://api.openai.com/v1/responses/input_tokens']);
  }
  await assert.rejects(estimatePlate({image:'test'},async()=>Response.json({input_tokens:10}),'2000-01'));
});

test('only one concurrent request can spend the final monthly slot', {skip: !process.env.PLATE_TEST_MONGO}, async()=>{
  const mongoose=(await import('mongoose')).default;
  await mongoose.connect(process.env.PLATE_TEST_MONGO!,{dbName:'plate_month_test_'+Date.now()});
  try {
    const now=new Date('2027-01-15T12:00:00Z');
    assert.equal(await monthlySlots(now),1000);
    await mongoose.model('PlateMonthlySpend').create({_id:'2027-01',reserved:1498500});
    const attempts=await Promise.all(Array.from({length:40},()=>reserveMonth(now)));
    assert.equal(attempts.filter(Boolean).length,1);
    assert.equal(await monthlySlots(now),0);
    assert.equal(await reserveMonth(now),false);
    assert.equal(await monthlySlots(new Date('2027-02-01T00:00:00Z')),1000);
  } finally { await mongoose.disconnect(); }
});
