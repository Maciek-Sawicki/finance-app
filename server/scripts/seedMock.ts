// Fills the development user with a year of realistic mock data, dated
// relative to today. The same day always gives the same data.
// Usage: npm run seed:mock              (refuses if the user already has transactions)
//        npm run seed:mock -- --reset   (deletes the dev user's data first; other users are untouched)
import "dotenv/config";
import mongoose from "mongoose";
import User from "../models/user.model.js";
import Account from "../models/account.model.js";
import Budget from "../models/budget.model.js";
import Category from "../models/category.model.js";
import Import from "../models/import.model.js";
import RecurringTransaction from "../models/recurringTransaction.model.js";
import Settings from "../models/settings.model.js";
import Transaction from "../models/transaction.model.js";
import Transfer from "../models/transfer.model.js";
import * as budgets from "../services/budget.service.js";
import * as recurring from "../services/recurringTransaction.service.js";
import * as transfers from "../services/transfer.service.js";
import { initDefaultCategoriesForUser } from "../libs/utils/createCategories.js";
import { addDays, addMonths } from "../libs/utils/dates.js";
import { roundMoney } from "../libs/utils/money.js";

const EMAIL = "dev@cashora.local";
const MONTHS = 13; // the current month and the 12 before it

const uri = process.env.MONGO_URI;
if (!uri) throw new Error("Missing MONGO_URI (see docker-compose.dev.yml).");
if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed mock data with NODE_ENV=production.");

// Small seeded generator (LCG), so every run gives the same amounts.
let seed = 42;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const between = (min: number, max: number) => min + random() * (max - min);
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];

const now = new Date();
const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
const thisMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));

const EXTRA_CATEGORIES = [
  { name: "Housing", type: "expense", icon: "🏠" },
  { name: "Bills", type: "expense", icon: "💡" },
  { name: "Eating out", type: "expense", icon: "🍽️" },
  { name: "Subscriptions", type: "expense", icon: "📺" },
  { name: "Travel", type: "expense", icon: "✈️" },
  { name: "Freelance", type: "income", icon: "💻" },
] as const;

// [category, account, times per month, min, max, descriptions]
const EVERYDAY = [
  ["Food", "card", 9, 28, 240, ["Biedronka", "Lidl", "Auchan", "Żabka"]],
  ["Food", "cash", 3, 8, 45, ["Bakery", "Farmers market"]],
  ["Eating out", "card", 5, 32, 160, ["Pizza place", "Sushi", "Lunch", "Coffee"]],
  ["Transport", "main", 4, 12, 130, ["Fuel", "Uber", "Train ticket"]],
  ["Shopping", "card", 2, 60, 480, ["Allegro", "Zara", "IKEA", "Decathlon"]],
  ["Entertainment", "main", 2, 25, 140, ["Cinema", "Concert", "Board game"]],
  ["Health", "main", 1, 30, 260, ["Pharmacy", "Dentist"]],
] as const;

// [name, category, day of month, amount]
const MONTHLY = [
  ["Salary", "Salary", 10, 9200],
  ["Rent", "Housing", 5, 2650],
  ["Electricity and gas", "Bills", 14, 289.4],
  ["Internet and phone", "Bills", 18, 119],
  ["Netflix", "Subscriptions", 7, 49],
  ["Spotify", "Subscriptions", 21, 23.99],
  ["Gym", "Health", 3, 129],
] as const;

await mongoose.connect(uri);
try {
  const user = await User.findOne({ email: EMAIL });
  if (!user) throw new Error(`${EMAIL} does not exist - run npm run seed:dev first.`);
  const userId = user._id;

  if (process.argv.includes("--reset")) {
    // Native collections: a real delete, soft-deleted documents included.
    for (const model of [Transaction, Transfer, Budget, RecurringTransaction, Import, Account, Category]) {
      await model.collection.deleteMany({ userId });
    }
    await initDefaultCategoriesForUser(userId);
  } else if (await Transaction.exists({ userId })) {
    throw new Error(`${EMAIL} already has transactions. Use: npm run seed:mock -- --reset (deletes that user's data).`);
  }

  await Settings.updateOne({ userId }, { defaultCurrency: "PLN", favoriteCurrencies: ["PLN", "EUR", "USD"] });

  for (const category of EXTRA_CATEGORIES) {
    if (!(await Category.exists({ userId, name: category.name, type: category.type }))) await Category.create({ ...category, userId });
  }
  const categoryIds = new Map((await Category.find({ userId })).map((c) => [c.name, c._id]));
  const categoryId = (name: string) => {
    const id = categoryIds.get(name);
    if (!id) throw new Error(`Category ${name} is missing - run with --reset.`);
    return id;
  };

  await Account.updateMany({ userId }, { isDefault: false });
  const [main, savings, eur, cash, card] = await Account.create([
    { userId, name: "Main account", type: "bank", currency: "PLN", startingBalance: 6400, icon: "🏦", isDefault: true },
    { userId, name: "Savings", type: "savings", currency: "PLN", startingBalance: 18000, icon: "🐷", description: "Emergency fund" },
    { userId, name: "Euro account", type: "bank", currency: "EUR", startingBalance: 850, icon: "💶" },
    { userId, name: "Cash", type: "cash", currency: "PLN", startingBalance: 300, icon: "💵" },
    { userId, name: "Credit card", type: "credit", currency: "PLN", startingBalance: -420, icon: "💳" },
  ], { ordered: true });
  const accountIds = { main: main._id, card: card._id, cash: cash._id };

  const statement = await Import.create({
    userId, accountId: main._id, fileName: "statement.csv", uploadDate: addDays(today, -6), status: "completed",
    rowCount: 5, importedCount: 3, skippedCount: 2, duplicateCount: 1, duplicateRows: [4],
    importErrors: [{ rowNumber: 5, message: "Invalid date" }], importIdToken: `mock-${userId}`,
  });

  const rows: object[] = [];
  const add = (date: Date, type: "income" | "expense", accountId: mongoose.Types.ObjectId, category: string | null, amount: number, description: string, more: object = {}) => {
    if (date > today) return;
    rows.push({
      userId, accountId, type, date, description, categoryId: category && categoryId(category), amount: roundMoney(amount, "PLN"),
      settled: date < addDays(today, -2), ...more, // the last days are still pending
    });
  };

  for (let i = MONTHS - 1; i >= 0; i--) {
    const month = addMonths(thisMonth, -i);
    const monthDays = addDays(addMonths(month, 1), -1).getUTCDate();
    const holidays = month.getUTCMonth() === 11 || month.getUTCMonth() === 6;

    for (const [name, category, day, amount] of MONTHLY) {
      add(addDays(month, day - 1), name === "Salary" ? "income" : "expense", main._id, category, amount, name);
    }
    for (const [category, account, times, min, max, names] of EVERYDAY) {
      for (let n = 0; n < times; n++) {
        add(addDays(month, Math.floor(random() * monthDays)), "expense", accountIds[account], category, between(min, max) * (holidays ? 1.25 : 1), pick(names));
      }
    }
    if (i % 2 === 0) add(addDays(month, 15), "income", eur._id, "Freelance", between(300, 900), "Website project");
    if (month.getUTCMonth() === 6) {
      add(addDays(month, 11), "expense", eur._id, "Travel", 640, "Holiday apartment");
      add(addDays(month, 13), "expense", eur._id, "Travel", 212.5, "Boat trip");
    }
    if (i % 3 === 0) add(addDays(month, 24), "income", savings._id, "Investments", between(60, 180), "Interest");

    for (const [day, to, amount] of [[11, savings, 800], [12, cash, 150], [25, card, 2300]] as const) {
      const date = addDays(month, day);
      if (date <= today) await transfers.create(userId, { fromAccountId: main._id, toAccountId: to._id, amount, date });
    }
  }

  // Edge cases the UI has to cope with.
  for (const [n, amount] of [64.2, 18.9, 240].entries()) add(addDays(today, -8 - n), "expense", main._id, null, amount, `CARD PAYMENT ${1041 + n}`, { importId: statement._id });
  add(addDays(today, -4), "expense", card._id, "Shopping", 1899, "New washing machine, paid for my parents (they will pay me back)", { exclude: true });
  add(today, "expense", card._id, "Eating out", 74.5, "Lunch");
  await Transaction.insertMany(rows);

  // Budgets start two months back; the rollover creates the later periods.
  for (const [category, amount, carryOver] of [["Food", 1500, false], ["Transport", 400, true], ["Entertainment", 250, false]] as const) {
    await budgets.create(userId, { categoryId: String(categoryId(category)), amount, currency: "PLN", startDate: addMonths(thisMonth, -2), type: "recurring", recurrencePeriod: "monthly", carryOver });
  }
  await budgets.rollOverDue();
  // Fixed and deliberately too small, so one budget is over its limit on any day of the month.
  await budgets.create(userId, { categoryId: String(categoryId("Eating out")), amount: 300, currency: "PLN", startDate: addDays(today, -30), endDate: addDays(today, 7) });

  // Next due dates lie in the future: the past occurrences are booked above.
  for (const [name, category, day, amount] of MONTHLY) {
    const due = addDays(thisMonth, day - 1);
    await recurring.create(userId, {
      name, description: name, amount, frequency: "monthly", settled: true, isActive: name !== "Gym",
      categoryId: String(categoryId(category)), accountId: String(main._id), nextDueDate: due > today ? due : addMonths(due, 1),
    });
  }

  const count = await Transaction.countDocuments({ userId });
  console.log(`${EMAIL}: ${count} transactions, 5 accounts, 4 active budgets, ${MONTHLY.length} recurring rules.`);
} finally {
  await mongoose.disconnect();
}
