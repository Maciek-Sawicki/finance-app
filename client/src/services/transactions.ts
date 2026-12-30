import api from "@/lib/api";
import type { Transaction } from "@/lib/types";

type PaginatedResponse<T> = {
  data: T[];
  total: number;
  page: number;
  totalPages: number;
};

type NewTransaction = Pick<Transaction, "type" | "amount" | "date" | "settled"> & {
  accountId: string;
  categoryId: string;
  description: string;
  exclude: boolean;
};

type NewTransfer = {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  toAmount?: number;
  description: string;
  date: string;
};

export const TransactionsService = {
  getAll: async (params?: Record<string, string | number | undefined>): Promise<PaginatedResponse<Transaction>> => {
    const res = await api.get("/transactions", { params });
    return res.data;
  },
  getById: async (id: string): Promise<Transaction> => {
    const res = await api.get(`/transactions/${id}`);
    return res.data;
  },
  getByAccountId: async (accountId: string): Promise<Transaction[]> => {
    const res = await api.get(`/transactions`, { params: { accountId: accountId } });
    return res.data;
  },
  /** Returns the new transaction's id. */
  create: async (transaction: NewTransaction): Promise<string> => {
    const res = await api.post("/transactions", transaction);
    return res.data.transaction._id;
  },
  update: async (id: string, transaction: Partial<NewTransaction>): Promise<Transaction> => {
    const res = await api.put(`/transactions/${id}`, transaction);
    return res.data;
  },
  delete: async (id: string): Promise<void> => {
    await api.delete(`/transactions/${id}`);
  },
  toggleSettled: async (id: string): Promise<Transaction> => {
    const res = await api.patch(`/transactions/${id}/toggle-settled`);
    return res.data;
  },
  /** Returns the id of one of its two transactions; deleting that deletes the transfer. */
  createTransfer: async (transfer: NewTransfer): Promise<string> => {
    const res = await api.post("/transactions/transfer", transfer);
    return res.data.transactions[0]._id;
  },
  getLastTransactions: async (limit: number = 5): Promise<Transaction[]> => {
    const res = await api.get("/transactions/last", { params: { limit } });
    return res.data;
  }
};
