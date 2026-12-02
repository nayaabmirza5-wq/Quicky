import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../utils/logger.js';
import { NotificationEvent } from '../modules/notifications/notificationEvent.model.js';
import { PushToken } from '../modules/notifications/pushToken.model.js';

let connectionPromise: Promise<void> | null = null;

function sanitizeMongoUri(raw: string): string {
  const uri = raw.trim().replace(/^["']+|["']+$/g, '').replace(/\s+/g, '');
  if (uri.includes('/esakhi')) {
    return uri.replace('/esakhi', '/Esakhi');
  }
  return uri;
}

export async function connectDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }
  if (!connectionPromise) {
    const mongoUri = sanitizeMongoUri(process.env.MONGODB_URI || env.MONGODB_URI);

    const connectWithUri = async (uri: string): Promise<void> => {
      await mongoose.connect(uri, {
        dbName: 'Esakhi',
        serverSelectionTimeoutMS: 5_000,
        maxPoolSize: 10,
      });
      void Promise.all([NotificationEvent.init(), PushToken.init()]).catch((err) => {
        logger.warn('Index init warning', { error: String(err) });
      });
      logger.info('Connected to MongoDB database: Esakhi');
    };

    connectionPromise = connectWithUri(mongoUri)
      .catch((err) => {
        connectionPromise = null;
        throw err;
      });
  }
  await connectionPromise;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    connectionPromise = null;
  }
}
