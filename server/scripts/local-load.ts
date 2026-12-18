// Run from server/ with node --import tsx scripts/local-load.ts.
// Local synthetic identities only. No Firebase credentials, production URI or external requests.
import { randomUUID } from 'node:crypto';
import { fork } from 'node:child_process';
import { join } from 'node:path';
import { once } from 'node:events';
import mongoose from 'mongoose';
import express from 'express';
import { Workout } from '../src/models/workout.model';
import { RunningSession } from '../src/models/running-session.model';
import { WeightEntry } from '../src/models/weight-entry.model';
import { UserProfile } from '../src/models/user-profile.model';
import { AccountDeletion } from '../src/models/account-deletion.model';
import { NutritionRecord } from '../src/models/nutrition-record.model';
import { accountLimiter } from '../src/middleware/rate-limit';
import { errorHandler } from '../src/middleware/error';

async function main() {
  const database = 'ft_load_' + randomUUID().replaceAll('-', '');
  process.env.MONGO_URI = 'mongodb://127.0.0.1:37148/' + database;
  const { connectMongo } = await import('../src/db/mongo');
  const app = express();
  const { makeRequireAuth } = await import('../src/middleware/auth');
  const auth = makeRequireAuth({
    auth: () => ({ verifyIdToken: async (uid: string) => ({ uid }) }) as any,
    deletionExists: (uid) => AccountDeletion.exists({ uid }),
  });
  app.use(express.json(), auth, accountLimiter);
  app.use('/me', (await import('../src/routes/me.routes')).default);
  app.use('/workouts', (await import('../src/routes/workouts.routes')).default);
  app.use('/running-sessions', (await import('../src/routes/running-sessions.routes')).default);
  app.use('/nutrition', (await import('../src/routes/nutrition.routes')).default);
  app.use(errorHandler);
  await connectMongo();
  const server = app.listen({ port: 0, host: '127.0.0.1', backlog: 8192 });
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Missing local port');
    const users = Array.from({ length: 5000 }, (_, i) => 'runner-' + i);
    await Promise.all([
      Workout.init(),
      RunningSession.init(),
      WeightEntry.init(),
      UserProfile.init(),
      AccountDeletion.init(),
      NutritionRecord.init(),
    ]);
    const day = '2025-01-15';
    const exercises = Array.from({ length: 5 }, () => ({
      exerciseName: 'Bench Press',
      muscleGroup: 'Chest',
      sets: 3,
      reps: 12,
      weight: 28,
    }));
    const route = Array.from({ length: 80 }, (_, i) => [42 + i / 1000, 20 + i / 1000]);
    await UserProfile.collection.insertMany(users.map((uid) => ({ uid, displayName: 'Demo' })));
    for (let i = 0; i < users.length; i += 250) {
      const group = users.slice(i, i + 250);
      await Workout.collection.insertMany(
        group.flatMap((userId) =>
          Array.from({ length: 12 }, () => ({
            userId,
            date: day,
            name: 'Upper body',
            exercises,
            kind: 'session',
            durationSeconds: 2400,
          })),
        ),
      );
      await RunningSession.collection.insertMany(
        group.map((userId) => ({
          userId,
          route,
          startedAt: day + 'T09:00:00Z',
          durationSeconds: 500,
        })),
      );
      await NutritionRecord.collection.insertMany(
        group.flatMap((userId) => [
          {
            userId,
            recordId: 'item',
            date: day,
            data: {
              id: 'item-' + userId,
              date: day,
              kind: 'entry',
              meal: 'lunch',
              amount: 150,
              food: {
                name: 'Rice',
                basis: 'g',
                origin: 'manual',
                values: { kcal: 130, protein: 3, fat: 0, carbs: 28 },
              },
            },
          },
          { userId, recordId: 'saved', date: null, data: { id: 'saved-' + userId, kind: 'food' } },
          {
            userId,
            recordId: 'complete',
            date: day,
            data: { id: 'complete-' + userId, date: day, kind: 'complete' },
          },
        ]),
      );
    }
    // The generator must never block the server's event loop when opening sockets.
    const options = process.argv.slice(2);
    const child = fork(join(__dirname, 'local-clients.ts'), [String(address.port), ...options]);
    const [exitCode] = await once(child, 'exit');
    const writes = await WeightEntry.countDocuments();
    console.log({ writes });
    if (
      exitCode !== 0 ||
      writes !==
        (options.includes('--diary')
          ? 0
          : options.includes('--burst') || options.includes('--connected')
            ? 1000
            : 5000)
    )
      process.exitCode = 1;
  } finally {
    server.close();
    server.closeAllConnections();
    if (mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
