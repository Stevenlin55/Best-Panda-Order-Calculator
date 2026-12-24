import React, { useEffect, useMemo, useRef, useState } from "react";
import db from "./firebase";
import logo from "./panda.png";
import CategoryPicker from "./CategoryPicker";
import { CATEGORY_NAMES, matchesMenuSearch, menuNumber } from "../menuConfig";
import { formatCurrency, parsePrice } from "../orderUtils";
import { getTeamLink } from "../sharedOrders";
import "../admin.css";

function firestorePrice(value) {
  return `$${Number(value).toFixed(2)}`;
}

export default function MenuAdmin() {
  const { deskId } = getTeamLink(window.location.hash);
  const orderDeskUrl = deskId ? `/#team=${deskId}` : "/";
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  const [editingItem, setEditingItem] = useState(null);
  const [draftPrice, setDraftPrice] = useState("");
  const [confirmingPrice, setConfirmingPrice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [lastChange, setLastChange] = useState(null);
  const [undoing, setUndoing] = useState(false);
  const priceInputRef = useRef(null);

  useEffect(() => {
    let mounted = true;

    async function fetchMenu() {
      try {
        const loaded = await Promise.all(
          CATEGORY_NAMES.map(async (category) => {
            const snapshot = await db.collection(category).orderBy("number").get();
            return snapshot.docs.map((document) => {
              const data = document.data();
              return {
                id: `${category}::${document.id}`,
                documentId: document.id,
                name: document.id,
                category,
                number: data.number,
                description: data.description || "",
                price: parsePrice(data.price),
              };
            }).sort((a, b) => Number(a.number) - Number(b.number));
          })
        );

        if (mounted) {
          setItems(loaded.flat());
          setLoading(false);
        }
      } catch (error) {
        if (mounted) {
          setLoadError("The menu could not be loaded. Check the connection and try again.");
          setLoading(false);
        }
      }
    }

    fetchMenu();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!editingItem || !priceInputRef.current) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [editingItem]);

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      const matchesCategory =
        activeCategory === "All" || item.category === activeCategory;
      return matchesCategory && matchesMenuSearch(item, search);
    });
  }, [activeCategory, items, search]);

  function openEditor(item) {
    if (undoing) return;
    setEditingItem(item);
    setDraftPrice(item.price.toFixed(2));
    setConfirmingPrice(null);
    setSaveError("");
  }

  function closeEditor() {
    if (saving) return;
    setEditingItem(null);
    setDraftPrice("");
    setConfirmingPrice(null);
    setSaveError("");
  }

  async function savePrice(event) {
    event.preventDefault();
    if (!editingItem || saving) return;

    const nextPrice = Number(draftPrice);
    if (!/^\d{1,3}(?:\.\d{0,2})?$/.test(draftPrice.trim()) || nextPrice <= 0 || nextPrice > 999.99) {
      setSaveError("Enter a price between $0.01 and $999.99.");
      return;
    }

    if (nextPrice === editingItem.price) {
      closeEditor();
      return;
    }

    if (confirmingPrice !== nextPrice) {
      priceInputRef.current?.blur();
      setConfirmingPrice(nextPrice);
      setSaveError("");
      return;
    }

    setSaving(true);
    setSaveError("");
    try {
      const reference = db.collection(editingItem.category).doc(editingItem.documentId);
      await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(reference);
        if (!snapshot.exists || parsePrice(snapshot.data().price) !== editingItem.price) {
          throw new Error("price-changed");
        }
        transaction.update(reference, { price: firestorePrice(nextPrice) });
      });

      const change = {
        item: editingItem,
        before: editingItem.price,
        after: nextPrice,
      };
      setItems((current) =>
        current.map((item) =>
          item.id === editingItem.id ? { ...item, price: nextPrice } : item
        )
      );
      setLastChange(change);
      setEditingItem(null);
      setDraftPrice("");
      setConfirmingPrice(null);
    } catch (error) {
      setSaveError(error.message === "price-changed"
        ? "The price changed elsewhere. Close this editor and refresh before trying again."
        : "That price did not save. Check the connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  async function undoLastChange() {
    if (!lastChange || undoing) return;
    setUndoing(true);
    setSaveError("");
    try {
      const reference = db.collection(lastChange.item.category).doc(lastChange.item.documentId);
      await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(reference);
        if (!snapshot.exists || parsePrice(snapshot.data().price) !== lastChange.after) {
          throw new Error("price-changed");
        }
        transaction.update(reference, { price: firestorePrice(lastChange.before) });
      });
      setItems((current) =>
        current.map((item) =>
          item.id === lastChange.item.id
            ? { ...item, price: lastChange.before }
            : item
        )
      );
      setLastChange(null);
    } catch (error) {
      setSaveError(error.message === "price-changed"
        ? "This price changed elsewhere. Refresh to see the current price."
        : "Undo did not work. Check the connection and try again.");
    } finally {
      setUndoing(false);
    }
  }

  return (
    <div className="price-admin-app">
      <header className="price-admin-header">
        <div className="price-admin-header-inner">
          <a href={orderDeskUrl} className="price-admin-brand" aria-label="Back to Order Desk">
            <img src={logo} alt="" width="42" height="42" />
            <span>
              <strong>Menu prices</strong>
              <small>Best Panda</small>
            </span>
          </a>
          <a href={orderDeskUrl} className="back-to-orders">Order Desk</a>
        </div>
      </header>

      <main className="price-admin-main">
        <section className="price-admin-intro">
          <h1>Menu prices</h1>
          <p>Tap a dish to edit. Saved prices update the live menu.</p>
        </section>

        <div className="price-admin-controls">
          <label className="price-admin-search">
            <span aria-hidden="true">⌕</span>
            <span className="sr-only">Search dishes</span>
            <input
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

          <CategoryPicker value={activeCategory} onChange={(category) => {
            setActiveCategory(category);
            setSearch("");
            window.scrollTo(0, 0);
          }} />
        </div>

        {loading && (
          <div className="price-admin-message" role="status">
            <span className="loading-spinner" />
            <strong>Loading current prices…</strong>
          </div>
        )}

        {loadError && (
          <div className="price-admin-message price-admin-error" role="alert">
            <strong>Menu unavailable</strong>
            <p>{loadError}</p>
            <button type="button" onClick={() => window.location.reload()}>Try again</button>
          </div>
        )}

        {!loading && !loadError && (
          <>
            <p className="price-result-count">
              <strong>{visibleItems.length}</strong> dishes
              {activeCategory !== "All" && <> in {activeCategory}</>}
            </p>
            <div className="price-admin-list">
              {visibleItems.map((item) => (
                <button
                  type="button"
                  className="price-row"
                  key={item.id}
                  onClick={() => openEditor(item)}
                  disabled={undoing}
                  aria-label={`Edit ${item.name}, currently ${formatCurrency(item.price)}`}
                >
                  <span className="price-row-copy">
                    <small>{menuNumber(item) && `${menuNumber(item)} · `}{item.category}</small>
                    <strong>{item.name}</strong>
                  </span>
                  <span className="price-row-value">
                    <strong>{formatCurrency(item.price)}</strong>
                    <small>Edit ›</small>
                  </span>
                </button>
              ))}
            </div>
            {!visibleItems.length && (
              <div className="price-admin-message">
                <strong>No matching dishes</strong>
                <p>Try a different name or category.</p>
              </div>
            )}
          </>
        )}
      </main>

      {editingItem && (
        <>
          <button
            type="button"
            className="price-editor-backdrop"
            aria-label="Close price editor"
            onClick={closeEditor}
          />
          <form
            className="price-editor-sheet"
            onSubmit={savePrice}
            role="dialog"
            aria-modal="true"
            aria-labelledby="price-editor-title"
          >
            <div className="price-editor-handle" aria-hidden="true" />
            <div className="price-editor-heading">
              <span>
                <small>{menuNumber(editingItem) && `${menuNumber(editingItem)} · `}{editingItem.category}</small>
                <strong id="price-editor-title">{editingItem.name}</strong>
              </span>
              <button type="button" onClick={closeEditor} aria-label="Close price editor">×</button>
            </div>

            <p className="current-price-label">
              Current price <strong>{formatCurrency(editingItem.price)}</strong>
            </p>
            <label className="price-editor-input">
              <span className="sr-only">New price</span>
              <span>$</span>
              <input
                ref={priceInputRef}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                disabled={saving}
                onFocus={(event) => event.target.select()}
                value={draftPrice}
                onChange={(event) => {
                  setDraftPrice(event.target.value);
                  setConfirmingPrice(null);
                  setSaveError("");
                }}
                aria-label={`New price for ${editingItem.name}`}
              />
            </label>
            {saveError && <p className="price-save-error" role="alert">{saveError}</p>}
            {confirmingPrice ? (
              <div className="price-confirmation" role="alert">
                <p>
                  Change from <strong>{formatCurrency(editingItem.price)}</strong> to{" "}
                  <strong>{formatCurrency(confirmingPrice)}</strong>?
                </p>
                <div>
                  <button
                    type="button"
                    className="keep-editing-button"
                    onClick={() => setConfirmingPrice(null)}
                    disabled={saving}
                  >
                    Keep editing
                  </button>
                  <button type="submit" className="confirm-price-button" disabled={saving}>
                    {saving ? "Saving…" : "Confirm save"}
                  </button>
                </div>
              </div>
            ) : (
              <button type="submit" className="save-price-button" disabled={saving || !draftPrice.trim() || Number(draftPrice) === editingItem.price}>
                {saving ? "Saving…" : Number(draftPrice) === editingItem.price ? "Enter a new price" : `Review ${formatCurrency(parsePrice(draftPrice))}`}
              </button>
            )}
          </form>
        </>
      )}

      {lastChange && !editingItem && (
        <div className="price-save-toast" role="status">
          <span>
            <strong>Price saved</strong>
            {lastChange.item.name} is now {formatCurrency(lastChange.after)}
          </span>
          <button type="button" onClick={undoLastChange} disabled={undoing}>
            {undoing ? "Undoing…" : "Undo"}
          </button>
        </div>
      )}

      {saveError && !editingItem && (
        <div className="price-error-toast" role="alert">{saveError}</div>
      )}
    </div>
  );
}
