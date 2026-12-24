import { useEffect, useState } from "react";
import { hasOrderAccess, sharedOrdersEnabled, watchSavedOrders, watchSession } from "./sharedOrders";

export default function useSharedOrders(day, open) {
  const [access, setAccess] = useState(sharedOrdersEnabled ? "checking" : "disabled");
  const [history, setHistory] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!sharedOrdersEnabled) return;
    let check = 0;
    const unsubscribe = watchSession(async (user) => {
      const current = ++check;
      setHistory(null);
      if (!user) {
        setAccess("signed-out");
        return;
      }
      setAccess("checking");
      try {
        const allowed = await hasOrderAccess(user);
        if (current === check) setAccess(allowed ? "allowed" : "denied");
      } catch {
        if (current === check) setAccess("unavailable");
      }
    });
    return () => { check++; unsubscribe(); };
  }, []);

  useEffect(() => {
    if (access !== "allowed" || !open) return;
    setError("");
    setHistory(null);
    return watchSavedOrders(day, (orders, fromCache) => {
      setHistory({ day, orders, fromCache });
    }, () => {
      setHistory(null);
      setError("Shared history couldn't load. Check your connection or sign in again.");
    });
  }, [access, day, open]);

  return { access, history: access === "allowed" && history?.day === day ? history : null, error };
}
