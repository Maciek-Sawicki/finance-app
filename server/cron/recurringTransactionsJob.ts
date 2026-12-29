import cron from "node-cron";
import { processDue } from "../services/recurringTransaction.service.js";
import { withLock } from "./withLock.js";

const LOCK_TTL_MS = 10 * 60 * 1000; // one interval; overlapping runs are safe anyway (processDue's compare-and-swap)

export const startRecurringTransactionJob = () => {
  cron.schedule("*/10 * * * *", async () => {
    try {
      await withLock("recurringTransactionsJob", LOCK_TTL_MS, async () => {
        const booked = await processDue();
        if (booked > 0) console.log(`Cron: booked ${booked} recurring transaction(s).`);
      });
    } catch (err) {
      console.error("Cron error:", err);
    }
  });
};
