import { calculateTotals, parsePrice, setOrderItemQuantity } from "./orderUtils";
import { matchesMenuSearch, menuNumber } from "./menuConfig";

test("parses Firebase menu prices", () => {
  expect(parsePrice("$15.99")).toBe(15.99);
});

test("calculates a 9 percent taxed order", () => {
  expect(
    calculateTotals([{ id: "a", price: 10, quantity: 2 }])
  ).toEqual({ subtotal: 20, tax: 1.8, total: 21.8 });
});

test("adds, updates, and removes an order item", () => {
  const dish = { id: "beef", name: "Beef", price: 15.99 };
  const added = setOrderItemQuantity([], dish, 1);
  expect(added[0].quantity).toBe(1);
  expect(setOrderItemQuantity(added, dish, 3)[0].quantity).toBe(3);
  expect(setOrderItemQuantity(added, dish, 0)).toEqual([]);
});

test("calculates tax in cents at half-cent boundaries", () => {
  expect(calculateTotals([{ price: 12.5, quantity: 1 }])).toEqual({ subtotal: 12.5, tax: 1.13, total: 13.63 });
  expect(calculateTotals([{ price: 2.25, quantity: 3 }, { price: 15.99, quantity: 2 }, { price: 1.99, quantity: 1 }])).toEqual({ subtotal: 40.72, tax: 3.66, total: 44.38 });
});

test("uses the printed menu codes for split portions and different meal sizes", () => {
  const pint = { category: "Fried Rice", name: "Pint of Your Fried Rice", number: "4", description: "Choose pork, vegetable, or chicken" };
  const quart = { ...pint, name: "Quart of Your Fried Rice" };
  expect(menuNumber(pint)).toBe("R3");
  expect(menuNumber(quart)).toBe("R3");
  expect(matchesMenuSearch(pint, "R3 pint")).toBe(true);
  expect(matchesMenuSearch(quart, "R3 pint")).toBe(false);
  const lunch = { category: "Lunch Menu", name: "General Tso's Chicken", number: 5 };
  const dinner = { ...lunch, category: "House Specialties", number: 2 };
  expect(menuNumber(lunch)).toBe("L05");
  expect(matchesMenuSearch(lunch, "L5")).toBe(true);
  expect(matchesMenuSearch(dinner, "L05")).toBe(false);
  expect(matchesMenuSearch(dinner, "general tsos")).toBe(true);
});
