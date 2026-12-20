import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dailyLimit, estimatePlate, photoInput, plateResult} from '../src/services/plate-analysis';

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
