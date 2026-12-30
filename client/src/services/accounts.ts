import api from "@/lib/api";
import type { Account, TotalBalanceResponse, AccountSummaryResponse } from "@/lib/types";

export const AccountsService = {
  getAll: async (currency?: string): Promise<Account[]> => {
    const res = await api.get("/accounts", {
      params: {
        targetCurrency: currency,
      },
    });
    return res.data;
  },

  getById: async (id: string): Promise<Account> => {
    const res = await api.get(`/accounts/${id}`);
    return res.data;
  },

  create: async (account: Partial<Account>): Promise<Account> => {
    const res = await api.post("/accounts", account);
    return res.data;
  },

  update: async (id: string, account: Partial<Account>): Promise<Account> => {
    const res = await api.put(`/accounts/${id}`, account);
    return res.data;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/accounts/${id}`);
  },

  setDefault: async (id: string): Promise<void> => {
    await api.post(`/accounts/${id}/default`);
  },
  getTotalBalanceAndCurrency: async (currency: string = "USD"): Promise<TotalBalanceResponse> => {
    const res = await api.get(`/accounts/total-balance?targetCurrency=${currency}`);
    return res.data;
  },  
  getDefaultAccount: async (): Promise<Account> => {
    const res = await api.get("/accounts/default");
    return res.data; 
  },
  getSummary: async (currency: string = "USD"): Promise<AccountSummaryResponse> => {
    const res = await api.get(`/accounts/summary?targetCurrency=${currency}`);
    return res.data;
  },
  
};
