import React, { useEffect, useMemo, useRef, useState } from "react";
import { matchLine, readVisionTicket, scanMenu, scannedOrder } from "../scanOrder";
import { availableExtras, calculateTotals, formatCurrency } from "../orderUtils";
import OrderAddOns from "./OrderAddOns";
import { cropName, lineBreaks, loadTicket, nameBounds, straighten, ticketLines } from "../ticketImage";
import "./ScanOrder.css";

const initialCorners = [
  { x: .12, y: .24 }, { x: .88, y: .24 },
  { x: .88, y: .85 }, { x: .12, y: .85 },
];

function TicketFrame({ ticket, corners, setCorners, bounds }) {
  const frame = useRef(null);
  function move(event, index) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const box = frame.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
    const y = Math.max(0, Math.min(1, (event.clientY - box.top) / box.height));
    const other = corners[(index + 2) % 4];
    if ((index === 0 || index === 3 ? x >= other.x - .05 : x <= other.x + .05)
      || (index < 2 ? y >= other.y - .05 : y <= other.y + .05)) return;
    setCorners(corners.map((point, i) => i === index ? { x, y } : point));
  }
  return <div className="ticket-frame" ref={frame}>
    <img src={ticket.preview} alt="Order ticket" />
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {bounds && <rect x={bounds.x / ticket.pixels.width * 100} y={bounds.y / ticket.pixels.height * 100}
        width={bounds.width / ticket.pixels.width * 100} height={bounds.height / ticket.pixels.height * 100} />}
      <polygon points={corners.map(({x,y}) => `${x * 100},${y * 100}`).join(" ")} />
    </svg>
    {corners.map(({x,y}, index) => <button type="button" key={index}
      aria-label={["Top left", "Top right", "Bottom right", "Bottom left"][index]}
      style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
      onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={event => move(event, index)} />)}
  </div>;
}

function ScanRow({ row, index, menu, dishes, extras, update, remove }) {
  const choices = menu.filter(item => item.key === row.key);
  const label = `Line ${index + 1}`;
  const item = scannedOrder([row], menu, extras)?.items[0];
  const editor = <>
    {row.preview && <img src={row.preview} alt={label} />}
    <div className="scan-line">
      <input aria-label={`${label} quantity`} type="number" inputMode="numeric" min="1" max="99"
        value={row.quantity} onChange={event => update({ quantity: event.target.valueAsNumber || "" })} />
      <select aria-label={`${label} dish`} value={row.key} onChange={event => update({ key: event.target.value, size: "Quart" })}>
        <option value="">Choose dish</option>
        <optgroup label="Suggestions">
          {row.suggestions.map(key => <option key={key} value={key}>{dishes.get(key).dish}</option>)}
        </optgroup>
        <optgroup label="Full menu">
          {[...dishes.values()].filter(item => !row.suggestions.includes(item.key)).map(item => <option key={item.key} value={item.key}>
            {item.dish}{item.category === "Lunch Menu" ? " (Lunch)" : ""}
          </option>)}
        </optgroup>
      </select>
      <button type="button" aria-label={`Remove ${label}`} onClick={remove}>×</button>
    </div>
    {!row.key && row.suggestions.length > 0 && <div className="scan-suggestions">
      {row.suggestions.map(key => <button type="button" key={key} onClick={() => update({ key, size: "Quart" })}>
        {dishes.get(key).dish}
      </button>)}
    </div>}
    {row.notes?.filter(note => !extras.some(extra => extra.name === note)).map(note =>
      <button type="button" className="scan-note" key={note} aria-label={`Remove ${note} from ${label}`}
        onClick={() => update({ notes: row.notes.filter(entry => entry !== note) })}>
        {note} ×
      </button>)}
    {choices[0]?.size && <div className="scan-sizes">
      {choices.map(item => <button key={item.id} type="button" aria-pressed={row.size === item.size}
        onClick={() => update({ size: item.size })}>{item.size} · {formatCurrency(item.price)}</button>)}
    </div>}
  </>;
  return <div className="scan-row">
    {item ? <OrderAddOns item={item} options={extras} onChange={changes => {
      if (changes.extras) {
        const notes = (row.notes || []).filter(note => !extras.some(extra => extra.name === note));
        update({ notes: [...notes, ...changes.extras.map(extra => extra.name)] });
      } else update(changes);
    }}>{editor}</OrderAddOns> : editor}
  </div>;
}

export default function ScanOrder({ file, items, onSave, onClose }) {
  const [ticket, setTicket] = useState(null);
  const [corners, setCorners] = useState(initialCorners);
  const [count, setCount] = useState(null);
  const [rows, setRows] = useState([]);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [readName, setReadName] = useState(true);
  const editedName = useRef(false);
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const worker = useRef(null);
  const request = useRef(null);
  const [fallback, setFallback] = useState(false);
  const body = useRef(null);
  const menu = useMemo(() => scanMenu(items), [items]);
  const extras = useMemo(() => availableExtras(items), [items]);
  const dishes = useMemo(() => new Map(menu.slice().sort((a, b) => a.dish.localeCompare(b.dish))
    .map(item => [item.key, item])), [menu]);
  const image = useMemo(() => ticket && straighten(ticket.pixels, corners), [ticket, corners]);
  const bounds = ticket && readName ? nameBounds(ticket.pixels, corners) : null;
  const breaks = useMemo(() => image ? lineBreaks(image) : [], [image]);
  const lineCount = count || breaks.length + 1;
  const order = scannedOrder(rows, menu, extras);
  const total = order && calculateTotals(order.items, order.taxRate);
  const remaining = rows.filter(row => !scannedOrder([row], menu, extras)).length;

  useEffect(() => {
    let active = true;
    loadTicket(file).then(value => { if (active) setTicket(value); })
      .catch(() => { if (active) setError("Couldn’t open this photo. Try a new picture."); });
    return () => {
      active = false;
      request.current?.abort();
      worker.current?.terminate();
    };
  }, [file]);

  async function scan() {
    if (reading) return;
    setError("");
    setReading(true);
    setFallback(false);
    body.current.scrollTop = 0;
    const controller = new AbortController();
    request.current = controller;
    try {
      const { rows: result, name: customer } = await readVisionTicket(image, dishes, controller.signal, cropName(ticket.pixels, bounds));
      if (controller.signal.aborted) return;
      if (!editedName.current) setName(customer);
      // Notes can span several handwritten lines. Show the full crop when the lines don't align.
      const aligned = breaks.length + 1 === result.length && !result.some(row => row.notes.length);
      const lines = aligned ? ticketLines(image, result.length, breaks) : [];
      setRows(result.map((row, index) => ({ ...row, preview: lines[index]?.preview })));
      setReading(false);
    } catch {
      if (controller.signal.aborted) return;
      setFallback(true);
      readLocally();
    }
  }

  function readLocally() {
    const lines = ticketLines(image, lineCount, breaks);
    setRows(lines.map(({ preview }) => ({ preview, quantity: "", key: "", size: "", suggestions: [] })));
    const stop = () => {
      worker.current?.terminate();
      setReading(false);
    };
    const failed = () => {
      stop();
      setError("The reader couldn’t load. Choose dishes from the menu below.");
    };
    try {
      worker.current = new Worker("/scan-worker.js", { type: "module" });
      worker.current.onerror = failed;
      worker.current.onmessage = ({ data }) => {
        if (data.error) return failed();
        const match = matchLine(data.text, menu, data.count, data.dish);
        setRows(previous => previous.map((row, index) => index === data.index
          ? { ...row, ...match, modifier: /^[-–—•]/.test(data.text.trim()) && (match.notes.length > 0 || match.riceSide) }
          : row));
        if (data.index === lineCount - 1) {
          setRows(previous => previous.reduce((grouped, row) => {
            const prior = grouped[grouped.length - 1];
            if (prior && row.modifier) {
              grouped[grouped.length - 1] = { ...prior, riceSide: row.riceSide || prior.riceSide,
                notes: [...new Set([...prior.notes, ...row.notes])] };
            } else grouped.push(row);
            return grouped;
          }, []));
        }
        if (data.index === lineCount - 1) stop();
      };
      worker.current.postMessage(lines.map(({ line }) => line));
    } catch {
      failed();
    }
  }

  async function save() {
    if (saving || !order) return;
    setSaving(true);
    setError("");
    try {
      await onSave({ ...order, name, phone });
    } catch (err) {
      setError(err.message || "Couldn’t save. Check your connection and try again.");
      setSaving(false);
    }
  }

  return <section className="scan-screen" role="dialog" aria-modal="true" aria-label="Scan order">
    <header className="history-header">
      <h1>{rows.length ? "Review order" : "Scan order"}</h1>
      <button type="button" disabled={saving} onClick={onClose}>Cancel</button>
    </header>
    <div className="scan-body" ref={body}>
      {error && !rows.length && <p role="alert" className="storage-error">{error}</p>}
      {!rows.length && ticket && !reading && <>
        <p>Frame the dishes in green. The blue box covers the name. OpenAI reads the selected areas.</p>
        <TicketFrame ticket={ticket} corners={corners} setCorners={setCorners} bounds={bounds} />
        <label className="scan-name-toggle">
          <input type="checkbox" checked={readName} onChange={event => setReadName(event.target.checked)} />
          Read customer name
        </label>
        <div className="scan-count">
          <strong>{lineCount} {lineCount === 1 ? "line" : "lines"}</strong>
          <button type="button" disabled={lineCount <= 1} aria-label="Fewer lines" onClick={() => setCount(lineCount - 1)}>−</button>
          <button type="button" disabled={lineCount >= 30} aria-label="More lines" onClick={() => setCount(lineCount + 1)}>+</button>
        </div>
      </>}
      {reading && <p role="status">{fallback
        ? `Using the on-device reader… ${rows.filter(row => row.suggestions.length).length} of ${lineCount} lines. First use downloads about 75 MB.`
        : "Reading the whole ticket…"}</p>}
      {rows.length > 0 && !reading && <fieldset disabled={saving}>
        <p>{fallback ? "On-device scan. " : ""}Tap a dish to change it.</p>
        {!fallback && !rows[0]?.preview && <details className="scan-photo">
          <summary>View ticket</summary>
          <img className="scan-preview" alt="Handwritten order" src={ticketLines(image, 1, [])[0].preview} />
        </details>}
        <div className="customer-fields">
          <label><span>Customer name</span><input maxLength={120} value={name} placeholder="Optional" onChange={e => {
            editedName.current = true;
            setName(e.target.value);
          }} /></label>
          <label><span>Phone number</span><input type="tel" maxLength={40} value={phone} placeholder="Optional" onChange={e => setPhone(e.target.value)} /></label>
        </div>
        {rows.map((row, index) => <ScanRow key={row.preview + index} row={row} index={index} menu={menu} dishes={dishes} extras={extras}
          update={changes => setRows(rows.map(entry => entry === row ? { ...row, ...changes } : entry))}
          remove={() => setRows(rows.filter(entry => entry !== row))} />)}
        <button type="button" onClick={() => { setRows([]); setError(""); }}>Adjust frame or line count</button>
      </fieldset>}
    </div>
    <footer className="scan-actions">
      {error && rows.length > 0 && <div role="alert" className="storage-error">{error}</div>}
      {total && <strong>Total with tax {formatCurrency(total.total)}</strong>}
      {!reading && remaining > 0 && <span>{remaining} {remaining === 1 ? "line needs" : "lines need"} a dish, quantity or size</span>}
      {rows.length ? <button type="button" disabled={!order || reading || saving} onClick={save}>
        {saving ? "Saving to shared history…" : error && order ? "Retry save" : "Confirm & save"}
      </button> : <button type="button" disabled={!ticket || reading} onClick={scan}>Read ticket</button>}
    </footer>
  </section>;
}
