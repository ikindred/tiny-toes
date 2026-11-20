// Fails if anything on the layout harness pages overflows the viewport at phone widths. It starts `next dev`
// (or uses BASE_URL), drives headless Chrome over the DevTools protocol, and measures real layout.
//   npm run check:overflow            (set CHROME_PATH if Chrome isn't in the usual macOS place)
import { spawn } from "node:child_process";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const WIDTHS = [320, 360, 390, 430];
const VIEWS = (process.env.VIEWS ?? "today,quick,health,calendar,growth,diary").split(",");
const PORT = 3123;
const CDP_PORT = 9333;
const BASE = process.env.BASE_URL ?? `http://127.0.0.1:${PORT}`;
const CHROME = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs in the page: everything that overflows, plus the margin and nav-clearance checks. */
function measure() {
  const vw = document.documentElement.clientWidth;
  const problems = [];
  const describe = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 4).join(".") : ""}`;
  const clipped = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return true;
    }
    return false;
  };
  if (document.documentElement.scrollWidth > vw) problems.push(`page scrolls sideways: scrollWidth ${document.documentElement.scrollWidth} > ${vw}`);
  for (const el of document.body.querySelectorAll("*")) {
    if (el.closest("dialog") || el.classList.contains("sr-only")) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if ((r.right > vw + 0.5 || r.left < -0.5) && !clipped(el)) {
      problems.push(`${describe(el)} spans ${Math.round(r.left)}..${Math.round(r.right)} (viewport ${vw})`);
    }
  }
  const main = document.querySelector("main");
  for (const child of main?.children ?? []) {
    const r = child.getBoundingClientRect();
    const left = Math.round(r.left), right = Math.round(vw - r.right);
    if (Math.abs(left - right) > 1) problems.push(`uneven margins on ${describe(child)}: left ${left}px, right ${right}px`);
  }
  const nav = document.querySelector('nav[aria-label="Main"]');
  const pill = nav?.querySelector("ul");
  const wrapper = main?.parentElement?.parentElement;
  if (nav && pill && wrapper && getComputedStyle(nav).display !== "none") {
    window.scrollTo(0, document.body.scrollHeight);
    const last = main.lastElementChild.getBoundingClientRect();
    const pillTop = pill.getBoundingClientRect().top;
    if (last.bottom > pillTop) problems.push(`the nav covers the last item: it ends at ${Math.round(last.bottom)}px, the nav starts at ${Math.round(pillTop)}px`);
    const padding = parseFloat(getComputedStyle(wrapper).paddingBottom);
    if (padding < nav.getBoundingClientRect().height) problems.push(`page bottom padding ${padding}px is less than the nav height ${nav.getBoundingClientRect().height}px`);
  }
  return problems;
}

/** Runs in the page after a tile is tapped: measures the open log dialog. */
function measureDialog(expectedOrder, hasInfo) {
  const dialog = document.querySelector("dialog[open]");
  if (!dialog) {
    const overlay = null;
    return [`the dialog did not open (dialog elements: ${document.querySelectorAll("dialog").length}${overlay ? `, error overlay: ${overlay}` : ""})`];
  }
  const problems = [];
  const vh = window.innerHeight;
  const rect = dialog.getBoundingClientRect();
  const form = dialog.querySelector("form");
  const sheet = form.getBoundingClientRect();
  if (sheet.bottom > vh + 0.5 || sheet.top < -0.5) problems.push(`the sheet spans ${Math.round(sheet.top)}..${Math.round(sheet.bottom)} (viewport height ${vh})`);
  if (sheet.height > vh * 0.93) problems.push(`the sheet is ${Math.round(sheet.height)}px tall in a ${vh}px viewport`);
  const header = dialog.querySelector("h2").parentElement;
  const body = form.children[1];
  const first = body.firstElementChild;
  const gap = Math.round(first.getBoundingClientRect().top - header.getBoundingClientRect().bottom);
  if (gap > 24) problems.push(`dead space under the header: ${gap}px before the first field`);
  const save = [...form.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith("Save"));
  const cancel = [...form.querySelectorAll("button")].find((b) => b.textContent.trim() === "Cancel");
  if (!save || save.getBoundingClientRect().bottom > vh + 0.5) problems.push("Save is not visible inside the viewport");
  if (!cancel || cancel.getBoundingClientRect().bottom > vh + 0.5) problems.push("Cancel is not visible inside the viewport");
  const info = dialog.querySelector('button[aria-label="Milk safety help"]');
  if (hasInfo) {
    const title = dialog.querySelector("h2").getBoundingClientRect();
    const i = info?.getBoundingClientRect();
    if (!i) problems.push("the (i) button is missing");
    else {
      if (Math.abs((i.top + i.height / 2) - (title.top + title.height / 2)) > 8) problems.push("the (i) button is not on the title line");
      if (rect.width - (i.right - rect.left) > 40 && Math.abs(i.right - sheet.right) > 30) problems.push("the (i) button is not right-aligned");
    }
  } else if (info) problems.push("an (i) button is shown for a dialog that has none");
  const text = dialog.innerText;
  let at = -1;
  for (const label of expectedOrder) {
    const next = text.indexOf(label, at + 1);
    if (next < 0) { problems.push(`missing "${label}"`); break; }
    if (next < at) problems.push(`"${label}" is out of order`);
    at = next;
  }
  for (const el of dialog.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    if ((r.width || r.height) && (r.right > sheet.right + 0.5 || r.left < sheet.left - 0.5) && !el.closest("details") && !el.classList.contains("sr-only")) {
      problems.push(`${el.tagName.toLowerCase()} sticks out of the sheet horizontally`); break;
    }
  }
  return { problems, gap };
}

async function waitFor(url, ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ }
    await sleep(500);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const children = [];
const stop = () => children.forEach((c) => { try { c.kill("SIGTERM"); } catch { /* already gone */ } });
process.on("exit", stop);

if (!process.env.BASE_URL) {
  children.push(spawn("npx", ["next", "dev", "-p", String(PORT)], { stdio: "ignore" }));
}
await waitFor(`${BASE}/dev/overflow?view=today`, 120_000);

if (!existsSync(CHROME)) throw new Error(`Chrome not found at ${CHROME}. Set CHROME_PATH.`);
children.push(spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "overflow-"))}`,
  "--no-first-run", "--disable-gpu", "about:blank",
], { stdio: "ignore" }));
await waitFor(`http://127.0.0.1:${CDP_PORT}/json/version`, 20_000);

const target = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: "PUT" })).json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let nextId = 0;
const pending = new Map();
const listeners = [];
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  if (message.id && pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); }
  else listeners.forEach((l) => l(message));
};
const send = (method, params = {}) => new Promise((resolve) => {
  const id = ++nextId;
  pending.set(id, resolve);
  socket.send(JSON.stringify({ id, method, params }));
});
const loaded = () => new Promise((resolve) => { const l = (m) => { if (m.method === "Page.loadEventFired") { listeners.splice(listeners.indexOf(l), 1); resolve(); } }; listeners.push(l); });

await send("Page.enable");
await send("Runtime.enable");
if (process.env.DEBUG_PAGE) listeners.push((m) => {
  if (m.method === "Runtime.exceptionThrown") console.log("  page error:", m.params.exceptionDetails.exception?.description?.slice(0, 400) ?? m.params.exceptionDetails.text);
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") console.log("  console.error:", m.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 400));
});
let failures = 0;
for (const view of VIEWS) {
  for (const width of WIDTHS) {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 2, mobile: true });
    const done = loaded();
    await send("Page.navigate", { url: `${BASE}/dev/overflow?view=${view}` });
    await done;
    await sleep(2500); // hydration and web fonts
    const result = await send("Runtime.evaluate", { expression: `(${measure.toString()})()`, returnByValue: true });
    const problems = [...new Set(result.result?.result?.value ?? [`could not measure: ${JSON.stringify(result.result?.exceptionDetails ?? result)}`])];
    console.log(`${problems.length ? "FAIL" : "ok  "} ${view} @ ${width}px${problems.length ? "\n  - " + problems.slice(0, 12).join("\n  - ") : ""}`);
    failures += problems.length ? 1 : 0;
  }
}
// Dialogs: tap each tile and measure the sheet at phone sizes, including a short (keyboard-open) viewport.
const DIALOGS = [
  { tile: "Pee", order: ["Time", "Note", "Changed diaper"], info: false },
  { tile: "Poop", order: ["Time", "Note", "Changed diaper"], info: false },
  { tile: "Wake up", order: ["Woke up at"], info: false },
  { tile: "Feed", order: ["Time", "Note", "Milk used", "Add photos"], info: false },
  { tile: "Milk", order: ["Milk", "Kept in", "Time pumped", "Note", "Add photos", "Based on CDC"], info: true },
];
// Opt-in (CHECK_DIALOGS=1): still experimental, tapping a tile in headless Chrome did not open the dialog in my runs.
for (const { tile, order, info } of process.env.CHECK_DIALOGS ? DIALOGS : []) {
  for (const [width, height] of [[320, 800], [390, 800], [390, 420], [430, 800]]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: true });
    const done = loaded();
    await send("Page.navigate", { url: `${BASE}/dev/overflow?view=today` });
    await done;
    // The tile only responds once React has hydrated it (the first dev-server load can take a while).
    await send("Runtime.evaluate", { awaitPromise: true, expression: `new Promise((resolve) => { const start = Date.now(); const tick = () => { const b = document.querySelector("main button[aria-haspopup=dialog]"); if ((b && Object.keys(b).some((k) => k.startsWith("__reactProps"))) || Date.now() - start > 30000) resolve(); else setTimeout(tick, 200); }; tick(); })` });
    const clicked = await send("Runtime.evaluate", { expression: `(() => { const b = [...document.querySelectorAll("main button[aria-haspopup=dialog]")].find((x) => x.textContent.trim().startsWith(${JSON.stringify(tile)})); b?.click(); return b ? "clicked" : "no tile found: " + [...document.querySelectorAll("main button")].map((x) => x.textContent.trim().slice(0, 12)).join("|"); })()`, returnByValue: true });
    if (clicked.result?.result?.value !== "clicked") console.log("  ", clicked.result?.result?.value ?? JSON.stringify(clicked.result));
    await sleep(700);
    const result = await send("Runtime.evaluate", { expression: `(${measureDialog.toString()})(${JSON.stringify(order)}, ${info})`, returnByValue: true });
    const value = result.result?.result?.value;
    const problems = Array.isArray(value) ? value : value?.problems ?? [`could not measure: ${JSON.stringify(result.result?.exceptionDetails ?? result)}`];
    console.log(`${problems.length ? "FAIL" : "ok  "} ${tile} dialog @ ${width}x${height}${value?.gap !== undefined ? ` (gap under header ${value.gap}px)` : ""}${problems.length ? "\n  - " + problems.join("\n  - ") : ""}`);
    failures += problems.length ? 1 : 0;
  }
}
socket.close();
stop();
process.exit(failures ? 1 : 0);
