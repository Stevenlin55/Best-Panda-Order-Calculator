import React from "react";
import { formatCurrency, riceSides } from "../orderUtils";

export default function RiceSide({ label, value, onChange }) {
  return <select className="rice-side" aria-label={`Rice side for ${label}`}
    value={value?.name || ""} onChange={event => onChange(riceSides.find(side => side.name === event.target.value))}>
    <option value="">{value ? "No fried rice side" : "+ Add fried rice side"}</option>
    {riceSides.map(side => <option key={side.name} value={side.name}>
      {side.name} · +{formatCurrency(side.price)} each
    </option>)}
  </select>;
}
