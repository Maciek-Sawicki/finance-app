import cron from 'node-cron';
import { scheduleJob } from '../cron/scheduleJob.js';
import { withLock } from '../cron/withLock.js';

jest.mock('node-cron', () => ({ __esModule: true, default: { schedule: jest.fn() } }));
jest.mock('../cron/withLock.js', () => ({ withLock: jest.fn((_name: string, _ttl: number, fn: () => Promise<void>) => fn()) }));

const mockedSchedule = jest.mocked(cron.schedule);

// Captures what scheduleJob hands to node-cron: the tick handler and the
// "execution:missed" listener.
const schedule = (job: () => Promise<void>) => {
  const listeners: Record<string, () => void> = {};
  mockedSchedule.mockReturnValue({ on: (event: string, fn: () => void) => { listeners[event] = fn; } } as unknown as ReturnType<typeof cron.schedule>);
  scheduleJob('testJob', '*/10 * * * *', 60_000, job);
  const tick = mockedSchedule.mock.calls[0]![1] as () => Promise<void>;
  return { tick, missed: listeners['execution:missed']! };
};

describe('scheduleJob', () => {
  beforeEach(() => jest.clearAllMocks());

  it('runs the job under the named lock on each tick', async () => {
    const job = jest.fn().mockResolvedValue(undefined);
    const { tick } = schedule(job);

    await tick();

    expect(withLock).toHaveBeenCalledWith('testJob', 60_000, job);
    expect(job).toHaveBeenCalledTimes(1);
  });

  it('runs the job right away when node-cron reports a missed tick', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const job = jest.fn().mockResolvedValue(undefined);
    const { missed } = schedule(job);

    missed();
    await new Promise(setImmediate);

    expect(job).toHaveBeenCalledTimes(1);
  });

  it('logs a failing job instead of throwing out of the scheduler', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { tick } = schedule(jest.fn().mockRejectedValue(new Error('boom')));

    await expect(tick()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith('Cron error (testJob):', expect.any(Error));
  });
});
