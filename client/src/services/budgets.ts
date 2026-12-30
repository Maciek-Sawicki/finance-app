import api from "@/lib/api";
import type { Budget } from "@/lib/types";

/** What the API accepts; status and a repeating budget's endDate are worked out by the server. */
type BudgetInput = Pick<Budget, "amount" | "currency" | "startDate" | "type" | "recurrencePeriod" | "carryOver"> & {
  endDate?: string;
};

export const BudgetsService = {
  getAll: async (targetCurrency?: string): Promise<Budget[]> => {
    const res = await api.get("/budgets", {
      params: targetCurrency ? { targetCurrency } : {},
    });
    return res.data;
  },

  getBudgetsByType : async (targetCurrency: string, status: string): Promise<Budget[]> => {
    const res = await api.get(`/budgets/by-status/${status}`, {
      params: { targetCurrency }
    });
    return res.data;
  },

  getById: async (id: string, targetCurrency?: string): Promise<Budget> => {
    const res = await api.get(`/budgets/${id}`, {
      params: targetCurrency ? { targetCurrency } : {},
    });
    return res.data;
  },

  getHistoryByCategory: async (
    categoryId: string,
    targetCurrency?: string
  ): Promise<Budget[]> => {
    const res = await api.get(`/budgets/history/${categoryId}`, {
      params: targetCurrency ? { targetCurrency } : {},
    });
    return res.data;
  },

  create: async (budget: BudgetInput & { categoryId: string }): Promise<Budget> => {
    const res = await api.post("/budgets", budget);
    return res.data;
  },

  update: async (id: string, budget: BudgetInput): Promise<Budget> => {
    const res = await api.put(`/budgets/${id}`, budget);
    return res.data;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/budgets/${id}`);
  },
};
