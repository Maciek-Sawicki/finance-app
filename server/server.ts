import fs from "fs";
import https from "https";

import app from './app.js';
import { fetchRatesJob, refreshRatesOnStartup } from "./cron/fetchRatesJob.js";
import { startRecurringTransactionJob } from "./cron/recurringTransactionsJob.js";
import { startBudgetRolloverJob } from "./cron/budgetRolloverJob.js";

import connectMongoDB from './db/connectMongoDB.js';

const PORT = process.env.PORT || 5000;

const httpsOptions = {
  key: fs.readFileSync("./certs/server.key"),
  cert: fs.readFileSync("./certs/server.cert"),
};

const httpsServer = https.createServer(httpsOptions, app);

httpsServer.listen(PORT, async () => {
  console.log(`HTTPS server running on port ${PORT}`);
  await connectMongoDB(); // exits the process on failure

  void refreshRatesOnStartup(); // logs its own errors, must not block startup

  fetchRatesJob();
  startRecurringTransactionJob();
  startBudgetRolloverJob();
});

