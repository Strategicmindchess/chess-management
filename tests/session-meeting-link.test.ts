import { describe, it, expect, vi, beforeEach } from 'vitest';
const { db, auth } = vi.hoisted(() => ({
  db: { classInstance: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() } },
  auth: vi.fn(),
}));
vi.mock('@/lib/prisma', () => ({ prisma: db }));
vi.mock('@/lib/dal', () => ({ requireRole: auth }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
import { updateClassInstance } from '@/actions/manage-sessions';
import { sessionMeetingLinkSchema } from '@/lib/validation/batch';
const input = { instanceId: 'session-a', newDate: '2026-12-13', newStartTime: '19:00', newEndTime: '19:55' };
describe('Session meeting link override', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.classInstance.findUnique.mockResolvedValue({ id: 'session-a', batchId: 'batch-a', status: 'SCHEDULED', date: new Date('2026-12-12T18:30:00Z'), startTime: '19:00' });
    db.classInstance.update.mockResolvedValue({});
  });
  it('saves a trimmed override on exactly the selected session', async () => {
    expect(await updateClassInstance({ ...input, meetLinkOverride: ' https://meet.google.com/new-link ' })).toEqual({ success: true });
    expect(auth).toHaveBeenCalledWith(['ADMIN']);
    expect(db.classInstance.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'session-a' }, data: expect.objectContaining({ meetLinkOverride: 'https://meet.google.com/new-link' }) }));
  });
  it('clears the override to null to restore batch fallback', async () => {
    await updateClassInstance({ ...input, meetLinkOverride: '  ' });
    expect(db.classInstance.update.mock.calls[0][0].data.meetLinkOverride).toBeNull();
  });
  it('omitting link preserves existing override', async () => {
    await updateClassInstance(input);
    expect(db.classInstance.update.mock.calls[0][0].data.meetLinkOverride).toBeUndefined();
  });
  it.each(['javascript:alert(1)', 'data:text/html,hello', 'ftp://example.com', 'not a url', 'https://user:pass@example.com', 'https://' + 'x'.repeat(2048)])('rejects unsafe or invalid URL %s', async link => {
    expect((await updateClassInstance({ ...input, meetLinkOverride: link })).success).toBe(false);
    expect(db.classInstance.update).not.toHaveBeenCalled();
  });
  it.each(['CANCELLED', 'COMPLETED'])('cannot edit %s sessions', async status => {
    db.classInstance.findUnique.mockResolvedValue({ status });
    expect((await updateClassInstance({ ...input, meetLinkOverride: 'https://meet.google.com/new' })).success).toBe(false);
    expect(db.classInstance.update).not.toHaveBeenCalled();
  });
  it('denies unauthorized callers before mutation', async () => {
    auth.mockRejectedValue(new Error('Forbidden'));
    await expect(updateClassInstance(input)).rejects.toThrow('Forbidden');
    expect(db.classInstance.update).not.toHaveBeenCalled();
  });
  it('supports null and omitted optional values', () => {
    expect(sessionMeetingLinkSchema.parse(null)).toBeNull();
    expect(sessionMeetingLinkSchema.parse(undefined)).toBeUndefined();
  });
  it('does not leak Prisma errors or local paths to the user', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      db.classInstance.update.mockRejectedValue(new Error('Invalid prisma invocation C:/Users/private Unknown argument meetLinkOverride'));
      const result = await updateClassInstance({ ...input, meetLinkOverride: 'https://meet.google.com/new' });
      expect(result).toEqual({ success: false, error: 'Failed to update class instance.' });
      expect(log).toHaveBeenCalled();
    } finally { log.mockRestore(); }
  });

});
