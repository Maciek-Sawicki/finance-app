"use client";

import React, { createContext, useCallback, useContext, useState, useEffect } from "react";
import type { Loadable } from "@/components/Dashboard/DashboardCard";
import { CategoriesService } from "@/services/categories";
import type { Category } from "@/lib/types";

type CategoriesContextType = {
  categories: Category[];
  /** The same list, telling "still loading" and "failed" apart from "none". */
  loadable: Loadable<Category[]>;
  refreshCategories: () => Promise<void>;
};

const CategoriesContext = createContext<CategoriesContextType>({
  categories: [],
  loadable: undefined,
  refreshCategories: async () => {},
});

const NONE: Category[] = [];

export const CategoriesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loadable, setLoadable] = useState<Loadable<Category[]>>();

  const refreshCategories = useCallback(async () => {
    try {
      setLoadable(await CategoriesService.getAll());
    } catch (e) {
      console.error("Failed to fetch categories", e);
      setLoadable((previous) => previous ?? null);
    }
  }, []);

  useEffect(() => {
    refreshCategories();
  }, [refreshCategories]);

  return (
    <CategoriesContext.Provider value={{ categories: loadable ?? NONE, loadable, refreshCategories }}>
      {children}
    </CategoriesContext.Provider>
  );
};

export const useCategories = () => useContext(CategoriesContext);
