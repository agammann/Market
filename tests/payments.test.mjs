import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { createApp } from "../server/app.mjs";
import { createPayments, validateConnections } from "../server/payments.mjs";
import { amount, displayAmount } from "../server/money.mjs";
const c = {
  sellerId: "seller",
  url: "http://" + "a".repeat(56) + ".onion",
  storeId: "Store123456789",
  apiKey: "fixture-key-not-a-secret",
  assets: ["BTC", "XMR"],
};
const order = {
  id: "order1",
  seller_id: "seller",
  currency: "BTC",
  total: "100000",
  kind: "digital",
  payment_id: "Invoice12345",
  payment_connection: "",
};
function fixture(overrides = {}, methodOverride = {}) {
  const invoice = {
    id: "Invoice12345",
    storeId: c.storeId,
    currency: "BTC",
    amount: "0.001",
    metadata: { orderId: "order1" },
    status: "New",
    additionalStatus: "None",
    expirationTime: Date.now() / 1000 + 3600,
    monitoringExpiration: Date.now() / 1000 + 90000,
    ...overrides,
  };
  const calls = [];
  const payments = createPayments({
    connections: [c],
    request: async (_c, route, body) => {
      calls.push({ route, body });
      if (overrides instanceof Error) throw overrides;
      if (route.endsWith("/payment-methods"))
        return [
          {
            paymentMethodId: "BTC-CHAIN",
            destination: "fixture-only",
            totalPaid: "0",
            payments: [],
            ...methodOverride,
          },
        ];
      if (route.includes("?orderId=")) return [];
      return invoice;
    },
  });
  return { invoice, calls, payments };
}
test("Exact decimal amounts preserve satoshis and piconero", () => {
  assert.equal(amount("0.00000001", "BTC"), "1");
  assert.equal(amount("0.000000000001", "XMR"), "1");
  assert.equal(displayAmount("1000000000", "BTC"), "10");
  assert.throws(() => amount("0.000000001", "BTC"));
  assert.throws(() => amount("1", "ETH"));
  assert.throws(() => amount("1", "USDT"));
});
test("Connections reject clearnet and shared seller Monero instances", () => {
  assert.deepEqual(validateConnections([c]), [c]);
  assert.throws(() =>
    validateConnections([{ ...c, url: "https://example.com" }]),
  );
  assert.throws(() => validateConnections([c, { ...c, sellerId: "other" }]));
});
test("Invoice creation fixes exact asset, amount and no payment tolerance", async () => {
  const { payments, calls } = fixture();
  const result = await payments.create(order);
  assert.equal(result.id, "Invoice12345");
  const body = calls.find((c) => c.body).body;
  assert.equal(body.amount, "0.001");
  assert.deepEqual(body.checkout.paymentMethods, ["BTC-CHAIN"]);
  assert.equal(body.checkout.paymentTolerance, 0);
  assert.equal(body.checkout.speedPolicy, "LowSpeed");
});
test("Ambiguous creation recovers only and never blindly creates another invoice", async () => {
  const { payments, calls } = fixture();
  assert.equal(await payments.create(order, { recoverOnly: true }), null);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body, undefined);
});
test("Failed recovery lookup can retry; a lost POST response crosses the durable attempt boundary", async () => {
  let attempted = false;
  let phase = "lookup";
  const payments = createPayments({
    connections: [c],
    request: async (_c, route) => {
      if (route.includes("?orderId=")) {
        if (phase === "lookup") throw Error("Temporary lookup failure");
        return [];
      }
      assert.equal(attempted, true);
      throw Error("Lost POST response");
    },
  });
  const onAttempt = () => {
    attempted = true;
  };
  await assert.rejects(() => payments.create(order, { onAttempt }));
  assert.equal(attempted, false);
  phase = "post";
  await assert.rejects(() => payments.create(order, { onAttempt }));
  assert.equal(attempted, true);
  assert.equal(
    await payments.create(order, { recoverOnly: attempted, onAttempt }),
    null,
  );
});
test("New and Processing invoices never unlock digital fulfillment", async () => {
  assert.equal(
    (await fixture().payments.read(order)).status,
    "awaiting_payment",
  );
  assert.equal(
    (await fixture({ status: "Processing" }).payments.read(order)).status,
    "confirming",
  );
});
test("Only settled invoices unlock delivery; manual marking remains review", async () => {
  assert.equal(
    (await fixture({ status: "Settled" }).payments.read(order)).status,
    "fulfilled",
  );
  assert.equal(
    (
      await fixture({ status: "Settled" }).payments.read({
        ...order,
        kind: "physical",
      })
    ).status,
    "paid",
  );
  assert.equal(
    (
      await fixture({
        status: "Settled",
        additionalStatus: "Marked",
      }).payments.read(order)
    ).status,
    "payment_review",
  );
});
test("Mismatched invoice ID, asset, amount, store and order are rejected", async () => {
  for (const override of [
    { id: "Invoice54321", status: "Settled" },
    { currency: "XMR" },
    { amount: "0.002" },
    { storeId: "OtherStore123" },
    { metadata: { orderId: "other" } },
  ])
    await assert.rejects(() => fixture(override).payments.read(order));
});
test("Unpaid expiry releases inventory only after the monitoring window; partial payments remain review", async () => {
  const fields = {
    status: "Expired",
    monitoringExpiration: Date.now() / 1000 - 5,
  };
  assert.equal((await fixture(fields).payments.read(order)).status, "expired");
  assert.equal(
    (
      await fixture(fields, {
        totalPaid: "0.0001",
        payments: [{ id: "partial" }],
      }).payments.read(order)
    ).status,
    "payment_review",
  );
  assert.equal(
    (await fixture({ status: "Expired" }).payments.read(order)).status,
    "payment_review",
  );
});
test("Old invoices cannot be checked against a changed seller connection", async () => {
  await assert.rejects(() =>
    fixture().payments.read({
      ...order,
      payment_connection: "different-instance",
    }),
  );
});

for (const [reason, response] of [
  ["a mismatched settled invoice", { id: "Invoice54321", status: "Settled" }],
  ["an unavailable provider", Error("Private fixture connection details")],
]) {
  test(`Payment refresh returns a neutral 503 for ${reason}`, async (t) => {
    const dataDir = mkdtempSync(path.join(tmpdir(), "market-refresh-"));
    const { payments, calls } = fixture(response);
    const instance = createApp({
      dataDir,
      payments,
      origins: ["http://market.test"],
    });
    t.after(() => {
      instance.close();
      rmSync(dataDir, { recursive: true, force: true });
    });
    const api = request(instance.app);
    const post = (url) =>
      api
        .post(url)
        .set("Host", "market.test")
        .set("Origin", "http://market.test");
    const buyer = await post("/api/register")
      .send({ username: "fixture_buyer", password: "Fictional password 42!" })
      .expect(200);
    const { db } = instance;
    db.exec(`
      INSERT INTO users(id,username,password,created_at) VALUES('seller','fixture_seller','unused',0);
      INSERT INTO listings(id,seller_id,title,description,kind,category,price,currency,stock,created_at,updated_at)
        VALUES('book','seller','Book','Fixture','digital','Books & zines','100000','BTC',1,0,0);
    `);
    db.prepare(
      `
      INSERT INTO orders(id,buyer_id,seller_id,listing_id,title,kind,quantity,unit_price,shipping,total,currency,address,payment_address,payment_id,created_at,updated_at,request_key)
        VALUES(?,?,'seller','book','Book','digital',1,'100000','0','100000','BTC','','',?,0,0,'fixture-request-key')
    `,
    ).run(order.id, buyer.body.user.id, order.payment_id);

    const refresh = () =>
      post("/api/orders/" + order.id + "/refresh")
        .set("Cookie", buyer.headers["set-cookie"][0].split(";")[0])
        .set("X-CSRF-Token", buyer.body.csrf);
    for (let i = 0; i < 2; i++) {
      await refresh().expect(503, {
        error: "Payment status could not be verified.",
      });
      const saved = db
        .prepare("SELECT status, payment_id FROM orders WHERE id=?")
        .get(order.id);
      assert.equal(saved.status, "awaiting_payment");
      assert.equal(saved.payment_id, order.payment_id);
    }
    assert.deepEqual(
      calls,
      Array(2).fill({
        route: "/api/v1/invoices/" + order.payment_id,
        body: undefined,
      }),
    );
  });
}
