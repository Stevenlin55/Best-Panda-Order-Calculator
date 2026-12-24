# Best Panda Order Desk

Internal order calculator for Best Panda Chinese Restaurant. Menu items and
prices are read from the same Firestore project as the customer website.

## Local development

This project currently uses Create React App 4 and runs most reliably on
Node.js 16.

```bash
npx npm@7.24.2 ci --legacy-peer-deps
npm start
```

## Workflow

- Search the complete menu or filter by category.
- Tap a dish to add it and adjust quantities from either side of the screen.
- Add a customer name or phone number if needed. Both are optional.
- Expand **Add extra charge** when an additional amount is needed.
- The current order and its start time are automatically saved in local
  browser storage and restored after a refresh.
- Totals include the configured 9.75% tax rate.
- Use **New order** to save the calculated order to history with the current date and time and immediately start fresh.
- Use **Clear** to reset an unfinished order, with an Undo action.
- Use **History** to find saved orders by date, name, or phone number and edit them. Edits preserve the original saved timestamp and existing item prices, and keep the unfinished order separate.
- History shows the selected day's saved order total with pre-tax sales and tax listed separately. Customer search filters the list and leaves the daily total intact.

Saved orders are stored locally in the browser on the same site and device.
Clearing browser site data removes the saved history.

## Shared order history

Shared history uses the existing Firestore database. Completed orders sync for
approved Google accounts; unfinished orders stay on each phone. History reads one
restaurant day at a time using Central time. From **History → This device**, use
**Share device orders** to add earlier orders to shared history without duplicating
them on retry. Review sample orders before using this action.

Before enabling the feature in a hosted build:

1. Review the deployed Firestore rules and reconcile any other active collections
   with `firestore.rules`. The proposed rules retain public menu reads and
   price-only updates for the existing price editor. They restrict shared order
   reads and writes to approved Google accounts.
2. Enable Google sign-in in Firebase Authentication and authorize the production
   Netlify domain. Add a Firestore document in `orderDeskMembers` for each approved
   Google email. Use the email as the document ID and set `active` to boolean `true`.
3. Verify guest access to `staffOrders` is denied and approved users can read and
   save orders. Set `REACT_APP_SHARED_ORDERS=true` in the Netlify build environment
   and deploy after the protected rules are active.

## Menu price manager

Open `/admin/menu` or use the **Prices** button in the Order Desk header. The
mobile price manager can search and filter every dish, update its Firestore
`price` field after a before-and-after confirmation, and undo the most recent
change.

The price manager intentionally has no sign-in because it is designed for
link-based family access. The current Firestore rules allow anonymous updates,
so anyone who discovers the page or database endpoint can change prices. Add
Firebase Authentication and restricted write rules if that access model ever
needs to change.
