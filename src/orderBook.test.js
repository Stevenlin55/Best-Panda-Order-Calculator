import { emptyDraft, loadOrderBook, localDate, ORDER_BOOK_KEY, saveOrder, summarizeOrders } from "./orderBook";
import { calculateTotals } from "./orderUtils";

const shrimp = { id: "Shrimp::Shrimp with Broccoli", name: "Shrimp with Broccoli", price: 15.99, quantity: 1 };

test("migrates the existing unfinished order and preserves it across reloads", () => {
  const storage = new Map([["bestPandaOrderDeskV4", JSON.stringify({ items: [shrimp], note: "Pickup", startedAt: 1000 })]]);
  const adapter = { getItem: (key) => storage.get(key) ?? null };
  const book = loadOrderBook(adapter, { getItem: () => null });
  expect(book.draft).toMatchObject({ items: [shrimp], note: "Pickup", startedAt: 1000, taxRate: 0.0975 });
  storage.set(ORDER_BOOK_KEY, JSON.stringify(book));
  expect(loadOrderBook(adapter)).toEqual(book);
});

test("finishing an order saves its details and starts an empty draft", () => {
  const draft = { ...emptyDraft(1000), items: [shrimp], name: "Test Customer", phone: "555-0100" };
  const book = saveOrder({ draft, orders: [], editing: null }, 2000);
  expect(book.orders).toHaveLength(1);
  expect(book.orders[0]).toMatchObject({ ...draft, savedAt: 2000, updatedAt: 2000 });
  expect(calculateTotals(book.orders[0].items, book.orders[0].taxRate).total).toBe(17.55);
  expect(book.draft).toEqual(emptyDraft(2000));
  expect(saveOrder(book, 3000).orders).toHaveLength(1);
});

test("editing replaces the original record, preserves its date and tax, and leaves the active draft intact", () => {
  const draft = { ...emptyDraft(1000), items: [shrimp] };
  const first = saveOrder({ draft, orders: [], editing: null }, 2000);
  const unfinished = { ...emptyDraft(3000), items: [{ ...shrimp, quantity: 2 }], name: "Another customer" };
  const editing = { ...first.orders[0], items: [{ ...shrimp, quantity: 3 }], phone: "555-0101" };
  const next = saveOrder({ ...first, draft: unfinished, editing }, 4000);
  expect(next.draft).toEqual(unfinished);
  expect(next.orders).toHaveLength(1);
  expect(next.orders[0]).toMatchObject({ id: first.orders[0].id, savedAt: 2000, updatedAt: 4000, phone: "555-0101", taxRate: 0.0975 });
  expect(next.orders[0].items[0]).toMatchObject({ price: 15.99, quantity: 3 });
  expect(next.editing).toBeNull();
});

test("history groups orders by the browser's local calendar day", () => {
  expect(localDate(new Date(2026, 11, 23, 23, 59))).toBe("2026-12-23");
  expect(localDate(new Date(2026, 11, 24, 0, 1))).toBe("2026-12-24");
});

test("daily totals add the rounded amounts of completed orders only", () => {
  const orders = [{ items: [shrimp], taxRate: 0.0975 }, { items: [{ price: 2.25, quantity: 1 }], taxRate: 0.0975 }];
  expect(summarizeOrders(orders)).toEqual({ count: 2, subtotal: 18.24, tax: 1.78, total: 20.02 });
  expect(summarizeOrders([])).toEqual({ count: 0, subtotal: 0, tax: 0, total: 0 });
});
