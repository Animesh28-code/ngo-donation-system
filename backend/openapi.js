const paths = {};
function add(method, path, summary, fields = {}, auth = true) {
  const params = [...path.matchAll(/\{(\w+)\}/g)].map((m) => ({
    name: m[1],
    in: "path",
    required: true,
    schema: { type: "string" },
  }));
  if (method === "post" && path === "/donations")
    params.push({
      name: "Idempotency-Key",
      in: "header",
      required: true,
      schema: { type: "string", minLength: 12 },
    });
  if (["/donations", "/admin/registrations"].includes(path) && method === "get")
    for (const name of path === "/donations"
      ? ["status", "review", "ref", "page"]
      : ["q", "page"])
      params.push({ name, in: "query", schema: { type: "string" } });
  const type =
    path === "/payhere/notify"
      ? "application/x-www-form-urlencoded"
      : "application/json";
  const schema = {
    type: "object",
    properties: Object.fromEntries(
      Object.keys(fields).map((k) => [
        k,
        { type: "string", example: fields[k] },
      ]),
    ),
    required: Object.keys(fields),
  };
  const op = {
    summary,
    security: auth ? [{ bearer: [] }] : [],
    parameters: params,
    responses: {
      [path === "/auth/register" ? 201 : 200]: { description: "OK" },
      default: { description: "Request rejected or service unavailable" },
    },
  };
  if (Object.keys(fields).length)
    op.requestBody = { required: true, content: { [type]: { schema } } };
  paths[path] ??= {};
  paths[path][method] = op;
}
const login = { email: "donor@example.test", password: "example-only-2026" };
add("get", "/config", "Mode and causes", {}, false);
add(
  "post",
  "/auth/register",
  "Register donor",
  {
    ...login,
    name: "Test donor",
    phone: "0770000000",
    address: "Example Road",
    city: "Colombo",
  },
  false,
);
add("post", "/auth/login", "Create one-hour session", login, false);
add("get", "/me", "View profile");
add("post", "/donations", "Start or replay a checkout", {
  cause: "Education",
  amount: "500.00",
});
add("get", "/donations", "List donations by page");
add("get", "/stats", "Summarize donations by state");
add("post", "/demo/{ref}", "Choose demo outcome", { status: "SUCCESS" });
add(
  "post",
  "/payhere/notify",
  "Signed PayHere sandbox notification",
  {
    merchant_id: "merchant",
    order_id: "ref",
    payhere_amount: "500.00",
    payhere_currency: "LKR",
    status_code: "2",
    md5sig: "signature",
  },
  false,
);
add("get", "/admin/registrations", "Search donor registrations");
add("get", "/admin/export", "Download registrations CSV");
add("get", "/admin/events/{ref}", "Read audit history");
add("post", "/admin/review/{ref}", "Record a pending payment investigation", {
  note: "Checked merchant records",
});
module.exports = {
  openapi: "3.0.3",
  info: { title: "Kindledger", version: "2.0.0" },
  servers: [{ url: "/api" }],
  components: {
    securitySchemes: {
      bearer: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
  },
  paths,
};
add("get", "/ngos", "List my NGO applications or review queue");
add("post", "/ngos", "Submit an NGO for review", {
  name: "Demo Foundation",
  registration: "D-001",
  description: "Classroom supplies",
});
add("post", "/ngos/{id}/review", "Admin verification decision", {
  status: "VERIFIED",
  note: "Registry checked",
});
add("get", "/campaigns", "Campaigns and successful funding totals");
add("post", "/campaigns", "Admin campaign creation", {
  ngo: "verified NGO id",
  title: "School kits",
  goal: "5000",
  cause: "Education",
});
add("patch", "/campaigns/{id}", "Edit title, goal or active state", {
  title: "School kits",
  goal: "7000",
});
const edit =
  paths["/campaigns/{id}"].patch.requestBody.content["application/json"].schema;
edit.required = [];
edit.properties.active = { type: "boolean" };
edit.minProperties = 1;
paths["/donations"].post.requestBody.content[
  "application/json"
].schema.properties.campaign = { type: "string" };
add("get", "/analytics", "Successful donations by day and cause");
add("get", "/receipt/{ref}", "Get receipt data for a successful donation");
add("get", "/updates", "Authenticated payment change stream (SSE)");
for (const [path, keys] of [
  ["/donations", ["campaign", "cause", "from", "to", "min", "max"]],
  ["/analytics", ["days", "cause"]],
])
  for (const name of keys)
    paths[path].get.parameters.push({
      name,
      in: "query",
      schema: { type: "string" },
    });
