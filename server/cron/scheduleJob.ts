import cron from "node-cron";
import { withLock } from "./withLock.js";

// Runs `job` on a cron `expression` under the distributed lock, logging errors.
// lockTtlMs must be shorter than the interval: the lock is never released
// (see withLock.ts), so a TTL equal to the interval can still be held, by a
// few milliseconds, when the next tick arrives - and that tick is skipped.
//
// node-cron 4 drops a tick whose timer fired late (an event-loop stall, a
// laptop or VM waking from sleep) and only emits "execution:missed". Running
// the job right away instead keeps it on time; every job is idempotent and
// the lock stops replicas from all doing it.
export const scheduleJob = (name: string, expression: string, lockTtlMs: number, job: () => Promise<void>) => {
  const run = async () => {
    try {
      await withLock(name, lockTtlMs, job);
    } catch (err) {
      console.error(`Cron error (${name}):`, err);
    }
  };

  const task = cron.schedule(expression, run, { name });
  task.on("execution:missed", () => {
    console.warn(`Cron: '${name}' missed its scheduled time, running it now.`);
    void run();
  });
  return task;
};
