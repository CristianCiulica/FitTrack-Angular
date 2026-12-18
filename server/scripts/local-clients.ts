import { connect, type Socket } from 'node:net';
import { request as httpRequest } from 'node:http';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';

async function main() {
  const port = Number(process.argv[2]);
  if (!process.send || !Number.isInteger(port)) throw Error('Use scripts/local-load.ts');
  const origin = 'http://127.0.0.1:' + port;
  const users = Array.from({ length: 5000 }, (_, i) => 'runner-' + i);
  const clients: Socket[] = [];
  const day = '2025-01-15';
  try {
    const diaryOnly = process.argv.includes('--diary');
    const paths = diaryOnly
      ? ['/nutrition?scope=entries&from=' + day + '&to=' + day]
      : [
          '/me',
          '/workouts?limit=100',
          '/running-sessions?limit=100',
          '/nutrition?from=2025-01-01&to=' + day,
          '/me/weight-entries/' + day,
        ];
    const latencies = paths.map(() => [] as number[]);
    let errors = 0,
      active = 0,
      peak = 0,
      retries = 0;
    const warm = process.argv.includes('--connected');
    if (warm) {
      // Establish connections in batches so the local kernel accept queue
      // does not become the benchmark. Send all HTTP requests in one tick.

      for (let i = 0; i < users.length; i += 50) {
        await Promise.all(
          users.slice(i, i + 50).map(async () => {
            const socket = connect(port, '127.0.0.1');
            clients.push(socket);
            await once(socket, 'connect');
            socket.on('error', () => {});
          }),
        );
        await wait(5);
      }
      console.log('Connected', clients.length);
    }
    const start = performance.now();
    async function request(uid: string, index: number) {
      const t = performance.now();
      peak = Math.max(peak, ++active);
      try {
        const options = {
          method: index === 4 ? 'PUT' : 'GET',
          headers: { authorization: 'Bearer ' + uid, 'content-type': 'application/json' },
          body: index === 4 ? '{"weightKg":75}' : undefined,
          signal: AbortSignal.timeout(10000),
        };
        const socket = clients.pop();
        const response = socket
          ? await new Promise<Response>((resolve, reject) => {
              const req = httpRequest(
                origin + paths[index],
                { ...options, createConnection: () => socket },
                (res) => {
                  let buffer = '';
                  res.on('data', (chunk) => (buffer += chunk));
                  res.on('end', () => resolve(new Response(buffer, { status: res.statusCode })));
                  res.on('error', reject);
                },
              );
              req.on('error', reject);
              req.end(options.body);
            })
          : await fetch(origin + paths[index], options).catch(async (error) => {
              if (!process.argv.includes('--retry') || error.name !== 'TypeError') throw error;
              retries++;
              await wait(index === 4 ? 500 + Math.random() * 1500 : 1500 + Math.random() * 1000);
              return fetch(origin + paths[index], options);
            });
        const data = (await response.json()) as any;
        if (
          !response.ok ||
          (diaryOnly && (data.records.length !== 1 || data.records[0].id !== 'item-' + uid)) ||
          (index === 3 &&
            (data.records.length !== 3 ||
              data.records.some((r: any) => !r.id.endsWith('-' + uid)))) ||
          (index === 1 &&
            (data.workouts.length !== 12 || data.workouts.some((w: any) => w.userId !== uid))) ||
          (index === 2 && (data.sessions[0].userId !== uid || data.sessions[0].route))
        ) {
          throw Error('Unexpected response ' + response.status);
        }
      } catch (e) {
        if (++errors <= 3) console.error(e);
      } finally {
        latencies[index].push(performance.now() - t);
        active--;
      }
    }
    const burst = diaryOnly || warm || process.argv.includes('--burst');
    if (burst) {
      console.log('5,000 concurrent requests from separate accounts');
      await Promise.all(users.map((uid, i) => request(uid, i % paths.length)));
    } else {
      console.log('5,000 virtual users, one operation every 12s each, staggered over 60s');
      await Promise.all(
        users.map(async (uid, i) => {
          for (let k = 0; k < paths.length; k++) {
            await wait(Math.max(0, start + i * 2.4 + k * 12000 - performance.now()));
            await request(uid, (k + i) % paths.length);
          }
        }),
      );
    }
    const elapsed = (performance.now() - start) / 1000;

    for (const [i, times] of [...latencies, latencies.flat()].entries()) {
      times.sort((a, b) => a - b);
      console.log(
        paths[i] || 'overall',
        times.length,
        'p50/p95/p99 ms',
        ...[0.5, 0.95, 0.99].map((q) => Math.round(times[Math.ceil(q * times.length) - 1])),
      );
    }
    console.log({
      peak,
      elapsed,
      errors,
      retries,
      okPerSecond: Math.round(((burst ? 5000 : 25000) - errors) / elapsed),
    });
    if (errors) process.exitCode = 1;
  } finally {
    for (const socket of clients) socket.destroy();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
