import { useEffect, useRef, useState } from "react";
import { fetchSavedOrders, watchSavedOrders } from "./sharedOrders";

export default function useSharedOrders(deskId, day, open) {
  const [history, setHistory] = useState(null);
  const [failure, setFailure] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const refresh = useRef(null);

  useEffect(() => {
    if (!deskId || !open) return;
    setFailure(null);
    setHistory(null);
    setRefreshing(false);
    let active = true;
    let liveVersion = 0;
    let pending = false;
    const unsubscribe = watchSavedOrders(deskId, day, (orders, fromCache) => {
      if (!active) return;
      if (!fromCache) liveVersion++;
      setHistory({ deskId, day, orders, fromCache });
      setFailure(null);
    }, (error) => {
      if (!active) return;
      setHistory(null);
      setFailure({
        deskId,
        day,
        message: error.code === "permission-denied"
          ? "This team link is no longer active. Check that you opened the latest link."
          : "Shared history couldn't load. Check your connection and tap Refresh.",
      });
      refresh.current = () => setAttempt((previous) => previous + 1);
    });
    refresh.current = async () => {
      if (pending) return;
      pending = true;
      setRefreshing(true);
      const version = liveVersion;
      try {
        const orders = await fetchSavedOrders(deskId, day);
        // A newer listener event takes priority over a late refresh response.
        if (active && version === liveVersion) {
          setHistory({ deskId, day, orders, fromCache: false });
          setFailure(null);
        }
      } catch {
        if (active && version === liveVersion) {
          setFailure({ deskId, day, message: "Refresh failed. Check your connection and try again." });
        }
      } finally {
        pending = false;
        if (active) setRefreshing(false);
      }
    };
    return () => {
      active = false;
      refresh.current = null;
      unsubscribe();
    };
  }, [deskId, day, open, attempt]);

  return {
    refreshing,
    refresh: () => refresh.current?.(),
    history: open && history?.deskId === deskId && history?.day === day ? history : null,
    error: open && failure?.deskId === deskId && failure?.day === day ? failure.message : "",
  };
}
