import { menuNumber } from "./menuConfig";
import { availableExtras, canAddRice, riceSides, TAX_RATE } from "./orderUtils";

const portions = ["Pint", "Quart"];
const choices = ["Chicken", "Pork", "Vegetable"];
const extraPattern = /(?:\b(?:extra|add|more)|\+)\s*(beef|chicken|shrimp|veg(?:gie|etable)?s?)\b/gi;

function riceSideFor(text) {
  const match = text.match(/\b(?:(pork|veg(?:gie|etable)?|chicken|beef|shrimp|special)\s+)?fried rice\b/i);
  if (!match) return undefined;
  const type = (match[1] || "").toLowerCase().replace(/^veg(?:gie)?$/, "vegetable");
  return riceSides.find(side => side.name.toLowerCase() === (type ? type + " fried rice" : "fried rice"));
}

function sideNotes(text) {
  const notes = [];
  if (/\bspicy\b/i.test(text)) notes.push("Spicy");
  for (const match of text.matchAll(extraPattern)) {
    notes.push("Extra " + match[1].toLowerCase().replace(/^veg.*/, "vegetable"));
  }
  return notes;
}

export function scanMenu(items) {
  return items.flatMap((item) => {
    const size = portions.find((portion) => item.name.startsWith(portion + " of "));
    const dish = item.name.replace(/^(Pint|Quart) of /, "");
    const names = dish.startsWith("Your ") ? choices.map((choice) => dish.replace("Your", choice)) : [dish];
    return names.map((name) => ({
      ...item,
      code: menuNumber(item),
      name: size ? `${size} of ${name}` : name,
      dish: name,
      size,
      id: names.length > 1 ? `${item.id}::${name}` : item.id,
      key: `${item.category}::${name}`,
    }));
  });
}

function normalize(text) {
  return text.toLowerCase().replace(/\b(veg|veggie)\b/g, "vegetable")
    .replace(/\bspicy\b/g, "").replace(/\band\b/g, "")
    .replace(/[^a-z0-9]/g, "").replace(/s$/, "");
}

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const previous = row;
    row = [i];
    for (let j = 1; j <= b.length; j++) {
      row.push(Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + Number(a[i - 1] !== b[j - 1])));
    }
  }
  return row[b.length] / Math.max(a.length, b.length, 1);
}

const aliases = {
  "Fried Crab Meat Rangoon": ["crab rangoon", "crab meat rangoon"],
  "Chicken Cashew Nuts": ["cashew chicken", "chicken cashew"],
  "General Tso's Chicken": ["general tso", "general tso chicken"],
  "Pot Stickers": ["pot sticker"],
  "Mongolian Beef": ["mong beef"],
  "Vegetable Egg Roll": ["veg egg roll"],
};

export function matchLine(text, menu, column = "", dish = "") {
  const count = text.match(/^\s*(\d{1,2})\s*[x×.]?/i);
  const columnCount = column.match(/^[^a-z0-9]*(\d{1,2})\b/i);
  const separate = Number(columnCount?.[1]);
  const ambiguousCount = !count && !separate && /^(?:is|in|i[s8]|[il]b)$/i.test(column.trim());
  const quantity = ambiguousCount || (count && separate && Number(count[1]) !== separate)
    ? "" : Number(count?.[1]) || separate || 1;
  const raw = text.slice(count?.[0].length || 0).trim();
  const size = raw.match(/\b(pint|quart)\b/i)?.[1].toLowerCase();
  const notes = sideNotes(raw + " " + dish);
  const clean = value => normalize(value.replace(/\b(pint|quart)\b/gi, "")
    .replace(/(?:\b(?:with|w\/|side of|plus)\s*|[-+])\s*(?:(?:pork|veg(?:gie|etable)?|chicken|beef|shrimp|special)\s+)?fried rice\b/i, "")
    .replace(extraPattern, "").replace(/\s+[iT]$/i, ""));
  const input = clean(raw);
  const alternate = clean(dish);
  const isCode = /^[a-z#]{1,2}\d+$/i.test(input);
  const candidates = menu.filter((item) => item.category !== "Lunch Menu" || /^l\d+/i.test(raw))
    .map((item) => {
      const names = [item.dish, ...(aliases[item.dish] || [])];
      const code = item.code.toLowerCase().replace(/^([a-z]+)0+(?=\d)/, "$1");
      const score = isCode ? Number(code !== input.replace(/^([a-z]+)0+(?=\d)/, "$1"))
        : Math.min(...names.map((name) => {
          const target = normalize(name);
          return Math.min(distance(input, target), alternate ? distance(alternate, target) : 1);
        }));
      return { item, score };
    }).sort((a, b) => a.score - b.score);
  const best = candidates[0];
  const next = candidates.find(({ item }) => item.key !== best.item.key);
  const match = best && best.score <= 0.32 && (!next || next.score - best.score >= 0.08);
  return {
    quantity,
    key: match ? best.item.key : "",
    size: match && best.item.size ? (size === "pint" ? "Pint" : "Quart") : "",
    notes: match && best.item.category === "Side Orders" ? [] : notes,
    riceSide: canAddRice(best?.item) || /^[-–—•]/.test(raw) ? riceSideFor(raw) : undefined,
    suggestions: [...new Set(candidates.map(({ item }) => item.key))].slice(0, 3),
  };
}

export function scannedOrder(rows, menu, extras = availableExtras(menu)) {
  const items = [];
  for (const row of rows) {
    const item = menu.find((entry) => entry.key === row.key && (!entry.size || entry.size === (row.size || "Quart")));
    if (!item || !Number.isInteger(row.quantity) || row.quantity < 1 || row.quantity > 99) return null;
    const notes = [...new Set(row.notes || [])];
    const charges = extras.filter(extra => notes.includes(extra.name));
    if (notes.some(note => /^Extra (beef|chicken|shrimp|vegetable)$/.test(note) && !charges.some(extra => extra.name === note))) return null;
    const description = notes.filter(note => !charges.some(extra => extra.name === note)).join(" · ");
    const riceSide = canAddRice(item) ? row.riceSide : undefined;
    const id = notes.length || riceSide ? `${item.id}::${JSON.stringify([notes, riceSide?.name])}` : item.id;
    const existing = items.find(entry => entry.id === id);
    if (existing) existing.quantity += row.quantity;
    else items.push({ ...item, id, quantity: row.quantity, ...(description && { note: description }),
      ...(charges.length && { extras: charges }), ...(riceSide && { riceSide }) });
  }
  return items.length ? { items, taxRate: TAX_RATE } : null;
}

export async function readVisionTicket(image, dishes, signal, nameImage) {
  const entries = Array.from(dishes.values());
  const menu = entries.map(item => {
    return [item.code, item.dish, item.category === "Lunch Menu" ? "(Lunch)" : ""].filter(Boolean).join(" ");
  });
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d").putImageData(image, 0, 0);
  const response = await fetch("/api/read-ticket", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ menu, image: canvas.toDataURL("image/jpeg", .92), nameImage }),
    signal,
  });
  if (!response.ok) throw new Error("Vision reader unavailable");
  const { rows, name } = await response.json();
  if (!Array.isArray(rows) || !rows.length || rows.length > 30) throw new Error("Invalid ticket");
  const items = rows.map(({ written, dish, quantity, size, notes }) => {
    const selected = Number.isInteger(dish) ? entries[dish - 1] : null;
    const transcription = typeof written === "string" ? matchLine(written, entries) : null;
    const exact = transcription?.key && entries.find(entry => entry.key === transcription.key &&
      [entry.dish, ...(aliases[entry.dish] || [])].some(name => normalize(name) === normalize(written)));
    const item = exact && selected && selected.category !== "Lunch Menu" ? exact : selected;
    const modifiers = Array.isArray(notes) ? notes.filter(note => typeof note === "string") : [];
    const riceSide = canAddRice(item) && modifiers.map(riceSideFor).find(Boolean);
    const parsedNotes = modifiers.filter(note => !riceSide || !riceSideFor(note)).flatMap(note => {
      const recognized = sideNotes(note);
      return recognized.length ? recognized : [note.trim()];
    });
    return {
      key: item?.key || "",
      quantity: Number.isInteger(quantity) && quantity > 0 && quantity <= 99 ? quantity : "",
      size: item?.size ? size === "Pint" ? "Pint" : "Quart" : "",
      riceSide: canAddRice(item) ? riceSide || transcription?.riceSide : undefined,
      notes: [...new Set([...(item?.category === "Side Orders" ? [] : transcription?.notes || []),
        ...parsedNotes].filter(Boolean))],
      suggestions: transcription?.suggestions || [],
    };
  });
  return { rows: items, name: nameImage && typeof name === "string" ? name.trim().slice(0, 120) : "" };
}
