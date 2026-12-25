import React from "react";
import { canAddRice, formatCurrency, unitPrice } from "../orderUtils";
import RiceSide from "./RiceSide";

export default function OrderAddOns({ item, options, onChange, children }) {
  const selected = item.extras || [];
  const charges = [...selected, item.riceSide].filter(Boolean);
  const canEdit = canAddRice(item);
  const quantity = item.quantity || 1;
  return <details className="order-addons">
    <summary>
      <span className="addon-title">
        <strong>{quantity} × {item.name}</strong>
        <b>{formatCurrency(unitPrice(item) * quantity)}</b>
      </span>
      {item.note && <small>{item.note}</small>}
      {charges.length > 0 && <span className="addon-breakdown">
        <span>Base price <b>{formatCurrency(item.price * quantity)}</b></span>
        {charges.map(charge => <span key={charge.name}>{charge.name} <b>+{formatCurrency(charge.price * quantity)}</b></span>)}
      </span>}
    </summary>
    <div className="addon-editor">
      {children}
      {canEdit && <>
        <div className="addon-options">
          {options.map(extra => {
            const active = selected.some(entry => entry.name === extra.name);
            return <button type="button" key={extra.name} aria-pressed={active}
              onClick={() => onChange({ extras: active ? selected.filter(entry => entry.name !== extra.name) : [...selected, extra] })}>
              {extra.name} +{formatCurrency(extra.price)}
            </button>;
          })}
        </div>
        <RiceSide label={item.name} value={item.riceSide} onChange={riceSide => onChange({ riceSide })} />
      </>}
    </div>
  </details>;
}
