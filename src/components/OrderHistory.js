import React, { useEffect, useRef, useState } from "react";
import { calculateTotals, formatCurrency } from "../orderUtils";
import { localDate, summarizeOrders, timestampLabel } from "../orderBook";
import { businessDate, businessTime } from "../sharedOrders";

export default function OrderHistory({ orders, date, onDateChange, notice, savedId, onClose, onOpen, onDelete, shared }) {
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const closeRef = useRef(null);
  const deleteTrigger = useRef(null);
  const cancelDeleteRef = useRef(null);
  const swipeStart = useRef(null);
  const pullStart = useRef(null);
  const [pullReady, setPullReady] = useState(false);
  const suppressTap = useRef(false);
  const savedCard = useRef(null);
  const showSavedCard = Boolean(savedId && orders.some(order => order.id === savedId));
  useEffect(() => {
    if (showSavedCard) savedCard.current?.scrollIntoView?.({ block: "nearest" });
  }, [showSavedCard]);
  useEffect(() => { closeRef.current?.focus(); }, []);
  useEffect(() => {
    if (deleteTarget) {
      cancelDeleteRef.current?.focus();
    } else if (deleteTrigger.current) {
      (deleteTrigger.current.isConnected ? deleteTrigger.current : closeRef.current)?.focus();
      deleteTrigger.current = null;
    }
  }, [deleteTarget]);
  useEffect(() => {
    if (deleteTarget && !deleting && !orders.some((order) => order.id === deleteTarget.id)) setDeleteTarget(null);
  }, [orders, deleteTarget, deleting]);
  const query = search.trim().toLowerCase();
  const sharedView = Boolean(shared && !shared.deviceHistory);
  const waiting = sharedView && !shared.history;
  const timeLabel = sharedView ? businessTime : timestampLabel;
  const dayOrders = sharedView ? orders : orders.filter((order) => date === "all" || localDate(order.savedAt) === date);
  const summary = summarizeOrders(dayOrders);
  const matches = dayOrders.filter((order) => {
    const customer = `${order.name || ""} ${order.phone || ""} ${order.note || ""}`.toLowerCase();
    return (!query || customer.includes(query) ||
      (query.replace(/\D/g, "").length >= 3 && (order.phone || "").replace(/\D/g, "").includes(query.replace(/\D/g, ""))));
  }).sort((a, b) => b.savedAt - a.savedAt);
  const dates = [...new Set([localDate(), date, ...orders.map((order) => localDate(order.savedAt))])].filter((day) => day !== "all").sort().reverse();

  function dismissDelete() {
    setDeleteTarget(null);
  }

  async function confirmDelete() {
    setDeleting(true);
    try {
      await onDelete(deleteTarget);
    } finally {
      setDeleting(false);
      dismissDelete();
    }
  }

  function requestDelete(order, trigger) {
    deleteTrigger.current = trigger;
    setDeleteTarget(order);
  }

  function handleSwipeEnd(event, order) {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start || start.pointer !== event.pointerId || start.orderId !== order.id) return;
    const left = start.x - event.clientX;
    if (left < 60 || left < Math.abs(start.y - event.clientY) * 1.5) return;
    suppressTap.current = true;
    requestDelete(order, event.currentTarget.querySelector(".history-card-delete"));
  }

  const canRefresh = sharedView && !shared.refreshing && !shared.syncBusy && !deleteTarget;

  function startPull(event) {
    const touch = event.touches[0];
    pullStart.current = canRefresh && event.touches.length === 1 && event.currentTarget.scrollTop <= 0
      ? { x: touch.clientX, y: touch.clientY } : null;
  }

  function movePull(event) {
    const start = pullStart.current;
    if (!start) return;
    const touch = event.touches[0];
    const distance = touch.clientY - start.y;
    if (event.touches.length !== 1 || distance < 0 || (Math.abs(touch.clientX - start.x) > 10 && Math.abs(touch.clientX - start.x) > distance)) {
      pullStart.current = null;
    }
    setPullReady(Boolean(pullStart.current && distance >= 65));
  }

  function endPull(event) {
    if (event.type === "touchend" && canRefresh && pullReady) shared.refresh();
    pullStart.current = null;
    setPullReady(false);
  }

  return (
    <section className="history-screen" role="dialog" aria-modal="true" aria-labelledby="history-title" onPointerDownCapture={() => { suppressTap.current = false; }} onKeyDown={(event) => {
      if (event.key === "Escape" && deleteTarget) {
        event.preventDefault();
        if (!deleting) dismissDelete();
      }
    }}>
      <header className="history-header">
        <div><h1 id="history-title">Past orders</h1><p>{sharedView ? "Shared orders · Central time" : "Saved on this device"}</p></div>
        {sharedView && <button className="history-refresh" type="button" onClick={shared.refresh} disabled={!canRefresh}>
          {shared.refreshing ? "Refreshing…" : "Refresh"}
        </button>}
        <button ref={closeRef} type="button" onClick={onClose} disabled={deleting}>‹ Menu</button>
      </header>
      <div className="history-filters">
        {shared && (shared.hasLocalOrders || shared.error || shared.history?.fromCache) && <div className="shared-history-controls">
          {shared.hasLocalOrders && <div className="shared-history-tabs" aria-label="History source">
            <button type="button" aria-pressed={sharedView} onClick={() => shared.setDeviceHistory(false)} disabled={shared.syncBusy || Boolean(deleteTarget)}>Shared</button>
            <button type="button" aria-pressed={!sharedView} onClick={() => shared.setDeviceHistory(true)} disabled={shared.syncBusy || Boolean(deleteTarget)}>This device{shared.localCount > 0 && ` (${shared.localCount} pending)`}</button>
          </div>}
          {shared.localCount > 0 && <button type="button" onClick={shared.importDeviceOrders} disabled={shared.syncBusy || Boolean(deleteTarget)}>
            {shared.syncBusy ? "Syncing device orders…" : `Sync ${shared.localCount} pending ${shared.localCount === 1 ? "order" : "orders"}`}
          </button>}
          {sharedView && shared.history?.fromCache && <small role="status">Offline copy. Totals may be out of date.</small>}
          {sharedView && shared.error && <small role="alert">{shared.error}</small>}
        </div>}
        <div className="history-date-row">
          <label>Order date
            {sharedView ? <input type="date" value={date} max={businessDate()} disabled={Boolean(deleteTarget)} onChange={(event) => { if (event.target.value) onDateChange(event.target.value); }} /> : <select value={date} disabled={Boolean(deleteTarget)} onChange={(event) => onDateChange(event.target.value)}>
              {dates.map((day) => <option key={day} value={day}>{day === localDate() ? `Today · ${new Date(`${day}T12:00:00`).toLocaleDateString([], { month: "short", day: "numeric" })}` : new Date(`${day}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</option>)}
              <option value="all">All dates</option>
            </select>}
          </label>
          {!waiting && <strong>{query ? `${matches.length} of ${summary.count}` : summary.count} {summary.count === 1 ? "order" : "orders"}</strong>}
        </div>
        {!waiting && <div className="history-summary" aria-label="Saved order totals">
          <div className="history-summary-total"><span>{date === "all" ? "Total saved orders" : "Daily order total"}</span><strong>{formatCurrency(summary.total)}</strong></div>
          <div className="history-summary-breakdown"><span>Before tax {formatCurrency(summary.subtotal)}</span><span>Tax {formatCurrency(summary.tax)}</span></div>
        </div>}
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} disabled={Boolean(deleteTarget)} placeholder="Search name or phone" aria-label="Search saved orders" />
        {notice && <div className="history-feedback" role="status">{notice}</div>}
      </div>
      <div className="history-list" onTouchStart={startPull} onTouchMove={movePull} onTouchEnd={endPull} onTouchCancel={endPull}>
        {pullReady && <div className="history-feedback" role="status">Release to refresh</div>}
        {matches.map((order) => {
          const totals = calculateTotals(order.items, order.taxRate);
          const label = order.name || order.phone || "Walk-in order";
          const count = order.items.reduce((sum, item) => sum + Number(item.quantity), 0);
          return (
            <div className="history-card" key={order.id} ref={order.id === savedId ? savedCard : null}>
              <div className="history-card-row"
                onPointerDown={(event) => {
                  if (event.pointerType !== "touch" || !event.isPrimary || deleteTarget || shared?.syncBusy) return;
                  swipeStart.current = { orderId: order.id, pointer: event.pointerId, x: event.clientX, y: event.clientY };
                }}
                onPointerUp={(event) => handleSwipeEnd(event, order)}
                onPointerCancel={() => { swipeStart.current = null; }}
                onClickCapture={(event) => {
                  if (!suppressTap.current || event.detail === 0) return;
                  suppressTap.current = false;
                  event.stopPropagation();
                }}>
                <button type="button" className="history-card-edit" onClick={() => onOpen(order)} disabled={shared?.syncBusy || Boolean(deleteTarget) || order.sharedImported} aria-label={`${order.sharedImported ? "Shared copy of" : "Edit"} ${label}, saved ${timeLabel(order.savedAt)}`}>
                  <span className="history-card-copy">
                    <small>{date === "all" && `${new Date(order.savedAt).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })} · `}{timeLabel(order.savedAt)} · {count} {count === 1 ? "item" : "items"}</small>
                    <strong>{label}</strong>
                    {order.name && order.phone && <span>{order.phone}</span>}
                    <span className="history-items">{order.items.map(item => [
                      `${item.quantity}× ${item.name}${item.note ? ` (${item.note})` : ""}`,
                      ...(item.extras || []).map(extra => extra.name), item.riceSide?.name,
                    ].filter(Boolean).join(" + ")).join(", ")}</span>
                  </span>
                  <span className="history-card-value"><strong>{formatCurrency(totals.total)}</strong><small>{order.sharedImported ? "Shared" : "Edit ›"}</small></span>
                </button>
                <button type="button" className="history-card-delete" disabled={shared?.syncBusy || Boolean(deleteTarget)} aria-label={`Delete ${label}, saved ${timeLabel(order.savedAt)}`} onClick={(event) => requestDelete(order, event.currentTarget)}>Delete</button>
              </div>
              {deleteTarget?.id === order.id && <div className="history-delete-confirm">
                <p>{order.shared ? "Delete this order for everyone? It will be removed from the daily total." : order.sharedImported ? "Remove this copy from this device?" : "Delete this order from this device? It will be removed from the daily total."}</p>
                <div>
                  <button ref={cancelDeleteRef} type="button" disabled={deleting} onClick={dismissDelete}>Cancel</button>
                  <button type="button" disabled={deleting} onClick={confirmDelete}>{deleting ? "Deleting…" : order.sharedImported ? "Remove copy" : "Delete order"}</button>
                </div>
              </div>}
            </div>
          );
        })}
        {waiting ? <div className="workspace-message" role="status"><h2>{shared.error ? "History unavailable" : "Loading shared orders…"}</h2></div> : !matches.length && <div className="workspace-message"><h2>No saved orders</h2><p>{query ? "Try another customer name or phone." : "Tap New order after calculating an order to save it here."}</p></div>}
      </div>
    </section>
  );
}
