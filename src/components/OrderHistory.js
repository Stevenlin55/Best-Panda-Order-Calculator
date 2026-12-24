import React, { useEffect, useRef, useState } from "react";
import { calculateTotals, formatCurrency } from "../orderUtils";
import { localDate, summarizeOrders, timestampLabel } from "../orderBook";
import { businessDate, businessTime } from "../sharedOrders";

export default function OrderHistory({ orders, date, onDateChange, notice, onClose, onOpen, shared }) {
  const [search, setSearch] = useState("");
  const closeRef = useRef(null);
  useEffect(() => { closeRef.current?.focus(); }, []);
  const query = search.trim().toLowerCase();
  const sharedView = shared?.access === "allowed" && !shared.deviceHistory;
  const waiting = sharedView && !shared.history;
  const timeLabel = sharedView ? businessTime : timestampLabel;
  const dayOrders = sharedView ? orders : orders.filter((order) => date === "all" || localDate(order.savedAt) === date);
  const summary = summarizeOrders(dayOrders);
  const matches = dayOrders.filter((order) => {
    const customer = `${order.name || ""} ${order.phone || ""} ${order.note || ""}`.toLowerCase();
    return (!query || customer.includes(query) ||
      (query.replace(/\D/g, "").length >= 3 && (order.phone || "").replace(/\D/g, "").includes(query.replace(/\D/g, ""))));
  }).sort((a, b) => b.savedAt - a.savedAt);
  const dates = [...new Set([localDate(), ...orders.map((order) => localDate(order.savedAt))])].sort().reverse();

  return (
    <section className="history-screen" role="dialog" aria-modal="true" aria-labelledby="history-title">
      <header className="history-header">
        <div><h1 id="history-title">Past orders</h1><p>{sharedView ? "Shared with family · Central time" : "Saved on this device"}</p></div>
        <button ref={closeRef} type="button" onClick={onClose}>‹ Menu</button>
      </header>
      <div className="history-filters">
        {shared && <div className="shared-history-controls">
          {shared.access === "allowed" ? (
            <>
              <div className="shared-history-tabs" aria-label="History source">
                <button type="button" aria-pressed={sharedView} onClick={() => shared.setDeviceHistory(false)} disabled={shared.syncBusy}>Shared</button>
                <button type="button" aria-pressed={!sharedView} onClick={() => shared.setDeviceHistory(true)} disabled={shared.syncBusy}>This device</button>
                <button type="button" onClick={() => shared.changeSignIn(true)} disabled={shared.syncBusy}>Sign out</button>
              </div>
              {!sharedView && shared.localCount > 0 && <button type="button" onClick={shared.importDeviceOrders} disabled={shared.syncBusy}>
                {shared.syncBusy ? "Importing…" : `Share ${shared.localCount} device ${shared.localCount === 1 ? "order" : "orders"}`}
              </button>}
              {sharedView && shared.history?.fromCache && <small role="status">Offline copy. Totals may be out of date.</small>}
              {sharedView && shared.error && <small role="alert">{shared.error}</small>}
            </>
          ) : (
            <>
              <small>{shared.access === "checking" ? "Checking shared access…" : shared.access === "denied" ? "This Google account hasn’t been approved for shared orders." : shared.access === "unavailable" ? "Shared access couldn’t be checked." : "Sign in to see shared orders and totals."}</small>
              {shared.access !== "checking" && <button type="button" onClick={() => shared.changeSignIn()}>{shared.access === "denied" ? "Use another Google account" : "Sign in with Google"}</button>}
            </>
          )}
        </div>}
        <div className="history-date-row">
          <label>Order date
            {sharedView ? <input type="date" value={date} max={businessDate()} onChange={(event) => { if (event.target.value) onDateChange(event.target.value); }} /> : <select value={date} onChange={(event) => onDateChange(event.target.value)}>
              {dates.map((day) => <option key={day} value={day}>{day === localDate() ? `Today · ${new Date(`${day}T12:00:00`).toLocaleDateString([], { month: "short", day: "numeric" })}` : new Date(`${day}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</option>)}
              <option value="all">All dates</option>
            </select>}
          </label>
          <strong>{query ? `${matches.length} of ${summary.count}` : summary.count} {summary.count === 1 ? "order" : "orders"}</strong>
        </div>
        {!waiting && <div className="history-summary" aria-label="Saved order totals">
          <div className="history-summary-total"><span>{date === "all" ? "Total saved orders" : "Daily order total"}</span><strong>{formatCurrency(summary.total)}</strong></div>
          <div className="history-summary-breakdown"><span>Before tax {formatCurrency(summary.subtotal)}</span><span>Tax {formatCurrency(summary.tax)}</span></div>
        </div>}
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or phone" aria-label="Search saved orders" />
        {notice && <div className="history-feedback" role="status">{notice}</div>}
      </div>
      <div className="history-list">
        {matches.map((order) => {
          const totals = calculateTotals(order.items, order.taxRate);
          const label = order.name || order.phone || "Walk-in order";
          const count = order.items.reduce((sum, item) => sum + Number(item.quantity), 0);
          return (
            <button type="button" className="history-card" key={order.id} onClick={() => onOpen(order)} disabled={shared?.syncBusy || order.sharedImported} aria-label={`${order.sharedImported ? "Shared copy of" : "Edit"} ${label}, saved ${timeLabel(order.savedAt)}`}>
              <span className="history-card-copy">
                <small>{date === "all" && `${new Date(order.savedAt).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })} · `}{timeLabel(order.savedAt)} · {count} {count === 1 ? "item" : "items"}</small>
                <strong>{label}</strong>
                {order.name && order.phone && <span>{order.phone}</span>}
                <span className="history-items">{order.items.map((item) => `${item.quantity}× ${item.name}`).join(", ")}</span>
              </span>
              <span className="history-card-value"><strong>{formatCurrency(totals.total)}</strong><small>{order.sharedImported ? "Shared" : "Edit ›"}</small></span>
            </button>
          );
        })}
        {waiting ? <div className="workspace-message" role="status"><h2>{shared.error ? "History unavailable" : "Loading shared orders…"}</h2></div> : !matches.length && <div className="workspace-message"><h2>No saved orders</h2><p>{query ? "Try another customer name or phone." : "Tap New order after calculating an order to save it here."}</p></div>}
      </div>
    </section>
  );
}
