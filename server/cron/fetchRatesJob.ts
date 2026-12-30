import cron from 'node-cron';
import { fetchAndSaveRates, refreshIfStale } from '../services/exchangeRate.service.js';
import { withLock } from './withLock.js';

const LOCK_TTL_MS = 5 * 60 * 1000; // one HTTP call + one insert - 5 minutes is generous

export const fetchRatesJob = () => {
  cron.schedule('0 */6 * * *', async () => {
    try {
      await withLock('fetchRatesJob', LOCK_TTL_MS, async () => {
        console.log('Cron: updating exchange rates...');
        await fetchAndSaveRates("USD");
      });
    } catch (err) {
      console.error('Cron error:', err);
    }
  });
};

// On startup: fetch now if the stored rates are missing or older than one
// cron interval (fresh database, or the server was down over a scheduled run).
// No lock: a restart must not skip this, and replicas racing here only store
// one extra rates document.
export const refreshRatesOnStartup = async () => {
  try {
    if (await refreshIfStale("USD")) console.log('Startup: exchange rates fetched.');
  } catch (err) {
    console.error('Startup: could not fetch exchange rates:', err);
  }
};
