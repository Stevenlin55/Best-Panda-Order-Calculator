import React from "react";
import logo from "./panda.png";

export default function Header({ onHistory, onNewOrder, editing, teamHash }) {
  return (
    <header className="desk-header">
      <div className="desk-header-inner">
        <div className="desk-brand">
          <img src={logo} alt="" width="50" height="50" />
          <div>
            <strong>Best Panda</strong>
            <span>Order Desk</span>
          </div>
        </div>

        <div className="desk-status">
          <button type="button" className="header-price-link" onClick={onHistory} disabled={editing}>History</button>
          <a href={`/admin/menu${teamHash || ""}`} className="header-price-link" aria-label="Edit menu prices">
            <span>Prices</span>
            <b aria-hidden="true">$</b>
          </a>
          <button type="button" className="header-new-order" onClick={onNewOrder}>{editing ? "Save changes" : "New order"}</button>
        </div>
      </div>
    </header>
  );
}
