import firebase from "firebase/app";
import "firebase/auth";
import db from "./components/firebase";

export const sharedOrdersEnabled = process.env.REACT_APP_SHARED_ORDERS === "true";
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

export function watchSession(onUser) {
  return firebase.auth().onAuthStateChanged(onUser);
}

export function signInToOrders() {
  const provider = new firebase.auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return firebase.auth().signInWithPopup(provider);
}

export function signOutOfOrders() {
  return firebase.auth().signOut();
}

export async function hasOrderAccess(user) {
  if (!user.email || !user.emailVerified) return false;
  const member = await db.collection("orderDeskMembers").doc(user.email).get({ source: "server" });
  return member.exists && member.data().active === true;
}

export function watchSavedOrders(day, onOrders, onError) {
  const [start, end] = businessDayBounds(day);
  return db.collection("staffOrders").where("savedAt", ">=", start).where("savedAt", "<", end)
    .orderBy("savedAt", "desc").onSnapshot({ includeMetadataChanges: true }, (snapshot) => {
      const orders = snapshot.docs.map((doc) => {
        const data = doc.data({ serverTimestamps: "estimate" });
        return { ...data, id: doc.id, shared: true, savedAt: data.savedAt.toMillis() };
      });
      onOrders(orders, snapshot.metadata.fromCache);
    }, onError);
}

export function newSharedOrderId() {
  return db.collection("staffOrders").doc().id;
}

export function writeSharedOrder(order, id, imported = false) {
  const ref = db.collection("staffOrders").doc(id);
  const fields = {
    name: (order.name || "").trim(),
    phone: (order.phone || "").trim(),
    items: order.items.map(({ id, name, category, number, price, quantity, custom }) => ({
      id, name, category, price, quantity,
      ...(number == null ? {} : { number }),
      ...(custom ? { custom: true } : {}),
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
    } else if (!imported) {
      const saved = existing.data();
      const matches = saved.name === fields.name && saved.phone === fields.phone && saved.taxRate === fields.taxRate
        && saved.items.length === fields.items.length
        && fields.items.every((item, index) => Object.keys(item).every((key) => item[key] === saved.items[index][key]));
      if (!matches) {
        const error = new Error("A previous version reached shared history. Reopen it from History to make further changes.");
        error.code = "order-conflict";
        throw error;
      }
    }
  });
}
