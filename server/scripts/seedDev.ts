// Creates the local development user (and exchange rates, which a fresh
// database lacks until the 6-hourly cron runs). Safe to run repeatedly.
// Usage: npm run seed:dev   (reads server/.env)
import "dotenv/config";
import mongoose from "mongoose";
import User from "../models/user.model.js";
import { signUp } from "../services/auth.service.js";
import { fetchAndSaveRates, getLatestDocument } from "../services/exchangeRate.service.js";

export const DEV_USER = {
  username: "dev",
  email: "dev@cashora.local",
  firstName: "Dev",
  lastName: "User",
  password: "devpassword",
  country: "PL",
};

const uri = process.env.MONGO_URI;
if (!uri) throw new Error("Missing MONGO_URI (see docker-compose.dev.yml).");
if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed a development user with NODE_ENV=production.");

await mongoose.connect(uri);
try {
  if (await User.exists({ email: DEV_USER.email })) {
    console.log(`User ${DEV_USER.email} already exists.`);
  } else {
    await signUp(DEV_USER);
    console.log(`Created ${DEV_USER.email} / ${DEV_USER.password}`);
  }
  if (!(await getLatestDocument("USD"))) {
    await fetchAndSaveRates("USD");
    console.log("Fetched exchange rates.");
  }
  console.log(`Skip the login screen: set DEV_AUTO_LOGIN_EMAIL=${DEV_USER.email} in server/.env (development only).`);
} finally {
  await mongoose.disconnect();
}
