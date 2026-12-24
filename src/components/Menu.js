import React, { useEffect, useMemo, useRef, useState } from "react";
import db from "./firebase";
import Header from "./Header";
import CategoryPicker from "./CategoryPicker";
import { CATEGORY_NAMES, matchesMenuSearch, menuNumber } from "../menuConfig";
import {
  calculateTotals,
  formatCurrency,
  parsePrice,
  setOrderItemQuantity,
  TAX_RATE,
} from "../orderUtils";
import "../styles.css";

const STORAGE_KEY = "bestPandaOrderDeskV4";
function loadInitialOrder() {
  try {
    const current = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (current && Array.isArray(current.items)) {
      return current;
    }

    const legacy = JSON.parse(
      sessionStorage.getItem("currentOrder") ||
        sessionStorage.getItem("savedOrder") ||
        "null"
    );
    if (Array.isArray(legacy) && legacy.length) {
      return {
        items: legacy.map((item, index) => ({
          id: `legacy-${item.name}-${index}`,
          name: item.name,
          price: parsePrice(item.price),
          quantity: Number(item.quantity) || 1,
          category: item.name === "Extra" ? "Custom" : "Saved order",
          custom: item.name === "Extra",
        })),
        note: "",
        startedAt: Date.now(),
      };
    }
  } catch (error) {
    // A corrupt saved order should never prevent the calculator from opening.
  }

  return { items: [], note: "", startedAt: Date.now() };
}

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
  const initialOrder = useMemo(loadInitialOrder, []);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  const [orderItems, setOrderItems] = useState(initialOrder.items);
  const [orderNote, setOrderNote] = useState(initialOrder.note || "");
  const [startedAt, setStartedAt] = useState(initialOrder.startedAt || Date.now());
  const [orderOpen, setOrderOpen] = useState(false);
  const [confirmNewOrder, setConfirmNewOrder] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customPrice, setCustomPrice] = useState("");
  const searchRef = useRef(null);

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

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ items: orderItems, note: orderNote, startedAt })
    );
  }, [orderItems, orderNote, startedAt]);

  useEffect(() => {
    if (!orderOpen && !confirmNewOrder) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [orderOpen, confirmNewOrder]);

  useEffect(() => {
    function handleShortcut(event) {
      const isTyping = ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName);
      if (event.key === "/" && !isTyping) {
        event.preventDefault();
        searchRef.current && searchRef.current.focus();
      }
      if (event.key === "Escape") {
        if (confirmNewOrder) setConfirmNewOrder(false);
        else if (orderOpen) setOrderOpen(false);
        else if (search) setSearch("");
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [orderOpen, search, confirmNewOrder]);

  const allItems = useMemo(
    () => categories.flatMap((category) => category.items),
    [categories]
  );
  const quantityById = useMemo(
    () => Object.fromEntries(orderItems.map((item) => [item.id, item.quantity])),
    [orderItems]
  );
  const totals = useMemo(() => calculateTotals(orderItems), [orderItems]);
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
    setOrderItems((items) => setOrderItemQuantity(items, item, quantity));
  }

  function stepQuantity(item, delta) {
    setOrderItems((items) => {
      const quantity = items.find((entry) => entry.id === item.id)?.quantity || 0;
      return setOrderItemQuantity(items, item, Number(quantity) + delta);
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
      name: customName.trim() || "Extra charge",
      category: "Custom",
      price,
      custom: true,
    };
    setOrderItems((items) => setOrderItemQuantity(items, item, 1));
    setCustomName("");
    setCustomPrice("");
  }

  function startNewOrder() {
    if (orderItems.length || orderNote) setConfirmNewOrder(true);
    else clearOrder();
  }

  function clearOrder() {
    setOrderItems([]);
    setOrderNote("");
    setStartedAt(Date.now());
    setActiveCategory("All");
    setSearch("");
    setCustomName("");
    setCustomPrice("");
    setConfirmNewOrder(false);
    setOrderOpen(false);
    sessionStorage.removeItem("currentOrder");
    sessionStorage.removeItem("savedOrder");
    window.scrollTo(0, 0);
    if (window.matchMedia("(min-width: 881px)").matches) {
      searchRef.current && searchRef.current.focus();
    }
  }

  const startedLabel = new Date(startedAt).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <div className="order-desk-app">
      <Header
        itemCount={itemCount}
        total={formatCurrency(totals.total)}
        onOpenOrder={() => setOrderOpen(true)}
        onNewOrder={startNewOrder}
      />

      <main className="workspace-shell">
        <section className="menu-workspace">
          <div className="workspace-heading">
            <div>
              <p className="staff-kicker">Staff tool</p>
              <h1>Build an order</h1>
              <p>Search a dish or choose a category, then tap to add it.</p>
            </div>
            <span className="shortcut-hint"><kbd>/</kbd> Search</span>
          </div>

          <div className="menu-controls">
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
                        <span className="dish-price">{formatCurrency(item.price)}</span>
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
              <p>Current order</p>
              <h2>{itemCount ? `${itemCount} ${itemCount === 1 ? "item" : "items"}` : "No items yet"}</h2>
              <span>Started {startedLabel}</span>
            </div>
            <button type="button" className="close-order" onClick={() => setOrderOpen(false)} aria-label="Back to menu">
              ‹ Menu
            </button>
          </div>

          <div className="order-scrollable">
            <div className="order-lines">
              {orderItems.length ? (
                orderItems.map((item) => (
                  <article className="order-line" key={item.id}>
                    <div className="order-line-top">
                      <div>
                        <small>{menuNumber(item) && `${menuNumber(item)} · `}{item.category} · {formatCurrency(item.price)} each</small>
                        <strong>{item.name}</strong>
                      </div>
                      <b>{formatCurrency(item.price * item.quantity)}</b>
                    </div>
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

            <label className="order-note">
              <span>Customer / order note (optional)</span>
              <input
                value={orderNote}
                onChange={(event) => setOrderNote(event.target.value)}
                placeholder="Name, phone, or special note"
              />
            </label>

            <form className="custom-charge" onSubmit={addCustomItem}>
              <p>Add a custom charge</p>
              <div>
                <label>
                  <span className="sr-only">Charge name</span>
                  <input
                    value={customName}
                    onChange={(event) => setCustomName(event.target.value)}
                    placeholder="Label (optional)"
                  />
                </label>
                <label className="money-input">
                  <span aria-hidden="true">$</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={customPrice}
                    onChange={(event) => setCustomPrice(event.target.value)}
                    placeholder="0.00"
                    aria-label="Custom charge amount"
                  />
                </label>
                <button type="submit" disabled={Number(customPrice) <= 0 || !Number.isFinite(Number(customPrice))}>Add</button>
              </div>
            </form>
            <button type="button" className="mobile-print" onClick={() => window.print()} disabled={!orderItems.length}>Print receipt</button>
          </div>

          <div className="totals-card">
            <div><span>Subtotal</span><strong>{formatCurrency(totals.subtotal)}</strong></div>
            <div><span>Tax ({Number((TAX_RATE * 100).toFixed(2))}%)</span><strong>{formatCurrency(totals.tax)}</strong></div>
            <div className="grand-total"><span>Total</span><strong>{formatCurrency(totals.total)}</strong></div>
          </div>

          <div className="order-actions">
            <button type="button" className="print-order" onClick={() => window.print()} disabled={!orderItems.length}>
              Print receipt
            </button>
            <button type="button" className="add-more-dishes" onClick={() => setOrderOpen(false)}>Add dishes</button>
            <button type="button" className="new-order" onClick={startNewOrder}>
              New order
            </button>
          </div>
        </aside>
      </main>

      <button type="button" className="mobile-order-bar" onClick={() => setOrderOpen(true)}>
        <span><b>{itemCount}</b> {itemCount === 1 ? "item" : "items"}</span>
        <strong>{formatCurrency(totals.total)}</strong>
        <em>Review order →</em>
      </button>
      {confirmNewOrder && (
        <div className="new-order-overlay">
          <div className="new-order-dialog" role="dialog" aria-modal="true" aria-labelledby="new-order-title">
            <h2 id="new-order-title">Start a new order?</h2>
            <p>This will clear the current {itemCount}-item order ({formatCurrency(totals.total)}).</p>
            <button type="button" className="keep-order" onClick={() => setConfirmNewOrder(false)}>Keep current order</button>
            <button type="button" className="new-order" onClick={clearOrder}>Clear &amp; start new order</button>
          </div>
        </div>
      )}
    </div>
  );
}
