import { matchLine, readVisionTicket, scanMenu, scannedOrder } from "./scanOrder";
import { calculateTotals } from "./orderUtils";

const menu = scanMenu([
  ["Appetizer", "Egg Roll", 2.25],
  ["Appetizer", "Vegetable Egg Roll", 1.99],
  ["Fried Rice", "Pint of Your Fried Rice", 8.99],
  ["Fried Rice", "Quart of Your Fried Rice", 11.99],
  ["House Specialties", "General Tso's Chicken", 15.99],
  ["Lunch Menu", "General Tso's Chicken", 12.75],
].map(([category, name, price]) => ({ id: category + name, category, name, price, number: 4 })));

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

test("uses menu prices and leaves invalid vision results for review", async () => {
  const dishes = new Map(menu.map(item => [item.key, item]));
  const originalFetch = global.fetch;
  const canvas = jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ putImageData: jest.fn() });
  const encode = jest.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,/9j/");
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ rows: [
    { written: "Egg Rolls", dish: 2, quantity: 18, price: 0, size: null },
    { dish: 3, quantity: 2, size: null },
    { dish: 999, quantity: 0, size: "Quart" },
  ] }) });
  try {
    const rows = await readVisionTicket({ width: 20, height: 20 }, dishes);
    expect(rows[0]).toMatchObject({ key: "Appetizer::Egg Roll", quantity: 18 });
    expect(rows[2]).toMatchObject({ key: "", quantity: "", size: "" });
    expect(scannedOrder(rows, menu)).toBeNull();
    expect(scannedOrder(rows.slice(0, 2), menu)).toBeNull();
    const order = scannedOrder([rows[0], { ...rows[1], size: "Quart" }], menu);
    expect(order.items.map(item => item.price)).toEqual([2.25, 11.99]);
    expect(JSON.parse(global.fetch.mock.calls[0][1].body).menu[2]).toBe("R3 Chicken Fried Rice");
  } finally {
    global.fetch = originalFetch;
    canvas.mockRestore();
    encode.mockRestore();
  }
});
