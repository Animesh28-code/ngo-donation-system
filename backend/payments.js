const { createHash, timingSafeEqual } = require("node:crypto");
const fail = (status, message) => {
  throw Object.assign(new Error(message), { http: status });
};
const md5 = (value) =>
  createHash("md5").update(value, "utf8").digest("hex").toUpperCase();
function minor(value) {
  if (
    typeof value !== "string" ||
    !/^(0|[1-9]\d{0,6})(\.\d{1,2})?$/.test(value)
  )
    fail(400, "Use a decimal amount with at most two fractional digits.");
  const [whole, frac = ""] = value.split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (cents < 3000 || cents > 100000000)
    fail(400, "Choose between LKR 30 and 1,000,000.");
  return cents;
}
function checkout(order, user, config) {
  const amount = (order.cents / 100).toFixed(2);
  const { merchant, secret, origin } = config;
  const [first, ...last] = user.name.split(" ");
  return {
    url: "https://sandbox.payhere.lk/pay/checkout",
    fields: {
      merchant_id: merchant,
      order_id: order.ref,
      items: order.cause,
      amount,
      currency: "LKR",
      return_url: origin + "/?order=" + order.ref,
      cancel_url: origin + "/?order=" + order.ref,
      notify_url: origin + "/api/payhere/notify",
      first_name: first,
      last_name: last.join(" ") || first,
      email: user.email,
      phone: user.phone,
      address: user.address,
      city: user.city,
      country: "Sri Lanka",
      hash: md5(merchant + order.ref + amount + "LKR" + md5(secret)),
    },
  };
}
function verify(body, config) {
  const {
    merchant_id: m,
    order_id: r,
    payhere_amount: a,
    payhere_currency: c,
    status_code: s,
    md5sig: sig,
  } = body;
  if (
    ![m, r, a, c, s, sig].every(
      (v) => typeof v === "string" && v.length > 0 && v.length < 128,
    ) ||
    m !== config.merchant ||
    !/^[0-9A-F]{32}$/.test(sig)
  )
    fail(400, "Invalid notification");
  const expected = md5(m + r + a + c + s + md5(config.secret));
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected)))
    fail(401, "Invalid signature");
  const status = new Map([
    ["2", "SUCCESS"],
    ["0", "PENDING"],
    ["-1", "CANCELLED"],
    ["-2", "FAILED"],
    ["-3", "CHARGEBACK"],
  ]).get(s);
  if (c !== "LKR" || !status) fail(422, "Unsupported currency or status");
  return { ref: r, cents: minor(a), status };
}
function transition(from, to) {
  if (from === to) return false;
  if (from === "PENDING" && ["SUCCESS", "FAILED", "CANCELLED"].includes(to))
    return true;
  if (from === "SUCCESS" && to === "CHARGEBACK") return true;
  fail(409, "Conflicting payment state. Review provider records.");
}
module.exports = { minor, checkout, verify, transition, fail };
