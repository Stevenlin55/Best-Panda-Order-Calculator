import React from "react";
import { CATEGORY_NAMES } from "../menuConfig";

export default function CategoryPicker({ value, onChange, orderCount }) {
  return (
    <div className="category-picker">
      <label>
        <span>Category</span>
        <select aria-label="Category" value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="All">All dishes</option>
          {orderCount !== undefined && <option value="In order">In this order</option>}
          {CATEGORY_NAMES.map((category) => <option key={category}>{category}</option>)}
        </select>
      </label>
      {orderCount !== undefined && (
        <button type="button" aria-pressed={value === "In order"} onClick={() => onChange(value === "In order" ? "All" : "In order")}>
          In order <strong>{orderCount}</strong>
        </button>
      )}
    </div>
  );
}
