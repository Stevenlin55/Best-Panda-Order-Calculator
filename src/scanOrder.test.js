import { matchLine, scanMenu, scannedOrder } from "./scanOrder";
import { calculateTotals } from "./orderUtils";

const menu = scanMenu([
  ["Appetizer", "Egg Roll", 2.25],
  ["Appetizer", "Vegetable Egg Roll", 1.99],
  ["Fried Rice", "Pint of Your Fried Rice", 8.99],
  ["Fried Rice", "Quart of Your Fried Rice", 11.99],
  ["House Specialties", "General Tso's Chicken", 15.99],
  ["Lunch Menu", "General Tso's Chicken", 12.75],
].map(([category, name, price]) => ({ id: category + name, category, name, price })));

test("uses the quantity column and leaves disagreements for review", () => {
  expect(matchLine("Egg Rolls", menu, "18").quantity).toBe(18);
  expect(matchLine("2 Egg Rolls", menu, "12").quantity).toBe("");
  expect(matchLine("Egg Rolls", menu, "is").quantity).toBe("");
  expect(matchLine("2 Veg Egg Rolls", menu).key).toBe("Appetizer::Vegetable Egg Roll");
  expect(matchLine("General Tso (spicy)", menu).key).toBe("House Specialties::General Tso's Chicken");
});

test("requires missing sizes and prices separate rice choices from the live menu", () => {
  const chicken = matchLine("2 Chicken Fried Rice", menu);
  const pork = matchLine("Pint Pork Fried Rice", menu);
  expect(scannedOrder([chicken, pork], menu)).toBeNull();
  const order = scannedOrder([{ ...chicken, size: "Quart" }, pork], menu);
  expect(order.items.map(item => item.name)).toEqual(["Quart of Chicken Fried Rice", "Pint of Pork Fried Rice"]);
  expect(calculateTotals(order.items).total).toBe(36.18);
});
