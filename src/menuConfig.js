export const CATEGORY_NAMES = [
  "Appetizer",
  "Soup",
  "Chop Suey",
  "Egg Foo Young",
  "Poultry",
  "Roast Pork",
  "Shrimp",
  "Beef",
  "Vegetable",
  "Fried Rice",
  "Lo Mein",
  "Chow Mein Fun",
  "House Specialties",
  "Daily Special",
  "Lunch Menu",
  "Side Orders",
];

const CATEGORY_PREFIXES = {
  Appetizer: "A", Soup: "T", "Chop Suey": "CS", "Egg Foo Young": "E",
  Poultry: "C", "Roast Pork": "P", Shrimp: "S", Beef: "B", Vegetable: "V",
  "Fried Rice": "R", "Lo Mein": "N", "Chow Mein Fun": "CF",
  "House Specialties": "H", "Daily Special": "#", "Lunch Menu": "L",
};

// The printed menu combines some choices that Firestore stores separately.
export function menuNumber(item) {
  const { category, name } = item;
  let number = Number(item.number);
  if (!CATEGORY_PREFIXES[category] || !number) return "";

  if (category === "Egg Foo Young") number = name.startsWith("Beef") ? 4 : Math.min(number, 3);
  if (category === "Fried Rice" || category === "Lo Mein") {
    number = name.includes("Shrimp") ? 2 : name.includes("Your") ? 3 : name.includes("Beef") ? 4 : 1;
  }
  if (category === "Chow Mein Fun") number = [1, 1, 2, 2, 3, 4][number - 1];
  if (category === "Daily Special") number = Math.min(number, 5);

  const prefix = CATEGORY_PREFIXES[category];
  return prefix + (prefix.length === 1 && !["E", "R", "N", "#"].includes(prefix)
    ? String(number).padStart(2, "0") : number);
}

export function matchesMenuSearch(item, search) {
  const normalize = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const code = menuNumber(item);
  const canonicalCode = (value) => value.toUpperCase().replace(/^([A-Z]+)0+(?=\d)/, "$1");
  const haystack = normalize(`${item.name} ${item.category} ${item.description || ""} ${code}`);
  return search.trim().split(/\s+/).every((word) => {
    if (/^(?:[a-z]{1,2}|#)\d+$/i.test(word)) return canonicalCode(code) === canonicalCode(word);
    return haystack.includes(normalize(word));
  });
}

