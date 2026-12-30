import api from "@/lib/api";
import type { ImportMapping, ImportPreview, ImportRecord, ImportTransaction } from "@/lib/types";

const importForm = (accountId: string, file: File, mapping?: ImportMapping) => {
  const form = new FormData();
  form.append("accountId", accountId);
  if (mapping) form.append("mapping", JSON.stringify(mapping));
  form.append("file", file);
  return form;
};

export const ImportService = {
  /** What importing the file would add; nothing is saved. */
  preview: async (accountId: string, file: File, mapping?: ImportMapping): Promise<ImportPreview> => {
    const res = await api.post("/imports/preview", importForm(accountId, file, mapping));
    return res.data;
  },
  create: async (accountId: string, file: File, mapping: ImportMapping): Promise<ImportRecord> => {
    const res = await api.post("/imports", importForm(accountId, file, mapping));
    return res.data.import;
  },
  getImports: async (): Promise<ImportRecord[]> => {
    const res = await api.get("/imports");
    return res.data;
  },

  getImportTransactions: async (
    importId: string
  ): Promise<ImportTransaction[]> => {
    const res = await api.get(`/imports/${importId}/transactions`);
    return res.data;
  },

  updateCategories: async (importId: string, transactionIds: string[], categoryId: string) => {
    await api.patch(`/imports/${importId}/categories`, {
      updates: transactionIds.map((transactionId) => ({ transactionId, categoryId })),
    });
  },

  deleteImport: async (importId: string) => {
    const res = await api.delete(`/imports/${importId}`);
    return res.data;
  },
};
