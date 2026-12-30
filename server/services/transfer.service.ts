import mongoose from "mongoose";
import * as accountRepository from "../repositories/account.repository.js";
import * as categoryRepository from "../repositories/category.repository.js";
import * as transactionRepository from "../repositories/transaction.repository.js";
import * as transferRepository from "../repositories/transfer.repository.js";
import * as exchangeRateService from "./exchangeRate.service.js";
import type { CurrencyService } from "./exchangeRate.service.js";
import type { Id, MongooseSessionFactory } from "../types/common.js";
import { roundMoney } from "../libs/utils/money.js";

type AccountRepository = typeof accountRepository;
type CategoryRepository = typeof categoryRepository;
type TransactionRepository = typeof transactionRepository;
type TransferRepository = typeof transferRepository;

interface TransferInput {
  fromAccountId: Id;
  toAccountId: Id;
  amount: number;
  toAmount?: number;
  date?: Date | string;
  description?: string;
}

// Its own "transfer" type (not "expense"), so it stays out of expense
// category pickers, budgets and recurring rules - only transfers use it.
const TRANSFER_CATEGORY = {
  name: "Transfer",
  type: "transfer",
  icon: "🔄",
  color: "#888888",
  favorite: false,
} as const;

const domainError = (message: string, status: number): Error => Object.assign(new Error(message), { status });

export const createTransferService = (
  accountRepository: AccountRepository,
  categoryRepository: CategoryRepository,
  transactionRepository: TransactionRepository,
  transferRepository: TransferRepository,
  currencyService: CurrencyService,
  mongooseInstance: MongooseSessionFactory = mongoose
) => {
  const getOrCreateTransferCategory = async (userId: Id, session: mongoose.ClientSession) => {
    const existing = await categoryRepository.findByNameAndType(userId, TRANSFER_CATEGORY.name, TRANSFER_CATEGORY.type, { session });
    if (existing) return existing;
    return categoryRepository.create({ ...TRANSFER_CATEGORY, userId }, { session });
  };

  const create = async (userId: Id, data: TransferInput) => {
    const { fromAccountId, toAccountId, toAmount: customToAmount, date, description } = data;

    if (fromAccountId === toAccountId) {
      throw domainError("From and To accounts must be different.", 400);
    }

    const [fromAccount, toAccount] = await Promise.all([
      accountRepository.findById(userId, fromAccountId),
      accountRepository.findById(userId, toAccountId),
    ]);
    if (!fromAccount || !toAccount) {
      throw domainError("One of the accounts not found.", 404);
    }

    // Each side in its own account's minor unit; 0.4 JPY rounds to 0.
    const amount = roundMoney(data.amount, fromAccount.currency);
    if (!(amount > 0)) throw domainError("Amount must be a positive number.", 400);

    let toAmount = amount;
    let exchangeRate = 1;

    if (fromAccount.currency !== toAccount.currency) {
      if (customToAmount && !isNaN(customToAmount)) {
        toAmount = roundMoney(customToAmount, toAccount.currency);
        if (!(toAmount > 0)) throw domainError("toAmount must be a positive number.", 400);
        exchangeRate = Number((toAmount / amount).toFixed(6));
      } else {
        try {
          toAmount = await currencyService.convertCurrency(amount, fromAccount.currency, toAccount.currency);
        } catch (err) {
          throw domainError(err instanceof Error ? err.message : String(err), 400);
        }
        exchangeRate = Number((toAmount / amount).toFixed(6));
      }
    }

    const transferDate = date || new Date();

    // A transfer is a Transfer doc + two Transaction docs (+ possibly a new
    // "Transfer" category) that all must land together or not at all -
    // previously these were 3-4 independent writes, so a failure partway
    // through left half a transfer on the books.
    const session = await mongooseInstance.startSession();
    let transfer!: Awaited<ReturnType<TransferRepository["create"]>>;
    let expenseTransaction!: Awaited<ReturnType<TransactionRepository["createMany"]>>[number];
    let incomeTransaction!: Awaited<ReturnType<TransactionRepository["createMany"]>>[number];

    try {
      await session.withTransaction(async () => {
        const transferCategory = await getOrCreateTransferCategory(userId, session);

        transfer = await transferRepository.create({
          userId,
          fromAccountId,
          toAccountId,
          fromAmount: amount,
          toAmount,
          exchangeRate,
        }, { session });

        [expenseTransaction, incomeTransaction] = await transactionRepository.createMany([
          {
            userId,
            accountId: fromAccountId,
            type: "expense",
            amount,
            date: transferDate,
            settled: true,
            categoryId: transferCategory._id,
            description: description
              ? `Transfer to ${toAccount.name} (${toAmount} ${toAccount.currency}): ${description}`
              : `Transfer to ${toAccount.name} (${toAmount} ${toAccount.currency})`,
            transferId: transfer._id,
          },
          {
            userId,
            accountId: toAccountId,
            type: "income",
            amount: toAmount,
            date: transferDate,
            settled: true,
            categoryId: transferCategory._id,
            description: description
              ? `Transfer from ${fromAccount.name} (${amount} ${fromAccount.currency}): ${description}`
              : `Transfer from ${fromAccount.name} (${amount} ${fromAccount.currency})`,
            transferId: transfer._id,
          },
        ], { session });
      });
    } finally {
      await session.endSession();
    }

    return { transfer, transactions: [expenseTransaction, incomeTransaction] };
  };

  // Removes the Transfer and both of its legs together - deleting only one
  // leg would leave money appearing on (or vanishing from) the other account.
  const remove = async (userId: Id, transferId: Id): Promise<boolean> => {
    const session = await mongooseInstance.startSession();
    let deleted = false;
    try {
      await session.withTransaction(async () => {
        await transactionRepository.deleteByTransfer(userId, transferId, { session });
        deleted = Boolean(await transferRepository.deleteById(userId, transferId, { session }));
      });
    } finally {
      await session.endSession();
    }
    return deleted;
  };

  return { create, remove };
};

const defaultService = createTransferService(
  accountRepository,
  categoryRepository,
  transactionRepository,
  transferRepository,
  exchangeRateService
);

export type TransferService = ReturnType<typeof createTransferService>;

export const { create, remove } = defaultService;
