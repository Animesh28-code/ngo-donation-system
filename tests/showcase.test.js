const { test } = require("node:test");
const assert = require("node:assert/strict");
test("showcase role changes share simulated outcomes but visitors are isolated", async () => {
  const { createShowcase } = await import("../frontend/src/showcase.js");
  const demo = createShowcase();
  const call = (url, body, role = "ADMIN") => demo(url, body, null, null, role);
  const apply = {
    name: "Demo Trust",
    description: "Classroom furniture",
    registration: "TEST-FOUR",
  };
  await call("ngos", apply, "USER");
  const ngo = (await call("ngos"))[0];
  await call("ngos/" + ngo.id + "/review", {
    status: "VERIFIED",
    note: "Sample check",
  });
  await call("campaigns", {
    ngo: ngo.id,
    goal: "5000",
    title: "Desks",
    cause: "Education",
  });
  const c = (await call("campaigns"))[0];
  const { order } = await call(
    "donations",
    { amount: "500", campaign: c.id },
    "USER",
  );
  await assert.rejects(call("receipt/" + order.ref));
  await call("demo/" + order.ref, { status: "SUCCESS" }, "USER");
  assert.equal((await call("receipt/" + order.ref)).cents, 50000);
  assert.equal((await call("campaigns"))[0].raised, 50000);
  assert.equal(
    (await call("donations?campaign=" + c.id + "&status=SUCCESS")).total,
    1,
  );
  assert.equal((await createShowcase()("campaigns")).length, 4);
});
