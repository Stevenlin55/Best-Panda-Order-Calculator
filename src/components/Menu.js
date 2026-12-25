import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import db from "./firebase";
import Header from "./Header";
import CategoryPicker from "./CategoryPicker";
import OrderHistory from "./OrderHistory";
import ScanOrder from "./ScanOrder";
import RiceSide from "./RiceSide";
import useSharedOrders from "../useSharedOrders";
import { businessDate, businessTime, deleteSharedOrder, getTeamLink, loadDefaultDesk, newSharedOrderId, writeSharedOrder } from "../sharedOrders";
import { emptyDraft, loadOrderBook, localDate, ORDER_BOOK_KEY, timestampLabel } from "../orderBook";
import { CATEGORY_NAMES, matchesMenuSearch, menuNumber } from "../menuConfig";
import {
  calculateTotals,
  canAddRice,
  unitPrice,
  formatCurrency,
  parsePrice,
  setOrderItemQuantity,
} from "../orderUtils";
import "../styles.css";

function QuantityControl({ item, quantity, onChange, onStep, compact = false }) {
  const [draft, setDraft] = useState(null);

  function commitDraft() {
    if (draft !== null && /^\d+$/.test(draft)) onChange(item, draft);
    setDraft(null);
  }

  return (
    <div className={`quantity-control ${compact ? "compact" : ""}`}>
      <button
        type="button"
        onClick={() => onStep(item, -1)}
        aria-label={`Remove one ${item.name}`}
      >
        −
      </button>
      <input
        type="number"
        min="0"
        inputMode="numeric"
        value={draft === null ? quantity : draft}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commitDraft}
        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
        aria-label={`${item.name} quantity`}
      />
      <button
        type="button"
        onClick={() => onStep(item, 1)}
        aria-label={`Add one ${item.name}`}
      >
        +
      </button>
    </div>
  );
}

export default function Menu() {
  const [teamLink, setTeamLink] = useState(() => getTeamLink(window.location.hash));
  const [defaultDesk, setDefaultDesk] = useState(null);
  const [deskError, setDeskError] = useState(false);
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const deskId = teamLink.deskId || (!teamLink.invalid && defaultDesk);
  const [initial] = useState(() => {
    try { return { book: loadOrderBook(), stored: localStorage.getItem(ORDER_BOOK_KEY), error: "" }; }
    catch (error) {
      return { book: { draft: emptyDraft(), orders: [], editing: null }, error: "Order history could not be opened. Your browser storage is unavailable or damaged." };
    }
  });
  const [book, setBook] = useState(initial.book);
  const bookRef = useRef(initial.book);
  const persistedBookRef = useRef(initial.stored || null);
  const [storageError, setStorageError] = useState(initial.error);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyDate, setHistoryDate] = useState(() => localDate(initial.book.editing?.savedAt || Date.now()));
  const [sharedDay, setSharedDay] = useState(businessDate);
  const [deviceHistory, setDeviceHistory] = useState(false);
  const shared = useSharedOrders(deskId, sharedDay, historyOpen && !deviceHistory);
  const sharedView = !deviceHistory;
  const [syncMessage, setSyncMessage] = useState("");
  const [syncBusy, setSyncBusy] = useState(false);
  const syncLock = useRef(false);
  const [notice, setNotice] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  const activeOrder = book.editing || book.draft;
  const { items: orderItems, startedAt } = activeOrder;
  const [orderOpen, setOrderOpen] = useState(Boolean(initial.book.editing));
  const [scanFile, setScanFile] = useState(null);
  const scanInput = useRef(null);
  const scanTarget = useRef(null);
  const [customPrice, setCustomPrice] = useState("");
  const [customChargeOpen, setCustomChargeOpen] = useState(false);
  const searchRef = useRef(null);
  const localOrders = book.orders.filter((order) => !order.sharedImported && order.items.length);
  const importAttempt = useRef(null);

  useEffect(() => {
    const refreshLink = () => setTeamLink(getTeamLink(window.location.hash));
    window.addEventListener("hashchange", refreshLink);
    return () => window.removeEventListener("hashchange", refreshLink);
  }, []);

  useEffect(() => {
    if (teamLink.deskId || teamLink.invalid || defaultDesk) return;
    let active = true;
    setDeskError(false);
    loadDefaultDesk().then((id) => {
      if (active) setDefaultDesk(id);
    }).catch(() => {
      if (active) setDeskError(true);
    });
    return () => { active = false; };
  }, [teamLink, defaultDesk, connectionAttempt]);

  useEffect(() => {
    const reconnect = () => {
      if (deskError) setConnectionAttempt((count) => count + 1);
    };
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [deskError]);

  useEffect(() => {
    let mounted = true;

    async function fetchMenu() {
      try {
        const loadedCategories = await Promise.all(
          CATEGORY_NAMES.map(async (name) => {
            const snapshot = await db.collection(name).orderBy("number").get();
            return {
              name,
              items: snapshot.docs.map((doc) => {
                const data = doc.data();
                return {
                  id: `${name}::${doc.id}`,
                  name: doc.id,
                  category: name,
                  price: parsePrice(data.price),
                  description: data.description || "",
                  number: data.number,
                };
              }).sort((a, b) => Number(a.number) - Number(b.number)),
            };
          })
        );
        if (mounted) {
          setCategories(loadedCategories);
          setLoading(false);
        }
      } catch (fetchError) {
        if (mounted) {
          setError("The menu could not be loaded. Check the connection and try again.");
          setLoading(false);
        }
      }
    }

    fetchMenu();
    return () => { mounted = false; };
  }, []);

  const persistBook = useCallback((update, requireStorage = false) => {
    const next = update(bookRef.current);
    try {
      if (initial.error) throw new Error(initial.error);
      const stored = localStorage.getItem(ORDER_BOOK_KEY);
      if (stored && stored !== persistedBookRef.current) {
        const latest = loadOrderBook();
        if (bookRef.current.editing?.shared) latest.editing = bookRef.current.editing;
        bookRef.current = latest;
        persistedBookRef.current = stored;
        setBook(latest);
        setNotice({ message: "Orders updated in another tab. Please try again." });
        return false;
      }
      const serialized = JSON.stringify(next.editing?.shared ? { ...next, editing: null } : next);
      localStorage.setItem(ORDER_BOOK_KEY, serialized);
      persistedBookRef.current = serialized;
      setStorageError("");
    } catch (error) {
      setStorageError("Unable to save on this device. Free browser storage or check its settings and try again.");
      if (requireStorage) return false;
    }
    bookRef.current = next;
    setBook(next);
    return true;
  }, [initial.error]);

  function updateActive(update) {
    if (syncLock.current) return;
    setNotice(null);
    persistBook((current) => {
      const key = current.editing ? "editing" : "draft";
      return { ...current, [key]: update(current[key]) };
    });
  }

  function updateField(field, value) {
    updateActive((order) => ({ ...order, [field]: value }));
  }

  useEffect(() => {
    function syncStorage(event) {
      if (event.key !== ORDER_BOOK_KEY || !event.newValue) return;
      try {
        const next = JSON.parse(event.newValue);
        if (!Array.isArray(next.orders) || !Array.isArray(next.draft?.items)) return;
        if (bookRef.current.editing?.shared) next.editing = bookRef.current.editing;
        bookRef.current = next;
        persistedBookRef.current = event.newValue;
        setBook(next);
        setNotice(null);
      } catch (error) { /* Preserve the last readable state. */ }
    }
    window.addEventListener("storage", syncStorage);
    return () => window.removeEventListener("storage", syncStorage);
  }, []);

  useEffect(() => {
    const editing = bookRef.current.editing;
    if (!editing?.shared || editing.sharedDeskId === deskId) return;
    const next = { ...bookRef.current, editing: null };
    bookRef.current = next;
    setBook(next);
    setOrderOpen(false);
  }, [deskId]);

  useEffect(() => {
    if (!orderOpen && !historyOpen && !scanFile) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [orderOpen, historyOpen, scanFile]);

  useEffect(() => {
    function handleShortcut(event) {
      if (scanFile) return;
      const isTyping = ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName);
      if (event.key === "/" && !isTyping) {
        event.preventDefault();
        searchRef.current && searchRef.current.focus();
      }
      if (event.key === "Escape" && !event.defaultPrevented) {
        if (historyOpen) setHistoryOpen(false);
        else if (orderOpen) setOrderOpen(false);
        else if (search) setSearch("");
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [orderOpen, search, historyOpen, scanFile]);

  const allItems = useMemo(
    () => categories.flatMap((category) => category.items),
    [categories]
  );
  const quantityById = useMemo(
    () => Object.fromEntries(orderItems.map((item) => [item.id, item.quantity])),
    [orderItems]
  );
  const totals = useMemo(() => calculateTotals(orderItems, activeOrder.taxRate), [orderItems, activeOrder.taxRate]);
  const itemCount = orderItems.reduce(
    (sum, item) => sum + Number(item.quantity || 0),
    0
  );

  const filteredItems = useMemo(() => {
    return allItems.filter((item) => {
      const matchesCategory =
        activeCategory === "All" ||
        (activeCategory === "In order" && Boolean(quantityById[item.id])) ||
        item.category === activeCategory;
      return matchesCategory && matchesMenuSearch(item, search);
    });
  }, [activeCategory, allItems, quantityById, search]);

  function updateQuantity(item, quantity) {
    updateActive((order) => ({ ...order, items: setOrderItemQuantity(order.items, item, quantity) }));
  }

  function stepQuantity(item, delta) {
    updateActive((order) => {
      const quantity = order.items.find((entry) => entry.id === item.id)?.quantity || 0;
      return { ...order, items: setOrderItemQuantity(order.items, item, Number(quantity) + delta) };
    });
  }

  function changeCategory(category) {
    setActiveCategory(category);
    setSearch("");
    window.scrollTo(0, 0);
  }

  function addCustomItem(event) {
    event.preventDefault();
    const price = Number(customPrice);
    if (!Number.isFinite(price) || price <= 0) return;
    const item = {
      id: `custom-${Date.now()}`,
      name: "Extra charge",
      category: "Custom",
      price,
      custom: true,
    };
    updateQuantity(item, 1);
    setCustomPrice("");
    setCustomChargeOpen(false);
  }

  async function saveScan(order) {
    if (!deskId || syncLock.current) throw new Error("Check your connection and try again.");
    if (scanTarget.current.deskId !== deskId) throw new Error("Reopen the original team link to save this order.");
    syncLock.current = true;
    setSyncBusy(true);
    try {
      const { id } = scanTarget.current;
      await writeSharedOrder(deskId, order, id);
      setScanFile(null);
      openHistory();
      setNotice({ message: `Order saved · ${formatCurrency(calculateTotals(order.items, order.taxRate).total)}`, savedId: id });
    } catch (error) {
      if (error.code === "order-conflict") throw error;
      if (error.code === "permission-denied") {
        throw new Error("Firestore denied the save. Check the team link and try again.");
      }
      throw new Error("Couldn’t confirm the save. Check your connection and tap Retry save.");
    } finally {
      syncLock.current = false;
      setSyncBusy(false);
    }
  }

  async function startNewOrder() {
    if (syncLock.current) return;
    const current = bookRef.current;
    const edited = Boolean(current.editing);
    const active = current.editing || current.draft;
    const hasItems = active.items.length > 0;
    if (!hasItems && !edited) {
      if (persistBook((previous) => ({ ...previous, draft: emptyDraft() }), true)) resetView();
      return;
    }
    if (!deskId) {
      setSyncMessage(teamLink.invalid ? "Open the full team link to save." : "Connecting to shared orders. Your order is still open. Try again shortly.");
      if (deskError) setConnectionAttempt((count) => count + 1);
      return;
    }
    if ((active.sharedDeskId || active.pendingSharedDeskId) && (active.sharedDeskId || active.pendingSharedDeskId) !== deskId) {
      setSyncMessage("Open the team link you started with to save this order.");
      return;
    }
    const localEdit = edited && !active.shared;
    if (localEdit && !hasItems) {
      setSyncMessage("Add a dish or delete this order from History.");
      return;
    }
    const id = localEdit ? `local-${active.id}` : active.id || active.pendingSharedId || newSharedOrderId(deskId);
    if (!edited && !active.pendingSharedId && !persistBook((previous) => ({
      ...previous,
      draft: { ...previous.draft, pendingSharedId: id, pendingSharedDeskId: deskId },
    }), true)) return;
    const savingBook = bookRef.current;
    syncLock.current = true;
    setSyncBusy(true);
    setSyncMessage("");
    try {
      await writeSharedOrder(deskId, active, id, localEdit, localEdit);
      if (bookRef.current !== savingBook) {
        setSyncMessage("The order reached shared history. The current draft was left open because it changed in another tab.");
        return;
      }
      const reset = persistBook((previous) => edited
        ? { ...previous, editing: null, orders: localEdit ? previous.orders.filter((order) => order.id !== active.id) : previous.orders }
        : { ...previous, draft: emptyDraft() });
      if (!reset) {
        setSyncMessage("Order saved to shared history. The calculator changed in another tab.");
        return;
      }
      resetView();
      setNotice({ message: edited ? "Shared order updated" : "Order saved to shared history" });
      if (edited) {
        setDeviceHistory(false);
        setSharedDay(businessDate(active.savedAt));
        setHistoryOpen(true);
      }
    } catch (error) {
      setSyncMessage(error.code === "order-conflict" ? error.message : error.code === "permission-denied"
        ? "This team link is no longer active. The order is still open."
        : "Shared save failed. The order is still open. Check your connection and try again.");
    } finally {
      syncLock.current = false;
      setSyncBusy(false);
    }
  }

  function clearDraft() {
    if (syncLock.current) return;
    const previous = bookRef.current.draft;
    if (!persistBook((current) => ({ ...current, draft: emptyDraft() }), true)) return;
    resetView();
    setNotice({ message: "Order cleared", cleared: previous });
  }

  function undoClear() {
    const cleared = notice?.cleared;
    if (!cleared) return;
    const draft = bookRef.current.draft;
    if (draft.items.length || draft.name || draft.phone || draft.note || draft.requestedTime) {
      setNotice({ message: "Current order already has changes" });
      return;
    }
    if (persistBook((current) => ({ ...current, draft: cleared }), true)) setNotice(null);
  }

  function editSavedOrder(order) {
    if (syncLock.current) return;
    if (!persistBook((current) => ({
      ...current,
      editing: { ...order, ...(order.shared ? { sharedDeskId: deskId } : {}), items: order.items.map((item) => ({ ...item })) },
    }), true)) return;
    resetView();
    setHistoryOpen(false);
    setOrderOpen(true);
    setNotice(null);
  }

  async function removeSavedOrder(order) {
    if (syncLock.current) return false;
    setSyncMessage("");
    setNotice(null);
    if (!order.shared) {
      if (!persistBook((current) => ({
        ...current,
        orders: current.orders.filter((entry) => entry.id !== order.id),
        editing: current.editing?.id === order.id ? null : current.editing,
      }), true)) return false;
      setNotice({ message: order.sharedImported ? "Device copy removed" : "Order deleted" });
      return true;
    }

    if (!deskId) return false;
    syncLock.current = true;
    setSyncBusy(true);
    try {
      await deleteSharedOrder(deskId, order);
      setNotice({ message: "Order deleted for everyone" });
      return true;
    } catch (error) {
      setSyncMessage(error.code === "order-conflict" ? error.message : "Couldn't delete the order. Check your connection and try again.");
      return false;
    } finally {
      syncLock.current = false;
      setSyncBusy(false);
    }
  }

  function cancelEdit() {
    if (syncLock.current) return;
    if (!persistBook((current) => ({ ...current, editing: null }), true)) return;
    resetView();
    setHistoryOpen(true);
  }

  function resetView() {
    setActiveCategory("All");
    setSearch("");
    setCustomPrice("");
    setCustomChargeOpen(false);
    setOrderOpen(false);
    setSyncMessage("");
    window.scrollTo(0, 0);
    if (window.matchMedia("(min-width: 881px)").matches) {
      searchRef.current && searchRef.current.focus();
    }
  }

  function openHistory() {
    setHistoryDate(localDate());
    setSharedDay(businessDate());
    setDeviceHistory(false);
    setHistoryOpen(true);
    setNotice(null);
    setSyncMessage("");
  }

  const importDeviceOrders = useCallback(async () => {
    if (syncLock.current || !deskId || bookRef.current.editing) return;
    const pending = bookRef.current.orders.filter((order) => !order.sharedImported && order.items.length);
    syncLock.current = true;
    setSyncBusy(true);
    setSyncMessage("");
    try {
      for (const order of pending) {
        await writeSharedOrder(deskId, order, `local-${order.id}`, true);
        if (!persistBook((previous) => ({ ...previous, orders: previous.orders.map((entry) => entry.id === order.id && entry.updatedAt === order.updatedAt ? { ...entry, sharedImported: true } : entry) }), true)) {
          setSyncMessage("Orders already uploaded won't be duplicated. Try again after fixing browser storage.");
          return;
        }
      }
      setDeviceHistory(false);
      setNotice({ message: "Device orders synced to shared history" });
    } catch {
      setSyncMessage("Some orders are still on this phone. Open History and tap Sync pending orders.");
    } finally {
      syncLock.current = false;
      setSyncBusy(false);
    }
  }, [deskId, persistBook]);

  useEffect(() => {
    if (!deskId || !localOrders.length || book.editing || syncBusy || importAttempt.current === deskId) return;
    importAttempt.current = deskId;
    importDeviceOrders();
  }, [deskId, localOrders.length, book.editing, syncBusy, importDeviceOrders]);

  const startedLabel = new Date(startedAt).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <div className="order-desk-app">
      <Header
        onHistory={openHistory}
        onNewOrder={startNewOrder}
        editing={Boolean(book.editing)}
        teamHash={deskId ? `#team=${deskId}` : ""}
      />

      <main className="workspace-shell">
        <section className="menu-workspace">
          <div className="workspace-heading">
            <div>
              <p className="staff-kicker">Shared order desk</p>
              <h1>Build an order</h1>
              <p>Search a dish or choose a category, then tap to add it.</p>
            </div>
            <span className="shortcut-hint"><kbd>/</kbd> Search</span>
          </div>

          <div className="menu-controls">
            {book.editing && <div className="editing-banner">Editing saved order <button type="button" onClick={cancelEdit}>Cancel edit</button></div>}
            <label className="order-search">
              <span className="search-icon" aria-hidden="true">⌕</span>
              <span className="sr-only">Search menu</span>
              <input
                ref={searchRef}
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setActiveCategory("All");
                  window.scrollTo(0, 0);
                }}
                placeholder="Dish name or menu #"
                autoComplete="off"
              />
              {search && (
                <button type="button" onClick={() => setSearch("")} aria-label="Clear search">
                  ×
                </button>
              )}
            </label>

            <CategoryPicker value={activeCategory} onChange={changeCategory} orderCount={itemCount} />
            <div className="menu-order-tools">
              <span role="status">{notice?.message || (book.editing ? "Changes update the saved order" : itemCount ? `${itemCount} in current order` : "Ready for a new order")}</span>
              {!book.editing && <>
                <input ref={scanInput} type="file" accept="image/*" capture="environment" hidden
                  onChange={event => {
                    const file = event.target.files[0];
                    event.target.value = "";
                    if (!file || !deskId) return;
                    scanTarget.current = { deskId, id: newSharedOrderId(deskId) };
                    setScanFile(file);
                  }} />
                <button type="button" className="scan-button" disabled={!deskId || loading || Boolean(error) || syncBusy}
                  onClick={() => scanInput.current.click()}>Scan order</button>
              </>}
              {book.editing ? (
                <button type="button" onClick={startNewOrder}>Save changes</button>
              ) : notice?.cleared ? (
                <button type="button" onClick={undoClear}>Undo</button>
              ) : (
                <button type="button" className="clear-draft" onClick={clearDraft} disabled={!itemCount && !activeOrder.name && !activeOrder.phone && !activeOrder.note && !activeOrder.requestedTime}>Clear</button>
              )}
            </div>
            {storageError && <div className="storage-error" role="alert">{storageError}</div>}
            {teamLink.invalid && <div className="storage-error" role="alert">This team link is incomplete. Open the full link to share orders.</div>}
            {deskError && !deskId && <div className="storage-error" role="alert">Can't connect to shared orders. Check your connection and tap History to retry.</div>}
            {syncMessage && !orderOpen && !historyOpen && <div className="storage-error" role="alert">{syncMessage}</div>}
          </div>

          {loading && (
            <div className="workspace-message" role="status">
              <span className="loading-spinner" />
              <h2>Loading the current menu…</h2>
            </div>
          )}

          {error && (
            <div className="workspace-message error-message" role="alert">
              <h2>Menu unavailable</h2>
              <p>{error}</p>
              <button type="button" onClick={() => window.location.reload()}>Try again</button>
            </div>
          )}

          {!loading && !error && (
            <>
              <div className="result-count">
                <strong>{filteredItems.length}</strong> menu items
                {activeCategory === "In order"
                  ? " currently in the order"
                  : activeCategory !== "All" && <> in {activeCategory}</>}
              </div>
              <div className="dish-grid">
                {filteredItems.map((item) => {
                  const quantity = quantityById[item.id] || 0;
                  return (
                    <article className={`dish-card ${quantity ? "in-order" : ""}`} key={item.id}>
                      <button
                        type="button"
                        className="dish-main-action"
                        onClick={() => stepQuantity(item, 1)}
                        aria-label={`Add ${item.name}`}
                      >
                        <span className="dish-copy">
                          <small>{menuNumber(item) && `${menuNumber(item)} · `}{item.category}</small>
                          <strong>{item.name}</strong>
                          {item.description && <em>{item.description}</em>}
                        </span>
                        <span className="dish-price">{formatCurrency(orderItems.find((entry) => entry.id === item.id)?.price ?? item.price)}</span>
                      </button>
                      {quantity > 0 ? (
                        <QuantityControl item={item} quantity={quantity} onChange={updateQuantity} onStep={stepQuantity} />
                      ) : (
                        <button
                          type="button"
                          className="quick-add"
                          aria-label={`Add one ${item.name}`}
                          onClick={() => stepQuantity(item, 1)}
                        >
                          Add <span aria-hidden="true">+</span>
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
              {!filteredItems.length && (
                <div className="workspace-message">
                  <h2>No matching dishes</h2>
                  <p>Try another spelling or select “All dishes.”</p>
                </div>
              )}
            </>
          )}
        </section>

        <div
          className={`order-backdrop ${orderOpen ? "visible" : ""}`}
          onClick={() => setOrderOpen(false)}
          aria-hidden="true"
        />
        <aside className={`order-panel ${orderOpen ? "mobile-open" : ""}`} aria-label="Current order">
          <div className="order-panel-header">
            <div>
              <p>{book.editing ? "Editing saved order" : "Current order"}</p>
              <h2>{itemCount ? `${itemCount} ${itemCount === 1 ? "item" : "items"}` : "No items yet"}</h2>
              <span>{book.editing ? (activeOrder.shared ? `Saved ${businessDate(activeOrder.savedAt)} · ${businessTime(activeOrder.savedAt)}` : `Saved ${new Date(activeOrder.savedAt).toLocaleDateString()} · ${timestampLabel(activeOrder.savedAt)}`) : `Started ${startedLabel}`}</span>
            </div>
            <button type="button" className="close-order" onClick={() => setOrderOpen(false)} aria-label="Back to menu">
              ‹ Menu
            </button>
          </div>

          <div className="order-scrollable">
            <div className="customer-fields">
              <label><span>Customer name</span><input maxLength={120} value={activeOrder.name || ""} placeholder="Name (optional)" autoComplete="off" onChange={(event) => updateField("name", event.target.value)} /></label>
              <label><span>Phone number</span><input type="tel" maxLength={40} value={activeOrder.phone || ""} placeholder="Phone (optional)" autoComplete="off" onChange={(event) => updateField("phone", event.target.value)} /></label>
            </div>
            <div className="order-lines">
              {orderItems.length ? (
                orderItems.map((item) => (
                  <article className="order-line" key={item.id}>
                    <div className="order-line-top">
                      <div>
                        <small>{menuNumber(item) && `${menuNumber(item)} · `}{item.category} · {formatCurrency(item.price)} each</small>
                        <strong>{item.name}</strong>
                        {item.note && <small>{item.note}</small>}
                      </div>
                      <b>{formatCurrency(unitPrice(item) * item.quantity)}</b>
                    </div>
                    {canAddRice(item) && <RiceSide label={item.name} value={item.riceSide} onChange={riceSide =>
                      updateActive(order => ({ ...order, items: order.items.map(line =>
                        line.id === item.id ? { ...line, riceSide } : line) }))} />}
                    <div className="order-line-controls">
                      <QuantityControl
                        item={item}
                        quantity={item.quantity}
                        onChange={updateQuantity}
                        onStep={stepQuantity}
                        compact
                      />
                      <button type="button" onClick={() => updateQuantity(item, 0)} aria-label={`Remove ${item.name} from order`}>Remove</button>
                    </div>
                  </article>
                ))
              ) : (
                <div className="empty-order">
                  <span aria-hidden="true">＋</span>
                  <strong>Your order is empty</strong>
                  <p>Tap any menu item to add it here.</p>
                </div>
              )}
            </div>

            {activeOrder.note && <p className="legacy-order-note">{activeOrder.note}</p>}
            <div className="custom-charge">
              <button type="button" className="custom-charge-toggle" aria-expanded={customChargeOpen} onClick={() => setCustomChargeOpen((open) => !open)}>
                {customChargeOpen ? "Cancel extra charge" : "+ Add extra charge"}
              </button>
              {customChargeOpen && <form className="custom-charge-form" onSubmit={addCustomItem}>
                <label className="money-input">
                  <span aria-hidden="true">$</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    required
                    value={customPrice}
                    onChange={(event) => setCustomPrice(event.target.value)}
                    placeholder="0.00"
                    aria-label="Custom charge amount"
                  />
                </label>
                <button type="submit" disabled={Number(customPrice) <= 0 || !Number.isFinite(Number(customPrice))}>Add</button>
              </form>}
            </div>
          </div>

          <div className="totals-card">
            <div><span>Subtotal</span><strong>{formatCurrency(totals.subtotal)}</strong></div>
            <div><span>Tax ({Number((activeOrder.taxRate * 100).toFixed(2))}%)</span><strong>{formatCurrency(totals.tax)}</strong></div>
            <div className="grand-total"><span>Total</span><strong>{formatCurrency(totals.total)}</strong></div>
          </div>

          <div className="order-actions">
            <button type="button" className="add-more-dishes" onClick={() => setOrderOpen(false)}>Add dishes</button>
            <button type="button" className="new-order" onClick={startNewOrder} disabled={syncBusy}>
              {syncBusy ? "Saving…" : book.editing ? "Save changes" : "New order"}
              {!syncBusy && !book.editing && itemCount > 0 && <small>Save to shared history</small>}
            </button>
          </div>
          {storageError && <div className="storage-error" role="alert">{storageError}</div>}
          {syncMessage && <div className="storage-error" role="alert">{syncMessage}</div>}
          {book.editing && <button className="cancel-edit" type="button" onClick={cancelEdit}>Cancel edit</button>}
        </aside>
      </main>

      <button type="button" className="mobile-order-bar" onClick={() => setOrderOpen(true)}>
        <span><b>{itemCount}</b> {itemCount === 1 ? "item" : "items"}</span>
        <strong>{formatCurrency(totals.total)}</strong>
        <em>Review order →</em>
      </button>
      {scanFile && <ScanOrder file={scanFile} items={allItems} onSave={saveScan} onClose={() => setScanFile(null)} />}
      {historyOpen && <OrderHistory
        orders={sharedView ? shared.history?.orders || [] : book.orders}
        date={sharedView ? sharedDay : historyDate}
        onDateChange={sharedView ? setSharedDay : setHistoryDate}
        notice={notice?.savedId ? notice.message : storageError || syncMessage || notice?.message}
        savedId={notice?.savedId}
        onClose={() => { setHistoryOpen(false); setNotice(null); setSyncMessage(""); }}
        onOpen={editSavedOrder}
        onDelete={removeSavedOrder}
        shared={{
          ...shared,
          error: teamLink.invalid ? "Open the full team link." : !deskId && deskError ? "Can't connect to shared orders. Tap Refresh to retry." : shared.error,
          refresh: deskId ? shared.refresh : () => setConnectionAttempt((count) => count + 1),
          deviceHistory, setDeviceHistory, syncBusy, hasLocalOrders: book.orders.length > 0,
          localCount: localOrders.length, importDeviceOrders,
        }}
      />}
    </div>
  );
}
