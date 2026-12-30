"use client";

import * as React from "react";
import { useLocation } from "react-router-dom";
import { AppSidebar } from "@/components/Navigation/AppSidebar";
import { SidebarProvider, SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { AddTransactionButton } from "@/components/Transactions/AddTransactionButton";
import { AccountsProvider } from "@/contexts/AccountsContext";
import { CategoriesProvider } from "@/contexts/CategoriesContext";
import { TransactionAddedContext } from "@/hooks/useOnTransactionAdded";

export const ProtectedLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  const [added, setAdded] = React.useState(0);

  return (
    <SidebarProvider>
      <AccountsProvider>
        <CategoriesProvider>
          <div className="flex flex-1 h-svh overflow-hidden relative">
            <AppSidebar />
            <SidebarInset className="relative flex min-w-0 flex-1 flex-col">
              <div className="flex h-12 shrink-0 items-center px-3 md:pr-10">
                <SidebarTrigger className="size-9" />
                <AddTransactionButton onChanged={() => setAdded((count) => count + 1)} />
              </div>
              {/* Keyed: every page starts scrolled to the top. */}
              <main key={pathname} className="min-h-0 flex-1 overflow-y-auto p-4 pt-0 max-sm:pb-24">
                <TransactionAddedContext.Provider value={added}>
                  <React.Suspense fallback={<PageSkeleton />}>{children}</React.Suspense>
                </TransactionAddedContext.Provider>
              </main>
            </SidebarInset>
          </div>
        </CategoriesProvider>
      </AccountsProvider>
    </SidebarProvider>
  );
};

const PageSkeleton = () => (
  <div className="mx-auto w-full max-w-7xl space-y-4 md:px-6">
    <Skeleton className="h-8 w-40" />
    <Skeleton className="h-60 rounded-xl" />
  </div>
);
