export const TAX_RATE = 0.0975;

export const riceSides = ["Fried rice", "Pork fried rice", "Vegetable fried rice",
  "Chicken fried rice", "Beef fried rice", "Shrimp fried rice", "Special fried rice"]
  .map((name, index) => ({ name, price: index === 0 ? 4 : 5 }));

export function canAddRice(item) {
  return item && !item.custom && !["Appetizer", "Soup", "Fried Rice", "Side Orders"].includes(item.category);
}

export function unitPrice(item) {
  return parsePrice(item.price) + (item.riceSide?.price || 0)
    + (item.extras || []).reduce((sum, extra) => sum + extra.price, 0);
}

export function availableExtras(menu) {
  const names = {
    "Extra beef": "Extra Chicken or Beef",
    "Extra chicken": "Extra Chicken or Beef",
    "Extra vegetable": "Extra Vegetable",
    "Extra shrimp": "Extra Shrimp",
  };
  return Object.entries(names).flatMap(([name, source]) => {
    const item = menu.find(entry => entry.category === "Side Orders" && entry.name === source);
    return item ? [{ name, price: item.price }] : [];
  });
}

export function parsePrice(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const parsed = Number.parseFloat(String(value || "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatCurrency(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Number(value) || 0);
}

export function calculateTotals(items, taxRate = TAX_RATE) {
  const subtotalCents = items.reduce(
    (sum, item) => sum + Math.round(unitPrice(item) * 100) * Number(item.quantity || 0),
    0
  );
  const taxCents = Math.round(subtotalCents * taxRate);
  return {
    subtotal: subtotalCents / 100,
    tax: taxCents / 100,
    total: (subtotalCents + taxCents) / 100,
  };
}

export function setOrderItemQuantity(items, item, quantity) {
  const nextQuantity = Math.max(0, Number.parseInt(quantity, 10) || 0);
  const existingIndex = items.findIndex((entry) => entry.id === item.id);

  if (nextQuantity === 0) {
    return existingIndex === -1
      ? items
      : items.filter((entry) => entry.id !== item.id);
  }

  if (existingIndex === -1) {
    return [...items, { ...item, quantity: nextQuantity }];
  }

  return items.map((entry) =>
    entry.id === item.id ? { ...entry, quantity: nextQuantity } : entry
  );
}
