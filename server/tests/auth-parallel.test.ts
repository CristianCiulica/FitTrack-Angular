import test from 'node:test';
import assert from 'node:assert/strict';

test('parallel requests share only in-flight verification and later requests check revocation again', async () => {
  process.env.MONGO_URI = 'mongodb://localhost/not-used';
  const { makeRequireAuth } = await import('../src/middleware/auth');
  let checks = 0,
    passed = 0;
  const middleware = makeRequireAuth({
    auth: () =>
      ({
        verifyIdToken: async (uid: string, revoked: boolean) => {
          checks++;
          assert.equal(revoked, true);
          if (uid === 'offline') throw { code: 'app/network-error' };
          return { uid };
        },
      }) as any,
    deletionExists: () => Promise.resolve(null) as any,
  });
  let status = 0;
  const res = {
    status: (code: number) => {
      status = code;
      return res;
    },
    json: () => {},
  };
  const send = (token: string) =>
    middleware({ headers: { authorization: 'Bearer ' + token } } as any, res as any, () => {
      passed++;
    });
  await Promise.all([send('a'), send('a'), send('b')]);
  assert.equal(checks, 2);
  assert.equal(passed, 3);
  await send('a');
  assert.equal(checks, 3);
  await send('offline');
  assert.equal(status, 503);
  await send('offline');
  assert.equal(checks, 5);
});
