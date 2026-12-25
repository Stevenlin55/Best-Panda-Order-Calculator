import { matchLine, readVisionTicket, scanMenu, scannedOrder } from "./scanOrder";
import { calculateTotals } from "./orderUtils";

const menu = scanMenu([
  ["Appetizer", "Egg Roll", 2.25],
  ["Appetizer", "Vegetable Egg Roll", 1.99],
  ["Fried Rice", "Pint of Your Fried Rice", 8.99],
  ["Fried Rice", "Quart of Your Fried Rice", 11.99],
  ["House Specialties", "General Tso's Chicken", 15.99],
  ["Lunch Menu", "General Tso's Chicken", 12.75],
  ["Beef", "Mongolian Beef", 15.99],
  ["Side Orders", "Extra Chicken or Beef", 4],
  ["Side Orders", "Extra Vegetable", 3],
].map(([category, name, price]) => ({ id: category + name, category, name, price, number: 4 })));

test("uses the quantity column and leaves disagreements for review", () => {
  expect(matchLine("Egg Rolls", menu, "18").quantity).toBe(18);
  expect(matchLine("2 Egg Rolls", menu, "12").quantity).toBe("");
  expect(matchLine("Egg Rolls", menu, "is").quantity).toBe("");
  expect(matchLine("2 Veg Egg Rolls", menu).key).toBe("Appetizer::Vegetable Egg Roll");
  expect(matchLine("General Tso (spicy)", menu).key).toBe("House Specialties::General Tso's Chicken");
});

test("defaults to quart and respects an explicit pint", () => {
  const chicken = matchLine("2 Chicken Fried Rice", menu);
  const pork = matchLine("Pint Pork Fried Rice", menu);
  const order = scannedOrder([chicken, pork], menu);
  expect(order.items.map(item => item.name)).toEqual(["Quart of Chicken Fried Rice", "Pint of Pork Fried Rice"]);
  expect(calculateTotals(order.items).total).toBe(36.18);
});

test("charges extra beef per serving and keeps spicy as a free note", () => {
  const beef = matchLine("Mong Beef - Spicy - Extra beef", menu);
  expect(beef.quantity).toBe(1);
  const order = scannedOrder([beef, matchLine("Mong Beef", menu)], menu);
  expect(order.items.map(item => [item.name, item.note, item.price])).toEqual([
    ["Mongolian Beef", "Spicy", 15.99],
    ["Mongolian Beef", undefined, 15.99],
  ]);
  expect(order.items[0].extras).toEqual([{ name: "Extra beef", price: 4 }]);
  expect(calculateTotals(scannedOrder([{ ...beef, quantity: 2 }], menu).items).subtotal).toBe(39.98);
  const mixed = scannedOrder([matchLine("Mong Beef + chicken, extra veggies", menu)], menu);
  expect(calculateTotals(mixed.items).subtotal).toBe(22.99);
});

test("charges a rice side per entree and keeps standalone rice at the menu price", () => {
  const plain = matchLine("2 Mong Beef with fried rice", menu);
  const pork = matchLine("Mong Beef w/ pork fried rice", menu);
  const veg = matchLine("Mong Beef - veg fried rice", menu);
  const full = matchLine("Pork fried rice", menu);
  const order = scannedOrder([plain, pork, veg, full], menu);
  expect(order.items.map(item => item.riceSide?.price)).toEqual([4, 5, 5, undefined]);
  expect(order.items[3].name).toBe("Quart of Pork Fried Rice");
  expect(calculateTotals(order.items).subtotal).toBe(93.95);
});

test("uses menu prices and leaves invalid vision results for review", async () => {
  const dishes = new Map(menu.map(item => [item.key, item]));
  const originalFetch = global.fetch;
  const canvas = jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ putImageData: jest.fn() });
  const encode = jest.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,/9j/");
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ name: "Smith", rows: [
    { written: "Egg Rolls", dish: 2, quantity: 18, price: 0, size: null },
    { written: "Mong Beef", dish: 9, quantity: 1, size: null, notes: ["Vegetable fried rice", "Spicy"] },
    { dish: 3, quantity: 2, size: null },
    { dish: 999, quantity: 0, size: "Quart" },
  ] }) });
  try {
    const nameImage = "data:image/jpeg;base64,/9j/name";
    const { rows, name } = await readVisionTicket({ width: 20, height: 20 }, dishes, undefined, nameImage);
    expect(name).toBe("Smith");
    expect(JSON.parse(global.fetch.mock.calls[0][1].body).nameImage).toBe(nameImage);
    expect((await readVisionTicket({ width: 20, height: 20 }, dishes)).name).toBe("");
    expect(rows[0]).toMatchObject({ key: "Appetizer::Egg Roll", quantity: 18 });
    expect(rows[3]).toMatchObject({ key: "", quantity: "", size: "" });
    expect(scannedOrder(rows, menu)).toBeNull();
    expect(rows[1]).toMatchObject({ riceSide: { name: "Vegetable fried rice", price: 5 }, notes: ["Spicy"] });
    const order = scannedOrder([rows[0], rows[2]], menu);
    expect(order.items.map(item => item.price)).toEqual([2.25, 11.99]);
    expect(JSON.parse(global.fetch.mock.calls[0][1].body).menu[2]).toBe("R3 Chicken Fried Rice");
  } finally {
    global.fetch = originalFetch;
    canvas.mockRestore();
    encode.mockRestore();
  }
});
