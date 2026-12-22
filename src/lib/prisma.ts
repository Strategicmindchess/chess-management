import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';

// Bump the cache key after schema changes so hot reload cannot reuse an older client.
const globalForPrisma = globalThis as unknown as { prisma_v6?: PrismaClient };

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is not set.');
  }

  const isDev = process.env.NODE_ENV !== 'production';

  // Railway PostgreSQL allows 500 connections (measured Dec 2026). Each query
  // takes a few hundred ms because the database is far from the web server, so
  // 5 connections made everyone queue when ~50 players were online at once.
  const adapter = new PrismaPg({
    connectionString,
    max: isDev ? 3 : 15,                // dev needs fewer; prod caps at 15
    idleTimeoutMillis: 30_000,           // free idle connections after 30s
    connectionTimeoutMillis: 10_000,
  });

  return new PrismaClient({
    adapter,
    log: isDev ? ['warn', 'error'] : ['error'],
  });
}

export const prisma = globalForPrisma.prisma_v6 ?? createPrismaClient();

// Reuse the same client across hot-reloads in development instead of
// creating a new connection pool on every file change.
if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma_v6 = prisma;
}

