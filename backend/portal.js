const { randomUUID } = require("node:crypto");
const { NGO, Campaign, Order, User } = require("./store");
const { minor, fail } = require("./payments");
function historyFilters(q, field) {
  const where = {};
  for (const k of ["status", "campaign", "cause", "ref"])
    if (q[k]) where[k] = field(q[k]);
  if (q.review === "true") where.review = true;
  for (const [name, key] of [
    ["min", "$gte"],
    ["max", "$lte"],
  ]) {
    if (q[name]) (where.cents ??= {})[key] = minor(q[name]);
  }
  for (const [name, key] of [
    ["from", "$gte"],
    ["to", "$lt"],
  ]) {
    if (!q[name]) continue;
    const value = field(q[name]),
      date = new Date(value);
    if (
      !/^\d{4}-\d\d-\d\d$/.test(value) ||
      !Number.isFinite(+date) ||
      date.toISOString().slice(0, 10) !== value
    )
      fail(400, "Invalid date");
    if (name === "to") date.setUTCDate(date.getUTCDate() + 1);
    (where.createdAt ??= {})[key] = date;
  }
  return where;
}
function portal(app, mode, filters, field, causes) {
  const scope = { mode };
  const staff = (req, res, next) =>
    req.user.role === "ADMIN" ? next() : fail(403, "Administrator required");
  app.get("/api/ngos", async (req, res) => {
    const where =
      req.user.role === "ADMIN" ? scope : { mode, owner: req.user.id };
    res.json(await NGO.find(where).sort({ createdAt: -1 }));
  });
  app.post("/api/ngos", async (req, res) => {
    if (req.user.role === "ADMIN") fail(403, "Use a donor account to apply");
    const b = req.body || {};
    res.json(
      await NGO.create({
        mode,
        owner: req.user.id,
        name: field(b.name, 3),
        registration: field(b.registration, 3, 64).toUpperCase(),
        description: field(b.description, 10, 400),
        status: "PENDING",
      }),
    );
  });
  app.post("/api/ngos/:id/review", staff, async (req, res) => {
    const { status, note } = req.body || {};
    if (!["VERIFIED", "REJECTED"].includes(status))
      fail(400, "Choose a decision");
    const ngo = await NGO.findOneAndUpdate(
      {
        mode,
        id: req.params.id,
        status: "PENDING",
        owner: { $ne: req.user.id },
      },
      {
        status,
        note: field(note, 3, 250),
        reviewer: req.user.id,
        reviewedAt: new Date(),
      },
      { new: true },
    );
    if (!ngo) fail(409, "Application unavailable or already reviewed");
    res.json(ngo);
  });
  app.get("/api/campaigns", async (req, res) => {
    const list = await Campaign.find(scope).sort({ createdAt: -1 }).lean();
    const totals = await Order.aggregate([
      { $match: { mode, status: "SUCCESS", campaign: { $type: "string" } } },
      {
        $group: {
          _id: "$campaign",
          raised: { $sum: "$cents" },
          count: { $sum: 1 },
        },
      },
    ]);
    const map = new Map(totals.map((x) => [x._id, x]));
    res.json(
      list.map((c) => ({
        ...c,
        raised: map.get(c.id)?.raised || 0,
        count: map.get(c.id)?.count || 0,
      })),
    );
  });
  app.post("/api/campaigns", staff, async (req, res) => {
    const b = req.body || {};
    const ngo = await NGO.findOne({
      mode,
      id: field(b.ngo),
      status: "VERIFIED",
    });
    if (!ngo || !causes.includes(b.cause))
      fail(400, "Select a verified NGO and cause");
    res.json(
      await Campaign.create({
        mode,
        id: randomUUID(),
        ngo: ngo.id,
        organization: ngo.name,
        title: field(b.title, 3, 75),
        cause: b.cause,
        goal: minor(b.goal),
        active: true,
      }),
    );
  });
  app.patch("/api/campaigns/:id", staff, async (req, res) => {
    const b = req.body || {},
      updates = {};
    if (typeof b.active === "boolean") updates.active = b.active;
    if (b.title !== undefined) updates.title = field(b.title, 3, 75);
    if (b.goal !== undefined) updates.goal = minor(b.goal);
    if (!Object.keys(updates).length) fail(400, "No changes");
    const campaign = await Campaign.findOneAndUpdate(
      { mode, id: req.params.id },
      updates,
      { new: true },
    );
    if (!campaign) fail(404, "Campaign unavailable");
    res.json(campaign);
  });
  app.get("/api/analytics", async (req, res) => {
    const days = Number(req.query.days || 30);
    if (![7, 30, 90].includes(days)) fail(400, "Invalid period");
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - days + 1);
    const match = {
      ...filters(req),
      status: "SUCCESS",
      createdAt: { $gte: start },
    };
    if (req.query.cause) match.cause = field(req.query.cause);
    const [data] = await Order.aggregate([
      { $match: match },
      {
        $facet: {
          days: [
            {
              $group: {
                _id: {
                  $dateToString: { date: "$createdAt", format: "%Y-%m-%d" },
                },
                cents: { $sum: "$cents" },
                count: { $sum: 1 },
              },
            },
          ],
          causes: [
            {
              $group: {
                _id: "$cause",
                cents: { $sum: "$cents" },
                count: { $sum: 1 },
              },
            },
          ],
          donors: [{ $group: { _id: "$owner" } }, { $count: "n" }],
        },
      },
    ]);
    res.json({ ...data, donors: data.donors[0]?.n || 0 });
  });
  app.get("/api/receipt/:ref", async (req, res) => {
    const row = await Order.findOne({
      ...filters(req),
      ref: req.params.ref,
      status: "SUCCESS",
    });
    if (!row) fail(404, "Receipt unavailable");
    const donor = await User.findById(row.owner);
    res.json({
      ref: row.ref,
      cents: row.cents,
      cause: row.cause,
      donor: donor?.name,
      mode,
      createdAt: row.createdAt,
      campaignTitle: row.campaignTitle,
    });
  });
  // Send invalidations only. All data is reloaded through authenticated, scoped endpoints.
  app.get("/api/updates", (req, res) => {
    const match = { "fullDocument.mode": mode };
    if (req.user.role !== "ADMIN") match["fullDocument.owner"] = req.user.id;
    const stream = Order.watch([{ $match: match }], {
      fullDocument: "updateLookup",
    });
    res.set({ "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" });
    res.write(": ready\n\n");
    const heartbeat = setInterval(() => res.write(": ping\n\n"), 15000);
    const expiry = setTimeout(
      () => res.end(),
      Math.min(300000, Math.max(1, req.expiry - Date.now())),
    );
    stream.on("change", () => res.write("data: changed\n\n"));
    stream.on("error", () => res.end());
    res.on("close", () => {
      clearInterval(heartbeat);
      clearTimeout(expiry);
      stream.close().catch(() => {});
    });
  });
}
module.exports = { portal, historyFilters };
