import firebase from "firebase/app";
import db from "./components/firebase";

export const businessTimeZone = "America/Chicago";

const dayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: businessTimeZone, year: "numeric", month: "2-digit", day: "2-digit" });
const clockFormatter = new Intl.DateTimeFormat("en-US", { timeZone: businessTimeZone, hour: "numeric", minute: "2-digit" });

export function businessDate(timestamp = Date.now()) {
  const parts = Object.fromEntries(dayFormatter.formatToParts(timestamp).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function businessDayBounds(day) {
  function midnight(date) {
    // Chicago's midnight is always either 05:00 or 06:00 UTC, including transition days.
    const early = new Date(`${date}T05:00:00Z`);
    return businessDate(early) === date ? early : new Date(`${date}T06:00:00Z`);
  }
  const next = new Date(`${day}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return [midnight(day), midnight(next.toISOString().slice(0, 10))];
}

export function businessTime(timestamp) {
  return clockFormatter.format(timestamp);
}

export function getTeamLink(hash) {
  const deskId = new URLSearchParams(hash.slice(1)).get("team");
  if (deskId === null) return { deskId: null, invalid: false };
  return /^[a-f0-9]{32}$/.test(deskId)
    ? { deskId, invalid: false }
    : { deskId: null, invalid: true };
}

export async function loadDefaultDesk() {
  const setting = await db.doc("orderDeskSettings/default").get({ source: "server" });
  const deskId = setting.data()?.deskId;
  if (typeof deskId !== "string" || !/^[a-f0-9]{32}$/.test(deskId)) {
    throw new Error("Missing default order desk");
  }
  return deskId;
}

function ordersCollection(deskId) {
  return db.collection("orderDesks").doc(deskId).collection("orders");
}

function dayQuery(deskId, day) {
  const [start, end] = businessDayBounds(day);
  return ordersCollection(deskId).where("savedAt", ">=", start).where("savedAt", "<", end)
    .orderBy("savedAt", "desc");
}

function snapshotOrders(snapshot) {
  return snapshot.docs.map((doc) => {
    const data = doc.data({ serverTimestamps: "estimate" });
    return { ...data, id: doc.id, shared: true, savedAt: data.savedAt.toMillis() };
  });
}

export function watchSavedOrders(deskId, day, onOrders, onError) {
  return dayQuery(deskId, day).onSnapshot({ includeMetadataChanges: true }, (snapshot) => {
    onOrders(snapshotOrders(snapshot), snapshot.metadata.fromCache);
  }, onError);
}

export async function fetchSavedOrders(deskId, day) {
  const snapshot = await dayQuery(deskId, day).get({ source: "server" });
  return snapshotOrders(snapshot);
}

export function newSharedOrderId(deskId) {
  return ordersCollection(deskId).doc().id;
}

export function deleteSharedOrder(deskId, order) {
  const ref = ordersCollection(deskId).doc(order.id);
  return db.runTransaction(async (transaction) => {
    const existing = await transaction.get(ref);
    if (!existing.exists) return;
    if (existing.data().revision !== order.revision) {
      const error = new Error("This order changed on another phone. Check the latest version before deleting it.");
      error.code = "order-conflict";
      throw error;
    }
    transaction.delete(ref);
  });
}

export function writeSharedOrder(deskId, order, id, imported = false, editingLocal = false) {
  const ref = ordersCollection(deskId).doc(id);
  const fields = {
    name: (order.name || "").trim(),
    phone: (order.phone || "").trim(),
    items: order.items.map(({ id, name, category, number, price, quantity, custom, note, riceSide, extras }) => ({
      id, name, category: category || "Saved order", price, quantity,
      ...(number == null ? {} : { number }),
      ...(custom ? { custom: true } : {}),
      ...(note ? { note } : {}),
      ...(riceSide ? { riceSide } : {}),
      ...(extras?.length ? { extras } : {}),
    })),
    taxRate: order.taxRate,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
  };
  return db.runTransaction(async (transaction) => {
    const existing = await transaction.get(ref);
    if (order.shared) {
      if (!existing.exists || existing.data().revision !== order.revision) {
        const error = new Error("This order was changed on another phone. Reopen it from History to see the latest version.");
        error.code = "order-conflict";
        throw error;
      }
      transaction.update(ref, { ...fields, revision: order.revision + 1 });
    } else if (!existing.exists) {
      transaction.set(ref, {
        ...fields,
        savedAt: imported ? new Date(order.savedAt) : firebase.firestore.FieldValue.serverTimestamp(),
        revision: 1,
      });
    } else if (!imported || editingLocal) {
      const saved = existing.data();
      const matches = saved.name === fields.name && saved.phone === fields.phone && saved.taxRate === fields.taxRate
        && saved.items.length === fields.items.length
        && fields.items.every((item, index) => {
          const previous = saved.items[index];
          const charges = item.extras || [];
          return item.riceSide?.name === previous.riceSide?.name && item.riceSide?.price === previous.riceSide?.price
            && charges.length === (previous.extras?.length || 0)
            && charges.every((extra, i) => extra.name === previous.extras[i].name && extra.price === previous.extras[i].price)
            && Object.keys(item).every(key => key === "riceSide" || key === "extras" || item[key] === previous[key]);
        });
      if (!matches) {
        const error = new Error("A previous version reached shared history. Reopen it from History to make further changes.");
        error.code = "order-conflict";
        throw error;
      }
    }
  });
}
