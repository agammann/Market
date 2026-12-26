import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { createApp } from "../server/app.mjs";

const toolsDir = process.env.MARKET_PLAYWRIGHT_DIR;
if (!toolsDir) throw new Error("MARKET_PLAYWRIGHT_DIR is required");
const require = createRequire(path.join(toolsDir, "package.json"));
const { chromium } = require("playwright");
const dataDir = await mkdtemp(path.join(tmpdir(), "market-route-smoke-"));
const port = 18321;
const base = `http://127.0.0.1:${port}`;
let instance, server, browser;
try {
  instance = createApp({ dataDir, origins: [base] });
  server = await new Promise((resolve, reject) => {
    const candidate = instance.app.listen(port, "127.0.0.1", () => resolve(candidate));
    candidate.once("error", reject);
  });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Marketplace", exact: true }).waitFor();
  await page.getByRole("heading", { name: "No listings yet", exact: true }).waitFor();
  const openDemo = page.getByRole("button", { name: "Open offline demo" });
  const demo = page.getByRole("dialog", { name: /Offline demo/ });
  const requests = [];
  const recordRequest = (request) => requests.push(request.method());
  page.on("request", recordRequest);
  await page.context().setOffline(true);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await page.getByText(/Tidepool Atlas/).count(), 0);
    await openDemo.click();
    await demo.getByText(/fictional/).waitFor();
    assert.equal(await demo.locator("a, form, input").count(), 0);
    assert.equal(await demo.getByRole("button").count(), 1);
    await demo.getByText(/Tidepool Atlas/).click();
    await demo.getByText(/4 MB PDF with a printable observation sheet/).waitFor();
    await demo.getByText(/Harbor Sketches/).click();
    await demo.getByText(/stitched by hand, 10 × 15 cm/).waitFor();
    await demo.getByText(/Shoreline Journal/).click();
    await demo.getByText(/A4 and US Letter sizes/).waitFor();
    assert.ok(await demo.evaluate((node) => node.scrollWidth <= node.clientWidth));
    if (width === 1280) await page.keyboard.press("Escape");
    else await demo.getByRole("button", { name: "Close demo" }).click();
    // Closing hides the dialog from role queries before React unmounts it.
    await page.locator("dialog.offline-catalog").waitFor({ state: "detached" });
    assert.ok(await openDemo.evaluate((node) => document.activeElement === node));
    await page.getByText("0 listings", { exact: true }).waitFor();
  }
  await page.context().setOffline(false);
  page.off("request", recordRequest);
  assert.deepEqual(requests, []);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole("link", { name: "Privacy and payments", exact: true }).click();
  await page.waitForURL("**/privacy");
  await page.getByRole("heading", { name: "Privacy and payments", exact: true }).waitFor();

  // Direct navigation and refresh exercise the server SPA fallback, not only client routing.
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Privacy and payments", exact: true }).waitFor();
  await page.goto(base + "/sell/new", { waitUntil: "networkidle" });
  await page.waitForURL("**/login");
  await page.getByRole("heading", { name: "Welcome back", exact: true }).waitFor();
  await page.goto(base + "/not-a-market-route", { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Page not found", exact: true }).waitFor();
  await page.getByRole("link", { name: "Browse the marketplace", exact: true }).click();
  await page.waitForURL(base + "/");
  await page.getByRole("heading", { name: "Marketplace", exact: true }).waitFor();
  // A filtered page can be empty while earlier pages still have matches.
  instance.db.exec(`
    INSERT INTO users(id,username,password,created_at) VALUES ('press','Paper Press','',1);
    INSERT INTO listings(id,seller_id,title,description,kind,category,price,currency,stock,status,created_at,updated_at)
    VALUES ('atlas','press','Tidepool Atlas','Guide','digital','Books & zines','100','BTC',1,'active',1,1);
  `);
  const filtered = base + "/?q=Atlas&kind=digital&sort=oldest";
  const previous = page.getByRole("button", { name: "Previous" });
  const next = page.getByRole("button", { name: "Next" });
  const atlas = page.getByRole("link", { name: "Tidepool Atlas" });
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(filtered + "&page=1", { waitUntil: "networkidle" });
    assert.equal(await page.getByText("No matching listings").count(), 0);
    assert.ok(await page.getByText("1 listing", { exact: true }).isVisible());
    assert.ok(await previous.isEnabled());
    assert.ok(await next.isDisabled());
    await previous.click();
    await atlas.waitFor();
    assert.equal(page.url(), filtered + "&page=0");
    assert.ok(await previous.isDisabled());
    await page.goBack();
    await page.getByText("Page 2", { exact: true }).waitFor();
    assert.equal(page.url(), filtered + "&page=1");
    await page.goForward();
    await atlas.waitFor();
    assert.equal(page.url(), filtered + "&page=0");
  }
  if (errors.length) throw new Error("Browser errors: " + errors.join("; "));
  console.log("Browser route smoke passed with isolated synthetic data");
} finally {
  if (browser) await browser.close();
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (instance) instance.close();
  await rm(dataDir, { recursive: true, force: true });
}
