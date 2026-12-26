// Browser-only exhibition. No HTTP calls, external checkout, credentials or shared storage.
const causes = ["Education", "Clean water", "Food relief", "Health"];
const names = [
  "Asha Fernando",
  "Noah Silva",
  "Maya Dias",
  "Nila Perera",
  "Ravi Sen",
  "Sam Lee",
  "Lina Patel",
  "Kai Chen",
  "Adil Shah",
  "Dev Singh",
  "Anya Roy",
  "Eva Das",
];
const day = 86400000,
  iso = (t) => new Date(t).toISOString();
export function createShowcase() {
  const now = Date.now();
  const users = Array.from({ length: 64 }, (_, i) => ({
    name:
      names[i % 12] + " " + String.fromCharCode(65 + Math.floor(i / 12)) + ".",
    email: "donor" + i + "@example.test",
    _id: String(i + 1),
    city: "Colombo",
  }));
  const ngos = [
    "Bright Futures Trust",
    "Blue River Foundation",
    "Harvest Together",
    "Village Health Network",
    "Open Doors Initiative",
  ].map((name, i) => ({
    id: String(i + 1),
    registration: "DEMO-00" + (i + 1),
    name,
    status: i === 4 ? "PENDING" : "VERIFIED",
    description: [
      "Classroom supplies and scholarships for rural schools.",
      "Safe community wells and water filters.",
      "Fresh meals for families facing food insecurity.",
      "Mobile clinics serving remote villages.",
      "Accessible learning spaces for students with disabilities.",
    ][i],
    owner: "1",
  }));
  const campaigns = [
    "Books for Every Child",
    "Clean Water for Villages",
    "Meals for Families",
    "Mobile Health Clinics",
  ].map((title, i) => ({
    id: String(i + 1),
    ngo: ngos[i].id,
    organization: ngos[i].name,
    title,
    cause: causes[i],
    active: true,
  }));
  const rows = [],
    logs = {};
  let seed = 129;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function record(c, status, cents, time, owner) {
    const ref = crypto.randomUUID(),
      createdAt = iso(time);
    rows.push({
      ref,
      cents,
      owner,
      campaign: c.id,
      campaignTitle: c.title,
      cause: c.cause,
      createdAt,
      status,
      mode: "demo",
      review: status === "PENDING" && now - time > 1800000,
    });
    logs[ref] = [{ kind: "CREATED", createdAt }];
    if (status !== "PENDING") logs[ref].push({ kind: status, createdAt });
  }
  for (let i = 0; i < 90; i++) {
    const n = Math.round(
      3 +
        3 * Math.pow(Math.sin(i * 0.54 + 1), 2) +
        rand() * 3 +
        (i < 10 ? 3 : 0),
    );
    for (let j = 0; j < n; j++) {
      const r = rand(),
        c = campaigns[r < 0.38 ? 0 : r < 0.66 ? 1 : r < 0.87 ? 2 : 3];
      record(
        c,
        rand() < 0.92 ? "SUCCESS" : rand() < 0.55 ? "PENDING" : "FAILED",
        5000 * (4 + Math.floor(rand() * 40)),
        now - i * day - j * 60000,
        String(1 + Math.floor(rand() * 64)),
      );
    }
  }
  const total = (c) =>
    rows
      .filter((r) => r.status === "SUCCESS" && r.campaign === c.id)
      .reduce((a, r) => a + r.cents, 0);
  campaigns.forEach(
    (c, i) =>
      (c.goal =
        Math.ceil(total(c) / [0.76, 0.61, 0.48, 0.84][i] / 100000) * 100000),
  );
  return async (path, body, method, key, role) => {
    const [base, qs] = path.split("?"),
      q = Object.fromEntries(new URLSearchParams(qs)),
      [type, id, action] = base.split("/");
    const admin = role === "ADMIN",
      owner = admin ? "staff" : "1";
    const visible = rows.filter((r) => admin || r.owner === owner);
    const paginate = (a) => ({
      rows: a.slice(((+q.page || 1) - 1) * 20, (+q.page || 1) * 20),
      total: a.length,
    });
    const check = (ok, msg = "Action unavailable") => {
      if (!ok) throw Error(msg);
    };
    const amount = (v) => {
      check(
        /^\d{1,7}(\.\d{1,2})?$/.test(v) && +v >= 30 && +v <= 1e6,
        "Enter LKR 30 to 1,000,000",
      );
      return Math.round(v * 100);
    };
    if (type === "me")
      return { name: admin ? "Avery Chen" : users[0].name, role, _id: owner };
    if (type === "ngos") {
      if (!body) return ngos.filter((n) => admin || n.owner === owner);
      if (id) {
        const n = ngos.find((n) => n.id === id);
        check(admin && n.status === "PENDING");
        return Object.assign(n, body);
      }
      check(
        !admin &&
          !ngos.some(
            (n) =>
              n.registration.toUpperCase() ===
                body.registration.toUpperCase() && n.status !== "REJECTED",
          ),
        "Registration already submitted",
      );
      return ngos.unshift({
        ...body,
        owner,
        id: crypto.randomUUID(),
        status: "PENDING",
      });
    }
    if (type === "campaigns") {
      if (!body)
        return campaigns.map((c) => ({
          ...c,
          raised: total(c),
          count: rows.filter(
            (r) => r.status === "SUCCESS" && r.campaign === c.id,
          ).length,
        }));
      check(admin);
      if (body.goal) body.goal = amount(body.goal);
      if (id)
        return Object.assign(
          campaigns.find((c) => c.id === id),
          body,
        );
      const n = ngos.find((n) => n.id === body.ngo && n.status === "VERIFIED");
      check(n);
      return campaigns.unshift({
        ...body,
        id: crypto.randomUUID(),
        active: true,
        organization: n.name,
      });
    }
    if (type === "analytics") {
      const list = visible.filter(
        (r) =>
          r.status === "SUCCESS" &&
          (!q.cause || q.cause === r.cause) &&
          r.createdAt.slice(0, 10) >=
            iso(Date.now() - (q.days - 1) * day).slice(0, 10),
      );
      const group = (fn) => {
        const g = new Map();
        for (const r of list) {
          const k = fn(r),
            v = g.get(k) || { _id: k, count: 0, cents: 0 };
          v.count++;
          v.cents += r.cents;
          g.set(k, v);
        }
        return [...g.values()];
      };
      return {
        days: group((r) => r.createdAt.slice(0, 10)),
        causes: group((r) => r.cause),
        donors: new Set(list.map((r) => r.owner)).size,
      };
    }
    if (type === "donations") {
      if (!body)
        return paginate(
          visible
            .filter(
              (r) =>
                ["campaign", "ref", "status", "cause"].every(
                  (k) => !q[k] || q[k] === r[k],
                ) &&
                (!q.review || r.review) &&
                (!q.min || r.cents >= amount(q.min)) &&
                (!q.max || r.cents <= amount(q.max)) &&
                (!q.from || r.createdAt.slice(0, 10) >= q.from) &&
                (!q.to || r.createdAt.slice(0, 10) <= q.to),
            )
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      const c = campaigns.find((c) => c.id === body.campaign && c.active);
      check(!body.campaign || c);
      record(
        c || { cause: body.cause },
        "PENDING",
        amount(body.amount),
        Date.now(),
        owner,
      );
      return { order: rows.at(-1) };
    }
    const row = visible.find((r) => r.ref === (action || id));
    if (type === "receipt") {
      check(row?.status === "SUCCESS");
      return {
        ...row,
        donor: users.find((u) => u._id === row.owner)?.name || "Demo operator",
      };
    }
    if (type === "demo") {
      check(row?.owner === owner && row.status === "PENDING");
      row.status = body.status;
      row.review = false;
      logs[id].push({ kind: row.status, createdAt: iso(Date.now()) });
      return row;
    }
    check(admin);
    if (id === "registrations")
      return paginate(
        users.filter((u) =>
          (u.name + u.email).toLowerCase().includes((q.q || "").toLowerCase()),
        ),
      );
    if (id === "export")
      return new Blob([
        "name,email\n" + users.map((u) => u.name + "," + u.email).join("\n"),
      ]);
    if (id === "events") return logs[action];
    if (id === "review") {
      row.review = false;
      return logs[action].push({
        kind: "REVIEWED",
        note: body.note,
        createdAt: iso(Date.now()),
      });
    }
    throw Error("Unknown demo operation");
  };
}
