const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createHash, randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const { appFor, csvCell } = require("../backend/app");
const { connect, User, Event, Order, reconcile } = require("../backend/store");
const { minor, transition } = require("../backend/payments");
const cfg = {
  mode: "sandbox",
  origin: "https://example.test",
  merchant: "12345",
  secret: randomUUID(),
  token: randomUUID(),
};
const api = request(appFor(cfg)),
  demo = request(appFor({ ...cfg, mode: "demo" }));
const user = {
  name: "Test donor",
  phone: "0770000000",
  address: "123 Street",
  city: "Colombo",
  email: "donor@example.test",
  password: randomUUID(),
  role: "ADMIN",
};
let db, auth, other, admin;
before(async () => {
  db = await MongoMemoryReplSet.create({
    replSet: {
      count: 1,
      args: process.platform === "win32" ? [] : ["--nounixsocket"],
    },
  });
  await connect(db.getUri());
  async function register(email) {
    await api
      .post("/api/auth/register")
      .send({ ...user, email })
      .expect(201);
    return (
      "Bearer " +
      (
        await api
          .post("/api/auth/login")
          .send({ ...user, email })
          .expect(200)
      ).body.token
    );
  }
  auth = await register(user.email);
  other = await register("second@example.test");
  admin = await register("admin@example.test");
  await User.updateOne({ email: "admin@example.test" }, { role: "ADMIN" });
});
after(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
const create = (key = randomUUID(), amount = "50.00", client = api) =>
  client
    .post("/api/donations")
    .set("Authorization", auth)
    .set("Idempotency-Key", key)
    .send({ amount, cause: "Education" });
const hash = (v) => createHash("md5").update(v).digest("hex").toUpperCase();
function notify(
  ref,
  status = "2",
  money = "50.00",
  currency = "LKR",
  secret = cfg.secret,
) {
  return api
    .post("/api/payhere/notify")
    .type("form")
    .send({
      merchant_id: cfg.merchant,
      order_id: ref,
      payhere_amount: money,
      payhere_currency: currency,
      status_code: status,
      md5sig: hash(
        cfg.merchant + ref + money + currency + status + hash(secret),
      ),
    });
}
test("strict integer minor units", () => {
  assert.equal(minor("30.01"), 3001);
  for (const bad of ["29.99", "30.001", "1e5", -1, "1000001", "0", null])
    assert.throws(() => minor(bad));
});
test("registration cannot self-assign admin or expose hashes", async () => {
  const { body } = await api
    .get("/api/me")
    .set("Authorization", auth)
    .expect(200);
  assert.equal(body.role, "USER");
  assert.equal(body.hash, undefined);
  await api.get("/api/admin/export").set("Authorization", auth).expect(403);
  await api.get("/api/donations").expect(401);
});
test("concurrent checkout retries create one order and one audit event", async () => {
  const key = randomUUID();
  const results = await Promise.all(
    Array.from({ length: 4 }, () => create(key)),
  );
  assert.deepEqual(
    results.map((x) => x.status),
    [200, 200, 200, 200],
  );
  assert.equal(new Set(results.map((x) => x.body.order.ref)).size, 1);
  assert.equal(await Order.countDocuments({ key }), 1);
  assert.equal(
    await Event.countDocuments({ ref: results[0].body.order.ref }),
    1,
  );
  await create(key, "60").expect(409);
});
test("invalid signature, amount, currency and status do not settle", async () => {
  const { ref } = (await create()).body.order;
  await notify(ref, "2", "50.00", "LKR", "wrong").expect(401);
  await notify(ref, "2", "60.00").expect(422);
  await notify(ref, "2", "50.00", "USD").expect(422);
  await notify(ref, "7").expect(422);
  assert.equal((await Order.findOne({ ref })).status, "PENDING");
});
test("concurrent delivery, chargeback and replay leave one success event", async () => {
  const { ref } = (await create()).body.order;
  await Promise.all([notify(ref).expect(200), notify(ref).expect(200)]);
  await notify(ref, "-2").expect(409);
  await notify(ref, "-3").expect(200);
  await notify(ref).expect(200);
  assert.equal((await Order.findOne({ ref })).status, "CHARGEBACK");
  assert.equal(await Event.countDocuments({ ref, kind: "SUCCESS" }), 1);
});
test("late success after cancellation is blocked", async () => {
  const { ref } = (await create()).body.order;
  await notify(ref, "-1").expect(200);
  await notify(ref).expect(409);
  assert.throws(() => transition("FAILED", "SUCCESS"));
});
test("sandbox disables demo, demo enforces ownership", async () => {
  const { ref } = (await create(randomUUID(), "40", demo)).body.order;
  const finish = (client, bearer) =>
    client
      .post("/api/demo/" + ref)
      .set("Authorization", bearer)
      .send({ status: "FAILED" });
  await finish(api, auth).expect(404);
  await finish(demo, other).expect(404);
  await finish(demo, auth).expect(200);
  assert.equal(
    (await api.get("/api/donations?ref=" + ref).set("Authorization", auth)).body
      .total,
    0,
  );
});
test("review worker and staff cannot manufacture success", async () => {
  const { ref } = (await create()).body.order;
  await reconcile(cfg.mode, Date.now() + 3600000);
  assert.equal((await Order.findOne({ ref })).review, true);
  const note = await api
    .post("/api/admin/review/" + ref)
    .set("Authorization", admin)
    .send({ note: "Checked sandbox" })
    .expect(200);
  assert.equal(note.body.status, "PENDING");
  assert.equal(note.body.review, false);
});
test("rolled-back audit insert leaves original order untouched", async (t) => {
  const { ref } = (await create()).body.order;
  const stub = t.mock.method(Event, "create", async () => {
    throw new Error("forced write failure");
  });
  await notify(ref).expect(500);
  stub.mock.restore();
  assert.equal((await Order.findOne({ ref })).status, "PENDING");
  await notify(ref).expect(200);
});
test("CSV handles formula prefixes and quotes", async () => {
  assert.equal(csvCell("=1+1"), '"\'=1+1"');
  assert.equal(csvCell('a"b'), '"a""b"');
  await api.get("/api/admin/export").set("Authorization", admin).expect(200);
});
test("auth limiter rejects excess requests", async () => {
  for (let i = 0; i < 10; i++)
    await api.post("/api/auth/login").send({ email: "nobody@example.test" });
  await api.post("/api/auth/login").send({}).expect(429);
});
test("NGO review gates creation, progress counts settled gifts and receipts are scoped", async () => {
  const call = (method, url, who = auth) =>
    demo[method]("/api/" + url).set("Authorization", who);
  const { body: ngo } = await call("post", "ngos")
    .send({
      name: "Reading club",
      registration: "abc-20",
      description: "Local reading support",
    })
    .expect(200);
  const review = "ngos/" + ngo.id + "/review",
    decision = { status: "VERIFIED", note: "Registry checked" };
  const draft = {
    ngo: ngo.id,
    title: "New books",
    goal: "500",
    cause: "Education",
  };
  await call("post", review).send(decision).expect(403);
  await call("post", "campaigns", admin).send(draft).expect(400);
  await call("post", review, admin).send(decision).expect(200);
  await call("post", review, admin).send(decision).expect(409);
  await call("post", "campaigns").send(draft).expect(403);
  const { body: c } = await call("post", "campaigns", admin)
    .send(draft)
    .expect(200);
  const key = randomUUID();
  const give = (id = key, campaign = c.id) =>
    call("post", "donations")
      .set("Idempotency-Key", id)
      .send({ campaign, amount: "50", cause: c.cause });
  const {
    body: { order },
  } = await give().expect(200);
  await give(key, "other").expect(409);
  const raised = async () =>
    (await call("get", "campaigns")).body.find((x) => x.id === c.id).raised;
  assert.equal(await raised(), 0);
  await call("get", "receipt/" + order.ref).expect(404);
  await call("post", "demo/" + order.ref)
    .send({ status: "SUCCESS" })
    .expect(200);
  await call("get", "receipt/" + order.ref, other).expect(404);
  await call("get", "receipt/" + order.ref).expect(200);
  assert.equal(await raised(), 5000);
  assert.equal(
    (await call("get", "donations?campaign=" + c.id + "&min=51")).body.total,
    0,
  );
  assert.equal(
    (await call("get", "donations?campaign=" + c.id + "&max=50")).body.total,
    1,
  );
  assert.ok((await call("get", "analytics?days=7")).body.donors >= 1);
  await call("patch", "campaigns/" + c.id, admin)
    .send({ active: false })
    .expect(200);
  await give(randomUUID()).expect(409);
  assert.equal((await give()).body.order.ref, order.ref);
});
test("analytics and history reject invalid ranges and require authentication", async () => {
  await api.get("/api/analytics").expect(401);
  await api
    .get("/api/donations?from=2026-02-30")
    .set("Authorization", auth)
    .expect(400);
  await api
    .get("/api/analytics?days=999")
    .set("Authorization", auth)
    .expect(400);
});
