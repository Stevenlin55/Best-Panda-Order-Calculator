import { readFile } from "node:fs/promises";
import readTicket from "../netlify/functions/read-ticket.mjs";

const [photo, menuFile] = process.argv.slice(2);
if (!photo || !menuFile || !process.env.OPENAI_API_KEY) {
  throw new Error("Provide a cropped JPEG, a JSON array of menu names and OPENAI_API_KEY.");
}
const image = "data:image/jpeg;base64," + (await readFile(photo)).toString("base64");
const menu = JSON.parse(await readFile(menuFile, "utf8"));
const response = await readTicket(new Request("https://localhost/api/read-ticket", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ image, menu }),
}));
if (!response.ok) throw new Error(`Ticket reader returned HTTP ${response.status}`);
const { rows } = await response.json();
console.table(rows.map(row => ({ ...row, dish: menu[row.dish - 1] || "Review" })));
