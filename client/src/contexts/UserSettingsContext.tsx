"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import api from "@/lib/api";
import { useAuth } from "./AuthContext";

export interface UserSettings {
  defaultCurrency: string;
  favoriteCurrencies: string[];
  locale: string;
  country?: string;
  theme?: "light" | "dark" | "system";
  dateFormat?: string;
}

interface SettingsContextType {
  settings: UserSettings | null;
  updateSettings: (updates: Partial<UserSettings>) => Promise<void>;
  loading: boolean;
  refreshSettings: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

export const UserSettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const queue = useRef(Promise.resolve());
  const saved = useRef<UserSettings | null>(null); // as the server has it
  const lastChange = useRef(0);

  const fetchSettings = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.get("/settings/me");
      saved.current = res.data;
      setSettings(res.data);
    } catch (err) {
      console.error("Error fetching settings:", err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      // Signed out: the next user must not see these.
      saved.current = null;
      setSettings(null);
      setLoading(true);
      return;
    }
    fetchSettings();
  }, [user, fetchSettings]);

  // Shown at once, sent one after another so quick changes can't overtake each
  // other. Rejects when a change isn't saved, after going back to what is.
  const updateSettings = (updates: Partial<UserSettings>) => {
    const change = ++lastChange.current;
    setSettings((prev) => prev && { ...prev, ...updates });
    const request = queue.current.then(async () => {
      try {
        const res = await api.patch("/settings/me", updates);
        saved.current = res.data;
      } finally {
        if (change === lastChange.current) setSettings(saved.current);
      }
    });
    queue.current = request.catch(() => {});
    return request;
  };

  return (
    <SettingsContext.Provider
      value={{settings, updateSettings, loading, refreshSettings: fetchSettings}}
    >
      {children}
    </SettingsContext.Provider>
  );
};

export const useUserSettings = () => {
  const context = useContext(SettingsContext);
  if (!context) throw new Error("useUserSettings must be used within UserSettingsProvider");
  return context;
};
