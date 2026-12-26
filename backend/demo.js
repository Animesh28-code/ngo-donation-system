const { MongoMemoryReplSet } = require("mongodb-memory-server");
const { randomBytes } = require("node:crypto");
async function demo() {
  const db = await MongoMemoryReplSet.create({
    replSet: {
      count: 1,
      args: process.platform === "win32" ? [] : ["--nounixsocket"],
    },
  });
  const password = randomBytes(12).toString("hex");
  await require("./server")({
    MONGO_URI: db.getUri(),
    JWT_SECRET: randomBytes(32).toString("hex"),
    ADMIN_EMAIL: "admin@example.test",
    ADMIN_PASSWORD: password,
  });
  console.log(
    "Local demo at http://127.0.0.1:5000 • admin@example.test • temporary password",
    password,
  );
}
demo().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
