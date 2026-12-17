import 'dotenv/config';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function clientOrigins(configured: string, renderHost?: string): string[] {
  const origins = new Set(configured.split(',').map(origin => origin.trim()).filter(Boolean));
  origins.add('https://localhost');
  origins.add('capacitor://localhost');
  // Only the FitTrack Render deployment serves the companion GitHub Pages client.
  if (renderHost === 'fittrack-angular.onrender.com') {
    origins.add('https://cristianciulica.github.io');
  }
  return [...origins];
}

export const env = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  mongoUri: requireEnv('MONGO_URI'),
  corsOrigin: clientOrigins(process.env.CORS_ORIGIN ?? 'http://localhost:4200', process.env.RENDER_EXTERNAL_HOSTNAME),
  firebaseServiceAccountPath: process.env.FIREBASE_SERVICE_ACCOUNT_PATH ?? '',
  firebaseServiceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? '',
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID ?? '',
};

export const isProduction = env.nodeEnv === 'production';
