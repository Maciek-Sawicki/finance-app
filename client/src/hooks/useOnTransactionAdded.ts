import { createContext, useContext, useEffect, useRef } from "react";

/** Goes up each time the app-wide "Add transaction" dialog changes something. */
export const TransactionAddedContext = createContext(0);

/** Runs `callback` (a page's reload) after a transaction is added from the top bar. */
export function useOnTransactionAdded(callback: () => void) {
  const version = useContext(TransactionAddedContext);
  const seen = useRef(version);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    callback();
  }, [version, callback]);
}
