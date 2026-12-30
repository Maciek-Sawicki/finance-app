import { processDue } from "../services/recurringTransaction.service.js";
import { scheduleJob } from "./scheduleJob.js";

// Half the interval; overlapping runs are safe anyway (processDue's compare-and-swap).
const LOCK_TTL_MS = 5 * 60 * 1000;

export const startRecurringTransactionJob = () =>
  scheduleJob("recurringTransactionsJob", "*/10 * * * *", LOCK_TTL_MS, async () => {
    const booked = await processDue();
    if (booked > 0) console.log(`Cron: booked ${booked} recurring transaction(s).`);
  });
