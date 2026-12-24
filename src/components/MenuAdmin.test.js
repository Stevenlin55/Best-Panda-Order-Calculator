import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import MenuAdmin from "./MenuAdmin";
import db from "./firebase";

jest.mock("./firebase", () => ({
  __esModule: true,
  default: { collection: jest.fn(), runTransaction: jest.fn() },
}));

test("reviews a new price before saving, then restores it on undo", async () => {
  let savedPrice = "$2.25";
  const reference = {};
  const update = jest.fn((_, fields) => { savedPrice = fields.price; });
  db.collection.mockImplementation((name) => ({
    orderBy: () => ({
      get: async () => ({ docs: name === "Appetizer" ? [{
        id: "Egg Roll", data: () => ({ price: savedPrice, number: 1 }),
      }] : [] }),
    }),
    doc: () => reference,
  }));
  db.runTransaction.mockImplementation((callback) => callback({
    get: async () => ({ exists: true, data: () => ({ price: savedPrice }) }),
    update,
  }));

  render(<MenuAdmin />);
  fireEvent.click(await screen.findByRole("button", { name: "Edit Egg Roll, currently $2.25" }));
  fireEvent.change(screen.getByRole("textbox", { name: "New price for Egg Roll" }), { target: { value: "2.50" } });
  fireEvent.click(screen.getByRole("button", { name: "Review $2.50" }));
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirm save" }));
  await screen.findByRole("button", { name: "Edit Egg Roll, currently $2.50" });
  expect(savedPrice).toBe("$2.50");

  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await screen.findByRole("button", { name: "Edit Egg Roll, currently $2.25" });
  expect(savedPrice).toBe("$2.25");

  fireEvent.click(screen.getByRole("button", { name: "Edit Egg Roll, currently $2.25" }));
  fireEvent.change(screen.getByRole("textbox", { name: "New price for Egg Roll" }), { target: { value: "2.75" } });
  fireEvent.click(screen.getByRole("button", { name: "Review $2.75" }));
  savedPrice = "$2.60";
  fireEvent.click(screen.getByRole("button", { name: "Confirm save" }));
  await waitFor(() => expect(screen.getByText(/price changed elsewhere/i)).toBeTruthy());
  expect(savedPrice).toBe("$2.60");
});
