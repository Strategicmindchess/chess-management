/**
 * API Tests — GET /api/class-feedback/pending
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));

const mockRequireRole = vi.fn();
vi.mock('@/lib/dal', () => ({
  requireRole: (...args: any[]) => mockRequireRole(...args),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    studentProfile: { findUnique: vi.fn() },
    classLog: { findMany: vi.fn() },
  },
}));

import { GET } from '@/app/api/class-feedback/pending/route';
import { prisma } from '@/lib/prisma';

function makeRequest() {
  return new NextRequest('http://localhost/api/class-feedback/pending', { method: 'GET' });
}

describe('GET /api/class-feedback/pending', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('P1 — returns pending class logs for student', async () => {
    mockRequireRole.mockResolvedValue({ id: 'user-1' });
    (prisma.studentProfile.findUnique as any).mockResolvedValue({ id: 'student-1', enrollments: [{ batchId: 'b-1', joinedAt: new Date('2026-01-01') }] });

    const logs = [{ id: 'log-1', classInstance: { completedAt: new Date() } }];
    (prisma.classLog.findMany as any).mockResolvedValue(logs);

    const res = await GET(makeRequest(), {} as any);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.pendingClassLogs.map((l: { id: string }) => l.id)).toEqual(['log-1']);
    
    // Verify query structure
    const callArgs = (prisma.classLog.findMany as any).mock.calls[0][0];
    expect(callArgs.where.classInstance.status).toBe('COMPLETED');
    expect(callArgs.where.OR[0].batchId).toBe('b-1');
    expect(callArgs.where.classFeedbacks.none.studentProfileId).toBe('student-1');
  });

  it('P2 — non-student role → 403', async () => {
    mockRequireRole.mockRejectedValue(new Error('Forbidden'));

    const res = await GET(makeRequest(), {} as any);

    expect(res.status).toBe(403);
  });
});
