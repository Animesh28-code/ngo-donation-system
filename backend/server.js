const { connect, User, reconcile } = require("./store");
const { appFor } = require("./app");
const bcrypt = require("bcryptjs");
async function start(env) {
  const mode = env.PAYMENT_MODE || "demo";
  const app = appFor({
    mode,
    token: env.JWT_SECRET,
    merchant: env.PAYHERE_MERCHANT_ID,
    secret: env.PAYHERE_MERCHANT_SECRET,
    origin: env.PUBLIC_ORIGIN,
  });
  await connect(env.MONGO_URI);
  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
    if (
      env.ADMIN_PASSWORD.length < 12 ||
      Buffer.byteLength(env.ADMIN_PASSWORD) > 72
    )
      throw Error("Check admin password length");
    const email = env.ADMIN_EMAIL.toLowerCase();
    if (!(await User.exists({ email })))
      await User.create({
        name: "Operations",
        role: "ADMIN",
        email,
        hash: await bcrypt.hash(env.ADMIN_PASSWORD, 12),
      });
    else if (!(await User.exists({ email, role: "ADMIN" })))
      throw Error("Admin email belongs to a donor");
  }
  let delay = 60000;
  async function tick() {
    try {
      await reconcile(mode);
      delay = 60000;
    } catch (e) {
      console.error("Review scan failed", e.name);
      delay = Math.min(delay * 2, 900000);
    }
    setTimeout(tick, delay).unref();
  }
  tick();
  return app.listen(Number(env.PORT || 5000), env.HOST || "127.0.0.1", () =>
    console.log("Kindledger on port", env.PORT || 5000, mode),
  );
}
module.exports = start;
if (require.main === module)
  start(process.env).catch((e) => {
    console.error("Startup failed. Check replica set and environment.", e.name);
    process.exit(1);
  });
