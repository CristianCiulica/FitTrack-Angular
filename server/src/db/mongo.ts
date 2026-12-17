import mongoose from 'mongoose';
import { env } from '../config/env';

export async function connectMongo(): Promise<void> {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.mongoUri, { autoIndex: true, serverSelectionTimeoutMS: 8000, waitQueueTimeoutMS: 5000 });
  console.log('[mongo] connected');
}
