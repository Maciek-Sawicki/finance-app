"use client";

import * as React from "react";
import { AppSidebar } from "@/components/Navigation/AppSidebar";
import { SidebarProvider, SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import { AccountsProvider } from "@/contexts/AccountsContext";
import { RecurringTransactionsProvider } from "@/contexts/RecurringTransactionsContext";
import { CategoriesProvider } from "@/contexts/CategoriesContext";

export const ProtectedLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <SidebarProvider>
      <AccountsProvider>
        <CategoriesProvider>
        <RecurringTransactionsProvider>
          <div className="flex flex-1 h-svh overflow-hidden relative">
            <AppSidebar />
            <SidebarInset className="relative flex min-w-0 flex-1 flex-col">
              <div className="flex h-12 shrink-0 items-center px-3">
                <SidebarTrigger className="size-9" />
              </div>
              <main className="min-h-0 flex-1 overflow-y-auto p-4 pt-0">
                {children}
              </main>
            </SidebarInset>
          </div>
        </RecurringTransactionsProvider>
        </CategoriesProvider>
      </AccountsProvider>
    </SidebarProvider>
  );
};
