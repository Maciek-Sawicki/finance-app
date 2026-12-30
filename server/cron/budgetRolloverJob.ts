import cron from "node-cron";
import { rollOverDue } from "../services/budget.service.js";
import { withLock } from "./withLock.js";

const LOCK_TTL_MS = 10 * 60 * 1000; // overlapping runs are safe anyway (markRolledOver's compare-and-swap)

// Hourly: a new period only becomes due once per day at most, so an hour's
// delay after midnight UTC is the worst case.
export const startBudgetRolloverJob = () => {
  cron.schedule("15 * * * *", async () => {
    try {
      await withLock("budgetRolloverJob", LOCK_TTL_MS, async () => {
        const created = await rollOverDue();
        if (created > 0) console.log(`Cron: created ${created} budget period(s).`);
      });
    } catch (err) {
      console.error("Cron error:", err);
    }
  });
};
