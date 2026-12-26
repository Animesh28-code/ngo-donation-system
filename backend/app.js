const express = require("express"),
  jwt = require("jsonwebtoken"),
  bcrypt = require("bcryptjs");
const { rateLimit } = require("express-rate-limit");
const swagger = require("swagger-ui-express");
const { randomUUID } = require("node:crypto");
const { User, Order, Event, createOrder, settle, review } = require("./store");
const { fail, minor, checkout, verify } = require("./payments");
const causes = ["Education", "Food relief", "Health", "Clean water"];
const field = (v, min = 1, max = 100) => {
  if (
    typeof v !== "string" ||
    v.trim().length < min ||
    v.length > max ||
    /[\u0000-\u001f]/.test(v)
  )
    fail(400, "Missing or invalid field");
  return v.trim();
};
const csvCell = (value) => {
  let s = String(value ?? "");
  if (/^\s*[=+@-]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
};
function appFor(config) {
  const { mode, origin, token } = config;
  if (!token || token.length < 32 || !["demo", "sandbox"].includes(mode))
    throw Error("Set a long JWT_SECRET and choose demo or sandbox");
  if (
    mode === "sandbox" &&
    (!config.merchant ||
      !config.secret ||
      !origin?.startsWith("https://") ||
      new URL(origin).origin !== origin)
  )
    throw Error(
      "Sandbox requires PayHere credentials and a public HTTPS origin",
    );
  const app = express();
  const limit = (n) =>
    rateLimit({
      windowMs: 60000,
      limit: n,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      message: { error: "Too many requests. Retry in one minute." },
    });
  app.use((req, res, next) => {
    res.set("X-Request-Id", randomUUID());
    next();
  });
  app.use(
    require("helmet")({
      strictTransportSecurity: mode === "sandbox" ? undefined : false,
      contentSecurityPolicy: {
        directives: {
          "form-action": ["'self'", "https://sandbox.payhere.lk"],
          "upgrade-insecure-requests": mode === "sandbox" ? [] : null,
        },
      },
    }),
  );
  app.use(express.json({ limit: "16kb" }));
  app.get("/health", (_, res) =>
    res.json({ ready: require("mongoose").connection.readyState === 1, mode }),
  );
  app.get("/openapi.json", (_, res) => res.json(require("./openapi")));
  app.use("/docs", swagger.serve, swagger.setup(require("./openapi")));
  app.use("/api", limit(240), (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.get("/api/config", (_, res) => res.json({ mode, causes }));
  app.use("/api/auth", limit(15));
  app.post("/api/auth/register", async (req, res) => {
    const b = req.body || {},
      email = field(b.email, 5, 254).toLowerCase();
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof b.password !== "string" ||
      b.password.length < 10 ||
      Buffer.byteLength(b.password) > 72
    )
      fail(400, "Use a valid email and a password of 10–72 bytes.");
    const profile = {
      name: field(b.name, 2),
      city: field(b.city),
      phone: field(b.phone, 7, 20),
      address: field(b.address, 3, 180),
      email,
    };
    if (!/^[+0-9 ()-]+$/.test(profile.phone))
      fail(400, "Check your phone number");
    for (const k of ["state", "pincode", "cause"])
      if (b[k]) profile[k] = field(b[k]);
    await User.create({ ...profile, hash: await bcrypt.hash(b.password, 12) });
    res.status(201).json({ registered: true });
  });
  app.post("/api/auth/login", async (req, res) => {
    const b = req.body || {},
      user = await User.findOne({
        email: field(b.email, 5, 254).toLowerCase(),
      }).select("+hash");
    if (
      typeof b.password !== "string" ||
      Buffer.byteLength(b.password) > 72 ||
      !user ||
      !(await bcrypt.compare(b.password, user.hash))
    )
      fail(401, "Invalid sign-in details");
    res.json({
      token: jwt.sign({ sub: user.id }, token, {
        expiresIn: "1h",
        issuer: "kindledger",
        audience: "portal",
      }),
    });
  });
  app.post(
    "/api/payhere/notify",
    express.urlencoded({ extended: false, limit: "8kb" }),
    async (req, res) => {
      if (mode !== "sandbox") fail(404, "Disabled");
      if (!req.is("application/x-www-form-urlencoded"))
        fail(415, "Form required");
      await settle(verify(req.body, config), mode);
      res.sendStatus(200);
    },
  );
  app.use("/api", async (req, res, next) => {
    let claims;
    try {
      claims = jwt.verify(
        (req.get("Authorization") || "").replace(/^Bearer /, ""),
        token,
        { algorithms: ["HS256"], issuer: "kindledger", audience: "portal" },
      );
    } catch {
      fail(401, "Sign in again");
    }
    req.expiry = claims.exp * 1000;
    req.user = await User.findById(claims.sub);
    if (!req.user) fail(401, "Account unavailable");
    next();
  });
  app.get("/api/me", (req, res) => res.json(req.user));
  app.post("/api/donations", limit(30), async (req, res) => {
    const key = field(req.get("Idempotency-Key"), 12, 100),
      { cause, amount } = req.body || {};
    if (!causes.includes(cause)) fail(400, "Select a cause");
    const order = await createOrder({
      owner: req.user.id,
      key,
      cause,
      campaign: req.body.campaign ? field(req.body.campaign) : undefined,
      cents: minor(amount),
      mode,
    });
    res.json({
      order,
      checkout:
        mode === "sandbox" && order.status === "PENDING"
          ? checkout(order, req.user, config)
          : null,
    });
  });
  app.post("/api/demo/:ref", async (req, res) => {
    if (mode !== "demo") fail(404, "Disabled");
    const { status } = req.body || {};
    if (!["SUCCESS", "FAILED", "CANCELLED"].includes(status))
      fail(400, "Choose a demo outcome");
    const order = await Order.findOne({
      ref: req.params.ref,
      mode,
      owner: req.user.id,
    });
    if (!order) fail(404, "Donation not found");
    res.json(
      await settle(
        { ref: order.ref, cents: order.cents, status },
        mode,
        req.user.id,
      ),
    );
  });
  const filters = (req) => ({
    mode,
    ...(req.user.role === "ADMIN" ? {} : { owner: req.user.id }),
  });
  const page = (req) =>
    Math.min(Math.max(1, parseInt(req.query.page, 10) || 1), 10000);
  const { portal, historyFilters } = require("./portal");
  portal(app, mode, filters, field, causes);
  app.get("/api/donations", async (req, res) => {
    const where = { ...filters(req), ...historyFilters(req.query, field) };
    const rows = await Order.find(where)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page(req) - 1) * 20)
      .limit(20);
    res.json({ rows, total: await Order.countDocuments(where) });
  });
  app.get("/api/stats", async (req, res) => {
    const totals = await Order.aggregate([
      { $match: filters(req) },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
          cents: { $sum: "$cents" },
        },
      },
    ]);
    res.json({
      totals,
      review: await Order.countDocuments({ ...filters(req), review: true }),
    });
  });
  app.use("/api/admin", (req, res, next) =>
    req.user.role === "ADMIN" ? next() : fail(403, "Administrator required"),
  );
  app.get("/api/admin/registrations", async (req, res) => {
    const where = { role: "USER" };
    if (req.query.q) {
      const q = field(req.query.q, 1, 60).replace(
        /[^a-z0-9 @_-]/gi,
        (c) => "\\" + c,
      );
      where.$or = ["email", "name"].map((k) => ({ [k]: new RegExp(q, "i") }));
    }
    res.json({
      rows: await User.find(where)
        .sort({ _id: -1 })
        .skip((page(req) - 1) * 20)
        .limit(20),
      total: await User.countDocuments(where),
    });
  });
  app.get("/api/admin/export", limit(4), async (req, res) => {
    const keys = [
      "name",
      "email",
      "phone",
      "address",
      "city",
      "state",
      "pincode",
      "cause",
      "createdAt",
    ];
    res.attachment("registrations.csv").type("text/csv");
    res.write(keys.join(",") + "\r\n");
    for await (const user of User.find({ role: "USER" }).cursor()) {
      if (res.destroyed) break;
      res.write(keys.map((k) => csvCell(user[k])).join(",") + "\r\n");
    }
    res.end();
  });
  app.get("/api/admin/events/:ref", async (req, res) => {
    if (!(await Order.exists({ ref: req.params.ref, mode })))
      fail(404, "Unknown order");
    res.json(await Event.find({ ref: req.params.ref }).sort({ createdAt: 1 }));
  });
  app.post("/api/admin/review/:ref", async (req, res) => {
    if (!(await Order.exists({ ref: req.params.ref, mode })))
      fail(404, "Unknown order");
    res.json(
      await review(req.params.ref, req.user.id, field(req.body?.note, 3, 250)),
    );
  });
  app.use("/api", (_, res) => res.sendStatus(404));
  app.use(
    express.static(require("node:path").join(__dirname, "../frontend/dist")),
  );
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const code =
      err.http ||
      (err.code === 11000
        ? 409
        : err.status === 413
          ? 413
          : err.status === 400
            ? 400
            : 500);
    if (code === 500) console.error(res.get("X-Request-Id"), err.name);
    res.status(code).json({
      error: err.http
        ? err.message
        : code === 409
          ? "Record already exists"
          : code === 500
            ? "Unexpected server error"
            : "Invalid request",
      requestId: res.get("X-Request-Id"),
    });
  });
  return app;
}
module.exports = { appFor, csvCell };
