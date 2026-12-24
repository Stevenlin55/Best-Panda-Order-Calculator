import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { localDate } from "../orderBook";
import OrderHistory from "./OrderHistory";

const order = {
  id: "test-order",
  name: "Test order",
  savedAt: Date.now(),
  items: [{ id: "test-item", name: "Test dish", quantity: 1, price: 10 }],
  taxRate: 0.0975,
};

test("refreshes shared history with a downward pull at the top or the Refresh button", () => {
  const refresh = jest.fn();
  const shared = { history: { orders: [order] }, refresh };
  const { container } = render(<OrderHistory orders={[order]} date={localDate(order.savedAt)} shared={shared} />);
  const list = container.querySelector(".history-list");
  const touch = (clientY) => ({ touches: [{ clientX: 80, clientY }] });
  list.scrollTop = 45;
  fireEvent.touchStart(list, touch(30));
  fireEvent.touchMove(list, touch(130));
  fireEvent.touchEnd(list);
  expect(refresh).not.toHaveBeenCalled();
  list.scrollTop = 0;
  fireEvent.touchStart(list, touch(30));
  fireEvent.touchMove(list, touch(130));
  expect(screen.getByText("Release to refresh")).toBeInTheDocument();
  fireEvent.touchEnd(list);
  expect(refresh).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  expect(refresh).toHaveBeenCalledTimes(2);
});

test("a left swipe offers deletion without interfering with taps or vertical scrolling", async () => {
  const onOpen = jest.fn();
  const onDelete = jest.fn().mockResolvedValue(true);
  const options = { date: localDate(order.savedAt), onOpen, onDelete };
  const { rerender } = render(<OrderHistory orders={[order]} {...options} />);
  const edit = screen.getByRole("button", { name: /^Edit Test order/ });

  function touch(type, clientX, clientY) {
    const event = new MouseEvent(type, { bubbles: true, clientX, clientY });
    Object.defineProperties(event, {
      isPrimary: { value: true },
      pointerId: { value: 1 },
      pointerType: { value: "touch" },
    });
    fireEvent(edit, event);
  }

  touch("pointerdown", 210, 50);
  touch("pointerup", 145, 150);
  expect(screen.queryByRole("button", { name: "Delete order" })).not.toBeInTheDocument();

  touch("pointerdown", 210, 50);
  touch("pointerup", 100, 55);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onOpen).not.toHaveBeenCalled();
  expect(onDelete).not.toHaveBeenCalled();
  fireEvent.click(edit);
  expect(onOpen).toHaveBeenCalledWith(order);

  touch("pointerdown", 210, 50);
  touch("pointerup", 100, 55);
  fireEvent.click(screen.getByRole("button", { name: "Delete order" }));
  await waitFor(() => expect(onDelete).toHaveBeenCalledWith(order));
  rerender(<OrderHistory orders={[]} {...options} />);
  expect(screen.getByText("No saved orders")).toBeInTheDocument();
  expect(screen.getByText("$0.00")).toBeInTheDocument();
});
