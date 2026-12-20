import { BodyMeasurement } from './models/body-measurement.model';
import { apiMetrics } from './middleware/metrics';
import { webHeaders } from './middleware/web-headers';
import mongoose from 'mongoose';
import express from 'express';
import fs from 'fs';
import path from 'path';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env, isProduction } from './config/env';
import { initFirebaseAdmin } from './config/firebase-admin';
import { connectMongo } from './db/mongo';
import { requireAuth } from './middleware/auth';
import { errorHandler, notFound } from './middleware/error';
import nutritionRoutes from './routes/nutrition.routes';
import { NutritionRecord } from './models/nutrition-record.model';
import meRoutes from './routes/me.routes';
import workoutsRoutes from './routes/workouts.routes';
import runningRoutes from './routes/running-sessions.routes';
import migrateRoutes from './routes/migrate.routes';
import { apiLimiter, accountLimiter } from './middleware/rate-limit';
import { resumeAccountDeletions } from './services/account-deletion';
import { Workout } from './models/workout.model';
import { RunningSession } from './models/running-session.model';
import { WeightEntry } from './models/weight-entry.model';
import { UserProfile } from './models/user-profile.model';
import { AccountDeletion } from './models/account-deletion.model';

async function main() {
  initFirebaseAdmin();
  await connectMongo();
  // Idempotency relies on these indexes, including on an existing database.
  await Promise.all([
    Workout.createIndexes(),
    NutritionRecord.createIndexes(),
    RunningSession.createIndexes(),
    AccountDeletion.createIndexes(),
    WeightEntry.createIndexes(),
    BodyMeasurement.createIndexes(),
    UserProfile.createIndexes(),
  ]);
  resumeAccountDeletions();

  const app = express();
  app.disable('x-powered-by');
  if (isProduction) {
    // in productie stam dupa un reverse proxy; fara asta express-rate-limit
    // nu poate identifica IP-ul real din X-Forwarded-For
    app.set('trust proxy', 1);
  }
  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigin,
      credentials: true,
      // The web and Capacitor clients need the limiter's delay across origins.
      exposedHeaders: ['Retry-After'],
    }),
  );

  if (!isProduction) {
    app.use(morgan('dev'));
  } else {
    const metrics = apiMetrics();
    app.use('/api', metrics.observe);
    setInterval(() => {
      const minute = metrics.flush();
      if (minute.requests) console.info('[api-minute]', JSON.stringify(minute));
    }, 60_000).unref();
  }

  let draining = false;
  app.get('/api/ready', (_req, res) => {
    const ready = !draining && mongoose.connection.readyState === 1;
    res.status(ready ? 200 : 503).json({ ready });
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      uptime: process.uptime(),
      revision: process.env.RENDER_GIT_COMMIT ?? null,
    });
  });

  app.use('/api/', apiLimiter, (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  }, express.json({ limit: '2mb' }));

  app.use('/api/nutrition', requireAuth, accountLimiter, nutritionRoutes);
  app.use('/api/me', requireAuth, accountLimiter, meRoutes);
  app.use('/api/workouts', requireAuth, accountLimiter, workoutsRoutes);
  app.use('/api/running-sessions', requireAuth, accountLimiter, runningRoutes);
  app.use('/api/migrate', requireAuth, accountLimiter, migrateRoutes);

  if (isProduction) {
    // Serveste frontend-ul doar daca build-ul exista langa server (deploy all-in-one).
    // Pe un host doar-API (Render/Railway, cu frontend-ul pe Firebase Hosting) folderul
    // lipseste si sarim peste, ca sa nu crape sendFile pe fisier inexistent.
    const frontendPath = path.join(__dirname, '../../dist/FitTrack-Angular/browser');
    if (fs.existsSync(path.join(frontendPath, 'index.html'))) {
      app.use(webHeaders(frontendPath));
      app.use(express.static(frontendPath, {
        setHeaders: (res, filename) => {
          if (filename.endsWith('.html') || /\/(firebase-config\.js|ngsw\.json|ngsw-worker\.js)$/.test(filename))
            res.setHeader('Cache-Control', 'no-cache');
          else if (/-[A-Z0-9]{8}\.(css|js)$/.test(filename))
            res.setHeader('Cache-Control', 'public,max-age=31536000,immutable');
        },
      }));
      app.get('*', (_req, res, next) => {
        if (_req.path.startsWith('/api/')) return next();
        res.set('Cache-Control', 'no-cache');
        res.sendFile(path.join(frontendPath, 'index.html'));
      });
    }
  }

  app.use(notFound);
  app.use(errorHandler);

  const server = app.listen({ port: env.port, backlog: 8192 }, () => {
    console.log(`[server] listening on http://localhost:${env.port}`);
  });
  // Leave pooled connections available for the next burst from the proxy.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 70_000;
  server.requestTimeout = 90_000;
  const shutdown = () => {
    if (draining) return;
    draining = true;
    const deadline = setTimeout(() => process.exit(1), 30000);
    deadline.unref();
    server.close(async () => {
      await mongoose.disconnect();
      clearTimeout(deadline);
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[fatal]', isProduction ? 'Server startup failed' : err);
  process.exit(1);
});
