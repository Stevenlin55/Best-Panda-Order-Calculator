import { TAX_RATE, parsePrice } from "./orderUtils";

export const ORDER_BOOK_KEY = "bestPandaOrderBookV1";
const LEGACY_KEY = "bestPandaOrderDeskV4";

export function emptyDraft(now = Date.now()) {
  return { items: [], name: "", phone: "", note: "", requestedTime: "", startedAt: now, taxRate: TAX_RATE };
}

export function loadOrderBook(storage = localStorage, session = sessionStorage) {
  const persisted = storage.getItem(ORDER_BOOK_KEY);
  if (persisted !== null) {
    const book = JSON.parse(persisted);
    if (!book || !Array.isArray(book.orders) || !Array.isArray(book.draft?.items)) {
      throw new Error("Invalid order history");
    }
    return { ...book, draft: { ...emptyDraft(), ...book.draft } };
  }

  let draft = emptyDraft();
  try {
    const previous = JSON.parse(storage.getItem(LEGACY_KEY));
    if (Array.isArray(previous?.items)) {
      draft = { ...draft, ...previous };
    } else {
      const legacy = JSON.parse(session.getItem("currentOrder") || session.getItem("savedOrder") || "null");
      if (Array.isArray(legacy)) {
        draft.items = legacy.map((item, index) => ({
          id: `legacy-${item.name}-${index}`,
          name: item.name,
          price: parsePrice(item.price),
          quantity: Number(item.quantity) || 1,
          category: item.name === "Extra" ? "Custom" : "Saved order",
          custom: item.name === "Extra",
        }));
      }
    }
  } catch (error) {
    // A malformed legacy draft should not prevent a new order.
  }

  return { draft, orders: [], editing: null };
}

export function saveOrder(book, now = Date.now()) {
  const active = book.editing || book.draft;
  if (!active.items.length && !book.editing) return { ...book, draft: emptyDraft(now) };

  const record = {
    ...active,
    id: active.id || `${now}-${Math.random().toString(36).slice(2, 10)}`,
    savedAt: active.savedAt || now,
    updatedAt: now,
  };

  return {
    draft: book.editing ? book.draft : emptyDraft(now),
    orders: [record, ...book.orders.filter((order) => order.id !== record.id)],
    editing: null,
  };
}

export function localDate(timestamp = Date.now()) {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function timestampLabel(timestamp) {
  return new Date(timestamp).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
