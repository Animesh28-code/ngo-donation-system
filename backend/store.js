const mongoose = require("mongoose");
const { randomUUID } = require("node:crypto");
const { transition, fail } = require("./payments");
const schema = (fields) =>
  new mongoose.Schema(fields, { timestamps: true, versionKey: false });
const userSchema = schema({
  email: { type: String, unique: true },
  name: String,
  phone: String,
  address: String,
  city: String,
  state: String,
  pincode: String,
  cause: String,
  hash: { type: String, select: false },
  role: { type: String, enum: ["ADMIN", "USER"], default: "USER" },
});
const orderSchema = schema({
  ref: { type: String, unique: true },
  owner: String,
  key: String,
  cents: Number,
  cause: String,
  mode: String,
  status: { type: String, default: "PENDING" },
  review: { type: Boolean, default: false },
  reviewedAt: Date,
});
orderSchema.index({ owner: 1, key: 1 }, { unique: true });
orderSchema.index({ owner: 1, createdAt: -1 });
orderSchema.index({ mode: 1, status: 1, review: 1, createdAt: 1 });
const eventSchema = schema({
  ref: String,
  kind: String,
  actor: String,
  note: String,
  dedupe: String,
});
eventSchema.index({ dedupe: 1 }, { unique: true, sparse: true });
eventSchema.index({ ref: 1, createdAt: 1 });
const User = mongoose.model("LedgerUser", userSchema);
const Order = mongoose.model("LedgerOrder", orderSchema);
const Event = mongoose.model("LedgerEvent", eventSchema);
async function connect(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== "isdbgrid")
    throw Error("MongoDB replica set required for transactions");
  await Promise.all([User.init(), Order.init(), Event.init()]);
}
async function createOrder({ owner, key, cause, cents, mode }) {
  const ref = randomUUID();
  try {
    await mongoose.connection.transaction(async (session) => {
      await Order.create([{ owner, key, cause, cents, mode, ref }], {
        session,
      });
      await Event.create(
        [{ ref, kind: "CREATED", actor: owner, dedupe: ref + "/CREATED" }],
        { session },
      );
    });
  } catch (err) {
    if (err.code !== 11000) throw err;
  }
  const order = await Order.findOne({ owner, key });
  if (
    !order ||
    order.cause !== cause ||
    order.cents !== cents ||
    order.mode !== mode
  )
    fail(409, "Idempotency key already used for different input");
  return order;
}
async function settle({ ref, cents, status }, mode, owner) {
  return mongoose.connection.transaction(async (session) => {
    const order = await Order.findOne({
      ref,
      mode,
      ...(owner ? { owner } : {}),
    }).session(session);
    if (!order) fail(404, "Donation not found");
    if (order.cents !== cents) fail(422, "Amount mismatch");
    // A replay stays a no-op even after a later chargeback.
    if (await Event.exists({ dedupe: ref + "/" + status }).session(session))
      return order;
    const changed = transition(order.status, status);
    if (changed) {
      order.status = status;
      order.review = false;
      await order.save({ session });
    }
    await Event.create(
      [{ ref, kind: status, actor: mode, dedupe: ref + "/" + status }],
      { session },
    );
    return order;
  });
}
async function review(ref, actor, note) {
  return mongoose.connection.transaction(async (session) => {
    const order = await Order.findOneAndUpdate(
      { ref, status: "PENDING" },
      { $set: { review: false, reviewedAt: new Date() } },
      { new: true, session },
    );
    if (!order) fail(409, "Only pending donations can be reviewed");
    await Event.create([{ ref, kind: "REVIEWED", actor, note }], { session });
    return order;
  });
}
async function reconcile(mode, now = Date.now()) {
  const cutoff = new Date(now - 30 * 60 * 1000);
  const stale = await Order.find({
    mode,
    status: "PENDING",
    review: false,
    createdAt: { $lt: cutoff },
    $or: [{ reviewedAt: null }, { reviewedAt: { $lt: cutoff } }],
  }).limit(100);
  let count = 0;
  for (const row of stale) {
    const marked = await mongoose.connection.transaction(async (session) => {
      const match = await Order.findOneAndUpdate(
        {
          _id: row._id,
          status: "PENDING",
          review: false,
          reviewedAt: row.reviewedAt || null,
        },
        { review: true },
        { session, new: true },
      );
      if (!match) return false;
      await Event.create(
        [{ ref: row.ref, kind: "REVIEW_DUE", actor: "worker" }],
        { session },
      );
      return true;
    });
    if (marked) count++;
  }
  return count;
}
module.exports = {
  connect,
  User,
  Order,
  Event,
  createOrder,
  settle,
  review,
  reconcile,
};
