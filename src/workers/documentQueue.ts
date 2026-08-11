import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { config } from '../config/env.js';

let connection: Redis | null = null;
let isRedisAvailable = true;

export function getRedisConnection(): Redis {
  if (connection) return connection;

  const redisUrl = config.redisUrl || process.env.REDIS_URL;

  try {
    if (redisUrl) {
      connection = new Redis(redisUrl, {
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        retryStrategy: (times) => {
          if (times > 3) {
            isRedisAvailable = false;
            console.warn('[Redis] Connection offline. Worker disabled.');
            return null; // Stop retrying after 3 attempts
          }
          return Math.min(times * 1000, 3000);
        },
        tls: redisUrl.startsWith('rediss://') ? { rejectUnauthorized: false } : undefined,
      });
    } else {
      connection = new Redis({
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        retryStrategy: (times) => (times > 3 ? null : 1000),
      });
    }

    connection.on('error', (err) => {
      if (isRedisAvailable) {
        console.warn(`[Redis] Connection warning: ${err.message}`);
      }
    });
  } catch (err: any) {
    console.warn('[Redis] Initialization error:', err.message);
    connection = new Redis({ lazyConnect: true, maxRetriesPerRequest: 1, enableOfflineQueue: false });
  }

  return connection;
}

export const DOCUMENT_QUEUE_NAME = 'document-processing';

export const documentQueue = new Queue(DOCUMENT_QUEUE_NAME, {
  connection: getRedisConnection(),
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 5000,
    },
    removeOnComplete: true,
  },
});
