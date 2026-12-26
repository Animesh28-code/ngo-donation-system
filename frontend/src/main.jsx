import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
const money = (cents) =>
  "LKR " + (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 });
async function api(path, data, key) {
  const r = await fetch("/api/" + path, {
    method: data ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + (sessionStorage.token || ""),
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    body: JSON.stringify(data),
  });
  if (r.status === 401 && sessionStorage.token) {
    sessionStorage.clear();
    location.replace("/");
  }
  if (!r.ok) throw Error((await r.json()).error || "Request failed");
  return path === "admin/export" ? r.blob() : r.json();
}
function App() {
  const [config, configSet] = useState({ causes: [] }),
    [me, setMe] = useState(null),
    [error, setError] = useState(""),
    [busy, lock] = useState(false),
    [join, setJoin] = useState(false);
  const [view, setView] = useState("Giving"),
    [stats, setStats] = useState({ totals: [] }),
    [list, setList] = useState({ rows: [] }),
    [filter, setFilter] = useState(""),
    [page, setPage] = useState(1),
    [order, setOrder] = useState(null),
    [events, setEvents] = useState([]);
  const admin = me?.role === "ADMIN",
    demo = config.mode === "demo",
    directory = view === "Donors";
  const go = (v) => {
    setView(v);
    setFilter("");
    setPage(1);
    setOrder(null);
    setError("");
  };
  async function run(fn) {
    if (busy) return;
    lock(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      lock(false);
    }
  }
  async function load() {
    const q = directory
      ? "admin/registrations?q="
      : "donations?" + (filter === "true" ? "review=" : "status=");
    const [summary, records] = await Promise.all([
      api("stats"),
      api(q + encodeURIComponent(filter) + "&page=" + page),
    ]);
    setStats(summary);
    setList(records);
  }
  useEffect(() => {
    run(async () => {
      configSet(await api("config"));
      if (new URLSearchParams(location.search).has("order")) delete sessionStorage.marker;
      if (sessionStorage.token) setMe(await api("me"));
    });
  }, []);
  useEffect(() => {
    if (me) load().catch((e) => setError(e.message));
  }, [me, view, page, filter]);
  async function sign(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    await run(async () => {
      if (join) await api("auth/register", data);
      sessionStorage.token = (
        await api("auth/login", { email: data.email, password: data.password })
      ).token;
      setMe(await api("me"));
    });
  }
  async function give(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    await run(async () => {
      const marker = JSON.stringify([me._id, data.cause, data.amount]);
      if (sessionStorage.marker !== marker) {
        sessionStorage.attemptKey = crypto.randomUUID();
        sessionStorage.marker = marker;
      }
      const result = await api("donations", data, sessionStorage.attemptKey);
      setOrder(result.order);
      if (result.checkout) {
        const form = document.createElement("form");
        form.action = result.checkout.url;
        form.method = "post";
        for (const [name, value] of Object.entries(result.checkout.fields)) {
          const input = document.createElement("input");
          input.type = "hidden";
          input.name = name;
          input.value = value;
          form.append(input);
        }
        document.body.append(form);
        form.submit();
      } else {
        delete sessionStorage.marker;
        await load();
      }
    });
  }
  function detail(row) {
    setEvents([]);
    setOrder(row);
    if (admin) run(async () => setEvents(await api("admin/events/" + row.ref)));
  }
  const total = stats.totals.find((t) => t._id === "SUCCESS");
  const pending = stats.totals.find((t) => t._id === "PENDING");
  return (
    <>
      <header>
        <b>
          <i>✳</i> kindledger
        </b>
        <small>{demo ? "Demo • simulated payments" : "PayHere sandbox"}</small>
        {me && (
          <button
            className="link"
            onClick={() => {
              sessionStorage.clear();
              location.replace("/");
            }}
          >
            Sign out
          </button>
        )}
      </header>
      {error && <p role="alert">{error}</p>}
      {!me ? (
        <main className="start">
          <section className="intro">
            <span>COMMUNITY GIVING</span>
            <h1>
              Every gift
              <br />
              has a story.
            </h1>
            <p>
              Choose a cause, follow your contribution and keep a record of
              every donation.
            </p>
            <svg viewBox="0 0 500 220" aria-hidden="true">
              <circle cx="340" cy="91" r="76" fill="#ffd477" />
              <path d="M0 128Q115 47 264 140T500 107V220H0" fill="#6eb9a1" />
              <path d="M0 165Q160 235 310 143T500 131V220H0" fill="#256f59" />
              <path d="M50 130L127 69L205 130V205H50" fill="#ffedce" />
              <path
                d="M38 130L127 56L214 130H189L127 80L63 130"
                fill="#ee8d59"
              />
              <path d="M106 205V165A21 21 0 0 1 148 165V205" fill="#153f36" />
              <path d="M0 197Q200 157 340 212L500 179V220H0" fill="#103f36" />
            </svg>
          </section>
          <form className="panel" onSubmit={sign}>
            <span>DONOR & STAFF PORTAL</span>
            <h2>{join ? "Create an account" : "Welcome back"}</h2>
            {join && (
              <div className="inputs">
                {["name", "phone", "address", "city", "state", "pincode"].map(
                  (k) => (
                    <label key={k}>
                      {k}
                      <input
                        name={k}
                        required={!["state", "pincode"].includes(k)}
                      />
                    </label>
                  ),
                )}
              </div>
            )}
            <label>
              Email
              <input name="email" type="email" required />
            </label>
            <label>
              Password
              <input name="password" type="password" minLength={10} required />
            </label>
            <button disabled={busy}>
              {join ? "Register and continue" : "Sign in"} →
            </button>
            <button
              type="button"
              className="link"
              onClick={() => {
                setJoin(!join);
                setError("");
              }}
            >
              {join ? "Back to sign in" : "Create a donor account"}
            </button>
            <p>
              Use fictional details for testing. No real money is transferred.
            </p>
          </form>
        </main>
      ) : (
        <main>
          <span>
            {admin ? "OPERATIONS" : "DONOR PORTAL"} / {me.name}
          </span>
          <h1>{admin ? "Giving overview" : "Your giving"}</h1>
          <div className="cards">
            {[
              ["Confirmed", money(total?.cents || 0)],
              ["Awaiting confirmation", pending?.count || 0],
              ["Needs review", stats.review || 0],
            ].map(([k, v]) => (
              <section key={k}>
                {k}
                <h2>{v}</h2>
              </section>
            ))}
          </div>
          <nav>
            {["Giving", admin ? "Donors" : "Profile"].map((v) => (
              <button
                key={v}
                className={view === v ? "" : "link"}
                onClick={() => go(v)}
              >
                {v}
              </button>
            ))}
            <button className="link" onClick={() => run(load)}>
              ↻ Refresh
            </button>
          </nav>
          {view === "Profile" ? (
            <section>
              {[me.name, me.email, me.phone, me.address, me.city].map(
                (t, i) => (
                  <p key={i}>{t}</p>
                ),
              )}
            </section>
          ) : (
            <div className="split">
              <section>
                <h2>{directory ? "Registrations" : "Donation history"}</h2>
                {directory ? (
                  <>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        setFilter(e.target.q.value);
                        setPage(1);
                      }}
                    >
                      <input
                        placeholder="Search name or email, then press Enter"
                        name="q"
                      />
                    </form>
                    <button
                      className="link"
                      onClick={() =>
                        run(async () => {
                          const a = document.createElement("a");
                          a.href = URL.createObjectURL(
                            await api("admin/export"),
                          );
                          a.download = "registrations.csv";
                          a.click();
                          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                        })
                      }
                    >
                      Export all registrations ↓
                    </button>
                  </>
                ) : (
                  <select
                    aria-label="Filter payments"
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">All statuses</option>
                    {[
                      "PENDING",
                      "SUCCESS",
                      "FAILED",
                      "CANCELLED",
                      "CHARGEBACK",
                    ].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                    <option value="true">Needs review</option>
                  </select>
                )}
                {!list.rows.length && <p>No matching records yet.</p>}
                {list.rows.map((r) =>
                  directory ? (
                    <article key={r._id}>
                      {r.name} · {r.city}
                      <p>
                        {r.email} · {r.phone}
                      </p>
                    </article>
                  ) : (
                    r.ref && (
                      <button
                        className="row"
                        key={r.ref}
                        onClick={() => detail(r)}
                      >
                        <div>
                          {r.cause}
                          <small>
                            {new Date(r.createdAt).toLocaleDateString()}
                          </small>
                        </div>
                        <div>
                          {money(r.cents)}
                          <small>
                            {r.status}
                            {r.review ? " • Review" : ""}
                          </small>
                        </div>
                      </button>
                    )
                  ),
                )}
                <nav>
                  <button
                    disabled={page === 1}
                    onClick={() => setPage(page - 1)}
                  >
                    ←
                  </button>
                  {page} / {Math.max(1, Math.ceil(list.total / 20))}
                  <button
                    disabled={page * 20 >= list.total}
                    onClick={() => setPage(page + 1)}
                  >
                    →
                  </button>
                </nav>
              </section>
              {!directory && (
                <section>
                  {order ? (
                    <>
                      <button
                        className="link"
                        onClick={() => {
                          setOrder(null);
                          run(load);
                        }}
                      >
                        ← Back
                      </button>
                      <h2>{money(order.cents)}</h2>
                      <p>
                        {order.cause} · {order.status}
                      </p>
                      <code>{order.ref}</code>
                      {order.status === "PENDING" && !admin && demo && (
                        <>
                          <p>Choose a simulated payment outcome</p>
                          {["SUCCESS", "FAILED", "CANCELLED"].map((status) => (
                            <button
                              key={status}
                              disabled={busy}
                              onClick={() =>
                                run(async () => {
                                  setOrder(
                                    await api("demo/" + order.ref, { status }),
                                  );
                                  await load();
                                })
                              }
                            >
                              {status}
                            </button>
                          ))}
                        </>
                      )}
                      {admin && (
                        <>
                          <h3>Audit history</h3>
                          {events.map((e) => (
                            <article key={e._id}>
                              {e.kind}
                              <small>
                                {new Date(e.createdAt).toLocaleString()}
                              </small>
                              {e.note}
                            </article>
                          ))}
                          {order.status === "PENDING" && (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                const note = e.target.note.value;
                                run(async () => {
                                  await api("admin/review/" + order.ref, {
                                    note,
                                  });
                                  setOrder(null);
                                  await load();
                                });
                              }}
                            >
                              <label>
                                Review note
                                <input name="note" minLength={3} required />
                              </label>
                              <button disabled={busy}>Record review</button>
                            </form>
                          )}
                        </>
                      )}
                    </>
                  ) : admin ? (
                    <>
                      <h2>Review queue</h2>
                      <p>
                        Inspect pending payments older than 30 minutes and
                        record the outcome of your investigation.
                      </p>
                      <button
                        onClick={() => {
                          setFilter("true");
                          setPage(1);
                        }}
                      >
                        Show flagged donations
                      </button>
                    </>
                  ) : (
                    <form onSubmit={give}>
                      <h2>Make a donation</h2>
                      <label>
                        Cause
                        <select name="cause">
                          {config.causes.map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Amount (LKR)
                        <input
                          required
                          name="amount"
                          type="number"
                          min="30"
                          max="1000000"
                          step="0.01"
                          defaultValue="500"
                        />
                      </label>
                      <button disabled={busy}>
                        {demo ? "Start demo payment" : "Continue to PayHere"} →
                      </button>
                      <p>
                        Test payments only. Check the history for confirmation.
                      </p>
                    </form>
                  )}
                </section>
              )}
            </div>
          )}
        </main>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
