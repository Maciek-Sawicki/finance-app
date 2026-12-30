import { lazy, Suspense, useEffect, useState, type ComponentType } from "react";
import { matchPath, Navigate, Outlet, Route, Routes } from "react-router-dom";
import PrivateRoute from "@/components/PrivateRoute";
import { ProtectedLayout } from "@/layouts/ProtectedLayout";

// Each page is a file of its own, so opening the app only loads the one shown.
const PAGES = [
  { path: "/", load: () => import("@/pages/Dashboard") },
  { path: "/profile", load: () => import("@/pages/Profile") },
  { path: "/accounts", load: () => import("@/pages/AccountsDashboard") },
  { path: "/accounts/all/*", load: () => import("@/pages/Accounts") },
  { path: "/accounts/:id", load: () => import("@/pages/AccountPage") },
  { path: "/categories/all/*", load: () => import("@/pages/Categories") },
  { path: "/categories/*", load: () => import("@/pages/CategoriesDashboard") },
  { path: "/transactions/all/*", load: () => import("@/pages/Transactions") },
  { path: "/budgets/all/*", load: () => import("@/pages/Budgets") },
  { path: "/budgets/*", load: () => import("@/pages/BudgetsDashboard") },
  { path: "/recurring-transactions/all/*", load: () => import("@/pages/RecurringTransactions") },
  { path: "/import/*", load: () => import("@/pages/Imports") },
].map(({ path, load }) => {
  const page = {
    path,
    Page: lazy(load) as ComponentType,
    load: () => load().then((module) => { page.Page = module.default; }),
  };
  return page;
});

/**
 * A page that is already loaded is rendered directly: lazy() would still show
 * the skeleton for 300 ms, React's shortest time for one. The choice is kept
 * while the page is open, since switching would start it over.
 */
function PageView({ page }: { page: (typeof PAGES)[number] }) {
  const [Page] = useState(() => page.Page);
  return <Page />;
}

const AuthLayout = lazy(() => import("@/layouts/AuthLayout").then((module) => ({ default: module.AuthLayout })));
const SignIn = lazy(() => import("@/pages/SignIn"));
const SignUp = lazy(() => import("@/pages/SignUp"));

// Fetched next to the "who is signed in" request instead of after it. A failure
// shows up when the page itself is rendered.
PAGES.find(({ path }) => matchPath(path, location.pathname))?.load().catch(() => {});

/** Stays in place while the pages inside change. */
function Shell() {
  // The other pages follow once this one is up, so moving between them is instant.
  useEffect(() => {
    const timer = setTimeout(() => PAGES.forEach(({ load }) => load().catch(() => {})), 2000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <ProtectedLayout>
      <Outlet />
    </ProtectedLayout>
  );
}

export default function AppRouter() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route element={<AuthLayout />}>
          <Route path="/signin" element={<SignIn />} />
          <Route path="/signup" element={<SignUp />} />
        </Route>
        <Route element={<PrivateRoute><Shell /></PrivateRoute>}>
          {PAGES.map((page) => <Route key={page.path} path={page.path} element={<PageView page={page} />} />)}
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
