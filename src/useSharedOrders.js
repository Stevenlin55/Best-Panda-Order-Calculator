import { useEffect, useState } from "react";
import { watchSavedOrders } from "./sharedOrders";

export default function useSharedOrders(deskId, day, open) {
  const [history, setHistory] = useState(null);
  const [failure, setFailure] = useState(null);

  useEffect(() => {
    if (!deskId || !open) return;
    setFailure(null);
    setHistory(null);
    return watchSavedOrders(deskId, day, (orders, fromCache) => {
      setHistory({ deskId, day, orders, fromCache });
    }, (error) => {
      setHistory(null);
      setFailure({
        deskId,
        day,
        message: error.code === "permission-denied"
          ? "This team link is no longer active. Check that you opened the latest link."
          : "Shared history couldn't load. Check your connection and reopen History.",
      });
    });
  }, [deskId, day, open]);

  return {
    history: open && history?.deskId === deskId && history?.day === day ? history : null,
    error: open && failure?.deskId === deskId && failure?.day === day ? failure.message : "",
  };
}
