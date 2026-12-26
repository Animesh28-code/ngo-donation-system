import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  HeartHandshake,
  Megaphone,
  Users,
  ShieldCheck,
  Plus,
  ChevronDown,
  CalendarDays,
  X,
  Menu,
  LogOut,
  RotateCcw,
  Download,
  ArrowLeftRight,
  SlidersHorizontal,
  Check,
  FlaskConical,
  Activity,
  RefreshCw,
  Landmark,
  Heart,
  ChartNoAxesCombined,
} from "lucide-react";
import { Insights, Landscape, causes, icons, money, date } from "./Insights";
import { api, preview, subscribe, redirect, receipt } from "./client";
import "./style.css";
const root = createRoot(document.querySelector("#root"));
const values = (e) => Object.fromEntries(new FormData(e.currentTarget));
const query = (o) =>
  new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString();
const pretty = (v) => v.charAt(0) + v.slice(1).toLowerCase();
function Brand() {
  return (
    <div className="brand">
      <svg width="35" height="35" viewBox="0 0 40 40" fill="#8becba">
        {[0, 90, 180, 270].map((a) => (
          <path
            key={a}
            transform={"rotate(" + a + " 20 20)"}
            d="M19 18C9 15 4 10 6 5Q10-1 17 4Q20 7 19 18"
          />
        ))}
      </svg>
      KindLedger
    </div>
  );
}
function Select({ items, label, ...props }) {
  return (
    <div className="select">
      <select aria-label={label} {...props}>
        {items.map((v) => {
          const [key, name] = Array.isArray(v) ? v : [v, v];
          return (
            <option key={key} value={key}>
              {name}
            </option>
          );
        })}
      </select>
      <ChevronDown size={15} />
    </div>
  );
}
function Field({ name, label, type = "text", ...props }) {
  return (
    <label>
      {label}
      <input name={name} type={type} required {...props} />
    </label>
  );
}
const amountProps = { min: 30, max: 1000000, step: 0.01, type: "number" };
function Auth() {
  const [newUser, toggle] = useState(false),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const b = values(e);
    wait(true);
    try {
      if (newUser) await api("auth/register", b);
      sessionStorage.token = (
        await api("auth/login", { email: b.email, password: b.password })
      ).token;
      location.reload();
    } catch (e) {
      warn(e.message);
      wait(false);
    }
  }
  return (
    <div className="auth">
      <section>
        <Brand />
        <Landscape cause="Education" />
        <form onSubmit={submit}>
          <h1>{newUser ? "Create donor account" : "Welcome back"}</h1>
          {newUser && (
            <>
              <Field name="name" label="Full name" minLength={2} />
              <Field name="phone" label="Phone" type="tel" minLength={7} />
              <Field name="city" label="City" />
              <Field name="address" label="Address" minLength={3} />
            </>
          )}
          <Field name="email" label="Email" type="email" />
          <Field
            name="password"
            label="Password"
            type="password"
            minLength={10}
          />
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="primary">
            {newUser ? "Register" : "Sign in"}
          </button>
          <button
            type="button"
            onClick={() => {
              toggle(!newUser);
              warn("");
            }}
          >
            {newUser ? "Back to sign in" : "Create a donor account"}
          </button>
        </form>
      </section>
    </div>
  );
}
function Modal({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={close}>
      <div className="split">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function App({ role, switchRole }) {
  const [tab, go] = useState("Overview"),
    [drawer, open] = useState(false),
    [modal, show] = useState(null),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [data, put] = useState(),
    [range, period] = useState(30),
    [filter, choose] = useState(""),
    [params, search] = useState({}),
    [pg, page] = useState(1),
    [refresh, reload] = useState(0),
    [cause, pick] = useState("Education"),
    [locked, lock] = useState(false);
  const [ref, track] = useState(() =>
    preview ? "" : new URLSearchParams(location.search).get("order") || "",
  );
  const bump = () => reload((n) => n + 1);
  const call = (p, b, m, k) => api(p, b, m, k, role);
  const admin = data?.me.role === "ADMIN",
    history = tab === "Donations",
    directory = tab === "Donors",
    overview = tab === "Overview";
  const close = () => {
    show(null);
    track("");
    warn("");
    if (!preview && location.search)
      window.history.replaceState({}, "", location.pathname);
  };
  const navigate = (t) => {
    close();
    open(false);
    go(t);
    page(1);
    search({});
    choose("");
  };
  const run = async (fn) => {
    if (busy) return;
    wait(true);
    warn("");
    try {
      await fn();
    } catch (e) {
      warn(e.message);
    } finally {
      wait(false);
    }
  };
  useEffect(() => {
    if (!preview) return subscribe(bump);
  }, []);
  useEffect(() => {
    let current = true;
    async function load() {
      const me = await call("me");
      const [campaigns, ngos, stats, list, detail, events, config] =
        await Promise.all([
          call("campaigns"),
          call("ngos"),
          call("analytics?" + query({ days: range, cause: filter })),
          call(
            (directory ? "admin/registrations" : "donations") +
              "?" +
              query({ ...params, page: pg }),
          ),
          ref && call("donations?" + query({ ref })),
          ref &&
            me.role === "ADMIN" &&
            call("admin/events/" + encodeURIComponent(ref)),
          preview ? { mode: "demo" } : call("config"),
        ]);
      if (current)
        put({
          directory,
          currentRef: ref,
          me,
          campaigns,
          ngos,
          stats,
          list,
          order: detail?.rows?.[0],
          events,
          mode: config.mode,
        });
    }
    load().catch((e) => {
      if (current) warn(e.message);
    });
    return () => {
      current = false;
    };
  }, [range, filter, tab, pg, params, refresh, ref]);
  if (!data)
    return (
      <div className="loading">
        {error || "Opening KindLedger…"}
        {error && <button onClick={() => location.reload()}>Retry</button>}
      </div>
    );
  const { campaigns, ngos, stats, list, order, events, mode, me } = data;
  const active = campaigns.filter((c) => c.active),
    verified = ngos.filter((n) => n.status === "VERIFIED");
  const give = (c) => {
    lock(!!c);
    pick(c?.cause || causes[0]);
    show({ title: "New donation", give: true, c });
  };
  const edit = (c) =>
    show({ title: c ? "Edit campaign" : "Create campaign", edit: true, c });
  const update = async (p, b, m) => {
    await call(p, b, m);
    close();
    bump();
  };
  const submit = (fn) => (e) => {
    e.preventDefault();
    const b = values(e);
    run(() => fn(b));
  };
  async function donate(b) {
    if (b.campaign) b.cause = campaigns.find((c) => c.id === b.campaign).cause;
    const marker = JSON.stringify([me._id, b]),
      key =
        (!preview &&
          sessionStorage.marker === marker &&
          sessionStorage.attemptKey) ||
        crypto.randomUUID();
    if (!preview) {
      sessionStorage.marker = marker;
      sessionStorage.attemptKey = key;
    }
    const result = await call("donations", b, "POST", key);
    if (!preview) {
      delete sessionStorage.marker;
      delete sessionStorage.attemptKey;
    }
    if (result.checkout && !preview) return redirect(result.checkout);
    show(null);
    track(result.order.ref);
    bump();
  }
  const nav = [
    ["Overview", LayoutDashboard],
    ["Campaigns", Megaphone],
    ["Donations", HeartHandshake],
    ["Analytics", ChartNoAxesCombined],
    ...(admin ? [["Donors", Users]] : []),
    ["NGO verification", ShieldCheck],
  ];
  const download = (r) =>
    run(async () => receipt(await call("receipt/" + r.ref)));
  const pager = (
    <div className="split pager">
      <small>
        {list.total} records · Page {pg}
      </small>
      <div className="line">
        <button disabled={pg <= 1} onClick={() => page(pg - 1)}>
          Previous
        </button>
        <button disabled={pg * 20 >= list.total} onClick={() => page(pg + 1)}>
          Next
        </button>
      </div>
    </div>
  );
  const periodPicker = (
    <div className="period">
      <CalendarDays size={17} />
      <Select
        label="Reporting period"
        value={range}
        onChange={(e) => period(+e.target.value)}
        items={[7, 30, 90].map((n) => [n, "Last " + n + " days"])}
      />
    </div>
  );
  const err = error && (
    <div role="alert">
      {error}
      <button
        onClick={() => {
          warn("");
          bump();
        }}
      >
        Dismiss
      </button>
    </div>
  );
  const campaignCards = (
    <div className="cards">
      {(overview ? active.slice(0, 3) : campaigns).map((c) => {
        const pc = Math.round((100 * c.raised) / c.goal);
        return (
          <section className="card" key={c.id}>
            <Landscape cause={c.cause} />
            <div className="pad">
              <div className="split">
                <small>{c.organization}</small>
                {!c.active && <small>Paused</small>}
              </div>
              <h3>{c.title}</h3>
              <div className="split totals">
                <b>{money(c.raised)}</b>
                <b>{pc}%</b>
              </div>
              <progress
                value={Math.min(c.raised, c.goal)}
                max={c.goal}
                aria-label={c.title}
              />
              <div className="split">
                <small>Goal {money(c.goal)}</small>
                <small>{c.count} gifts</small>
              </div>
              <div className="actions">
                {c.active && (
                  <button className="tint" onClick={() => give(c)}>
                    Donate
                  </button>
                )}
                {admin && <button onClick={() => edit(c)}>Manage</button>}
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
  const table = (
    <section className="table">
      <div className="row headings">
        <span>Donation</span>
        <span>Date · UTC</span>
        <span>Amount</span>
        <span>Status</span>
        <span>Receipt</span>
      </div>
      {!data.directory &&
        list.rows.slice(0, overview ? 5 : 20).map((r) => {
          const i = causes.indexOf(r.cause),
            Icon = icons[i] || Heart;
          return (
            <div key={r.ref} className="row">
              <button className="record" onClick={() => track(r.ref)}>
                <span className={"tile t" + i}>
                  <Icon size={18} />
                </span>
                <div>
                  {r.campaignTitle || r.cause}
                  <small>
                    {r.ref.slice(0, 8)} {r.review && " · Review due"}
                  </small>
                </div>
              </button>
              <small>{date(r.createdAt)}</small>
              <b>{money(r.cents)}</b>
              <span className={"badge " + r.status}>{pretty(r.status)}</span>
              {r.status === "SUCCESS" ? (
                <button
                  className="icon"
                  title="Download PDF"
                  aria-label={"Download receipt " + r.ref}
                  onClick={() => download(r)}
                >
                  <Download size={17} />
                </button>
              ) : (
                <span>—</span>
              )}
            </div>
          );
        })}
      {!list.rows.length && <p>No donations match this view.</p>}
      {history && pager}
    </section>
  );
  return (
    <div className="app">
      {drawer && (
        <button
          aria-label="Close navigation"
          className="shade"
          onClick={() => open(false)}
        />
      )}
      <aside className={drawer ? "visible" : ""}>
        <Brand />
        <small className="cap">Workspace</small>
        <nav>
          {nav.map(([t, I]) => (
            <button
              key={t}
              aria-current={tab === t ? "page" : undefined}
              onClick={() => navigate(t)}
            >
              <I size={19} />
              {t}
              {admin &&
                t === "NGO verification" &&
                ngos.some((n) => n.status === "PENDING") && (
                  <i>{ngos.filter((n) => n.status === "PENDING").length}</i>
                )}
            </button>
          ))}
        </nav>
        <div className="bottom">
          <div className="demo">
            <b>
              <FlaskConical size={17} />
              {preview
                ? "Recruiter demo"
                : mode === "demo"
                  ? "Local demo"
                  : "PayHere sandbox"}
            </b>
            <p>
              {preview
                ? "Sample data only. Changes reset on refresh."
                : "Test payments only."}
            </p>
            {preview && (
              <>
                <button onClick={() => switchRole(admin ? "USER" : "ADMIN")}>
                  <ArrowLeftRight size={16} />
                  Switch to {admin ? "donor" : "admin"}
                </button>
                <button onClick={() => location.reload()}>
                  <RotateCcw size={15} />
                  Reset demo
                </button>
              </>
            )}
          </div>
          <div className="profile">
            <span>
              {me.name
                .split(" ")
                .map((n) => n[0])
                .join("")
                .slice(0, 2)}
            </span>
            <div>
              {me.name}
              <small>{admin ? "Administrator" : "Donor"}</small>
            </div>
            {!preview && (
              <button
                aria-label="Log out"
                onClick={() => {
                  sessionStorage.clear();
                  location.replace(location.pathname);
                }}
              >
                <LogOut size={17} />
              </button>
            )}
          </div>
        </div>
      </aside>
      <main>
        <header>
          <div className="line">
            <button
              className="mobile"
              aria-label="Open navigation"
              onClick={() => open(true)}
            >
              <Menu />
            </button>
            <h1>{tab}</h1>
          </div>
          <div className="line">
            {(overview || tab === "Analytics") && periodPicker}
            {tab === "Campaigns" && admin ? (
              <button className="primary" onClick={() => edit()}>
                <Plus />
                Create campaign
              </button>
            ) : tab === "NGO verification" && !admin ? (
              <button
                className="primary"
                onClick={() =>
                  show({ apply: true, title: "Apply for verification" })
                }
              >
                <Plus />
                Apply
              </button>
            ) : (
              <button className="primary" onClick={() => give()}>
                <Plus />
                New donation
              </button>
            )}
          </div>
        </header>
        {preview && (
          <div className="mobileNote">
            Simulated payments · {admin ? "Admin" : "Donor"} demo
          </div>
        )}
        {!modal && !ref && err}
        {(overview || tab === "Analytics") && (
          <>
            {filter && (
              <button className="tint" onClick={() => choose("")}>
                {filter} <X size={16} />
              </button>
            )}
            <Insights
              stats={stats}
              range={range}
              filter={filter}
              setFilter={choose}
              admin={admin}
            />
            {tab === "Analytics" && (
              <section>
                <h2>Successful donations by cause</h2>
                <p>
                  Grouped by donation creation date in UTC. Select a cause to
                  filter both charts.
                </p>
                {stats.causes.map((c) => (
                  <button
                    className="breakdown"
                    key={c._id}
                    onClick={() => choose(c._id)}
                  >
                    {c._id}
                    <span>{c.count} gifts</span>
                    <b>{money(c.cents)}</b>
                  </button>
                ))}
                {!stats.causes.length && (
                  <p>No successful donations for this period.</p>
                )}
              </section>
            )}
          </>
        )}
        {overview && (
          <div className="split title">
            <h2>Active campaigns</h2>
            <button className="link" onClick={() => navigate("Campaigns")}>
              View all campaigns
            </button>
          </div>
        )}
        {(overview || tab === "Campaigns") && (
          <>
            {campaignCards}
            {!(overview ? active : campaigns).length && (
              <section>
                {admin
                  ? "Create a campaign after verifying an NGO."
                  : "No active campaigns yet. You can still donate to a cause."}
              </section>
            )}
          </>
        )}
        {overview && (
          <div className="split title">
            <h2>Recent donations</h2>
            <button className="link" onClick={() => navigate("Donations")}>
              View history
            </button>
          </div>
        )}
        {history && (
          <section>
            <form
              className="filters"
              key={JSON.stringify(params)}
              onSubmit={submit((b) => {
                search(b);
                page(1);
              })}
            >
              <label>
                Status
                <Select
                  label="Status"
                  name="status"
                  defaultValue={params.status}
                  items={[
                    ["", "All statuses"],
                    "SUCCESS",
                    "PENDING",
                    "FAILED",
                    "CANCELLED",
                    "CHARGEBACK",
                  ]}
                />
              </label>
              <label>
                Campaign
                <Select
                  label="Campaign"
                  name="campaign"
                  defaultValue={params.campaign}
                  items={[
                    ["", "All campaigns"],
                    ...campaigns.map((c) => [c.id, c.title]),
                  ]}
                />
              </label>
              <label>
                Cause
                <Select
                  label="Cause"
                  name="cause"
                  defaultValue={params.cause}
                  items={[["", "All causes"], ...causes]}
                />
              </label>
              <Field
                label="Full reference"
                name="ref"
                required={false}
                defaultValue={params.ref}
              />
              {["from", "to", "min", "max"].map((k, i) => (
                <Field
                  key={k}
                  label={["From (UTC)", "To (UTC)", "Min LKR", "Max LKR"][i]}
                  name={k}
                  defaultValue={params[k]}
                  required={false}
                  {...(i < 2 ? { type: "date" } : amountProps)}
                />
              ))}
              {admin && (
                <label className="line">
                  <input
                    type="checkbox"
                    name="review"
                    value="true"
                    defaultChecked={!!params.review}
                  />
                  Review due
                </label>
              )}
              <button className="primary">
                <SlidersHorizontal size={16} />
                Apply filters
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.target.form.reset();
                  search({});
                  page(1);
                }}
              >
                Clear
              </button>
            </form>
          </section>
        )}
        {(history || overview) && table}
        {directory && (
          <section>
            <form
              className="actions"
              onSubmit={submit((b) => {
                search(b);
                page(1);
              })}
            >
              <input
                name="q"
                aria-label="Search donors"
                placeholder="Name or email"
              />
              <button>Search</button>
              <button
                type="button"
                onClick={() =>
                  run(async () => {
                    const a = document.createElement("a");
                    a.href = URL.createObjectURL(await call("admin/export"));
                    a.download = "donors.csv";
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                  })
                }
              >
                Export CSV
              </button>
            </form>
            {data.directory &&
              list.rows.map((d) => (
                <div className="split person" key={d._id}>
                  <b>{d.name}</b>
                  <small>{d.email}</small>
                  <span>{d.city}</span>
                </div>
              ))}
            {pager}
          </section>
        )}
        {tab === "NGO verification" && (
          <>
            <section>
              <h2>{admin ? "Review applications" : "Your applications"}</h2>
              <p>
                {admin
                  ? "Check the registration against the official registry before approving an NGO. Only verified NGOs can host campaigns."
                  : "Submit your registration details for manual admin review."}
              </p>
            </section>
            {ngos.map((n) => (
              <section key={n.id}>
                <div className="split">
                  <h2>{n.name}</h2>
                  <span className={"badge " + n.status}>
                    {pretty(n.status)}
                  </span>
                </div>
                <p>
                  {n.registration} · {n.description}
                </p>
                {n.note && <b>Review note — {n.note}</b>}
                {admin && n.status === "PENDING" && (
                  <button
                    className="primary"
                    onClick={() => show({ title: "Review NGO", n })}
                  >
                    Review
                  </button>
                )}
              </section>
            ))}
          </>
        )}
      </main>
      {(modal || ref) && (
        <Modal title={modal?.title || "Payment details"} close={close}>
          {err}
          {modal?.give && (
            <form onSubmit={submit(donate)}>
              <p>
                {mode === "demo"
                  ? "This is a simulation. No money will move."
                  : "Continue to PayHere sandbox with test details only."}
              </p>
              <label>
                Campaign
                <Select
                  label="Choose campaign"
                  name="campaign"
                  defaultValue={modal.c?.id || ""}
                  onChange={(e) => {
                    lock(!!e.target.value);
                    pick(
                      active.find((c) => c.id === e.target.value)?.cause ||
                        causes[0],
                    );
                  }}
                  items={[
                    ["", "General donation"],
                    ...active.map((c) => [c.id, c.title]),
                  ]}
                />
              </label>
              <label>
                Cause
                <Select
                  label="Donation cause"
                  name="cause"
                  disabled={locked}
                  value={cause}
                  onChange={(e) => pick(e.target.value)}
                  items={causes}
                />
              </label>
              <Field
                name="amount"
                label="Amount (LKR)"
                defaultValue="500"
                {...amountProps}
              />
              <button className="primary" disabled={busy}>
                {mode === "demo" ? "Start simulation" : "Continue to sandbox"}
              </button>
            </form>
          )}
          {modal?.edit &&
            (verified.length ? (
              <form
                onSubmit={submit((b) =>
                  update(
                    "campaigns" + (modal.c ? "/" + modal.c.id : ""),
                    b,
                    modal.c ? "PATCH" : "POST",
                  ),
                )}
              >
                <Field
                  name="title"
                  label="Campaign title"
                  defaultValue={modal.c?.title}
                  minLength={3}
                  maxLength={75}
                />
                {!modal.c && (
                  <>
                    <label>
                      Verified NGO
                      <Select
                        name="ngo"
                        label="Verified NGO"
                        items={verified.map((n) => [n.id, n.name])}
                      />
                    </label>
                    <label>
                      Cause
                      <Select
                        label="Campaign cause"
                        name="cause"
                        items={causes}
                      />
                    </label>
                  </>
                )}
                <Field
                  label="Funding goal (LKR)"
                  name="goal"
                  {...amountProps}
                  defaultValue={modal.c && modal.c.goal / 100}
                />
                <button disabled={busy} className="primary">
                  {modal.c ? "Save changes" : "Publish campaign"}
                </button>
                {modal.c && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      run(() =>
                        update(
                          "campaigns/" + modal.c.id,
                          { active: !modal.c.active },
                          "PATCH",
                        ),
                      )
                    }
                  >
                    {modal.c.active ? "Pause" : "Resume"} campaign
                  </button>
                )}
              </form>
            ) : (
              <>
                <p>Verify an NGO before creating a campaign.</p>
                <button onClick={() => navigate("NGO verification")}>
                  Review applications
                </button>
              </>
            ))}
          {modal?.apply && (
            <form onSubmit={submit((b) => update("ngos", b))}>
              <Field
                label="NGO name"
                name="name"
                minLength={3}
                maxLength={100}
              />
              <Field
                label="Registration ID"
                name="registration"
                minLength={3}
                maxLength={64}
              />
              <label>
                Mission
                <textarea
                  name="description"
                  required
                  minLength={10}
                  maxLength={400}
                />
              </label>
              <button disabled={busy} className="primary">
                Submit application
              </button>
            </form>
          )}
          {modal?.n && (
            <form
              onSubmit={submit((b) =>
                update("ngos/" + modal.n.id + "/review", b),
              )}
            >
              <h3>{modal.n.name}</h3>
              <p>
                {modal.n.registration} · {modal.n.description}
              </p>
              <label>
                Decision
                <Select
                  label="Decision"
                  name="status"
                  items={[
                    ["VERIFIED", "Verify"],
                    ["REJECTED", "Reject"],
                  ]}
                />
              </label>
              <Field
                label="Review note"
                name="note"
                minLength={3}
                maxLength={250}
              />
              <button disabled={busy} className="primary">
                Record decision
              </button>
            </form>
          )}
          {ref &&
            (order?.ref === ref ? (
              <div className="detail">
                <div className="split">
                  <h2>{money(order.cents)}</h2>
                  <span aria-live="polite" className={"badge " + order.status}>
                    {pretty(order.status)}
                  </span>
                </div>
                <p>
                  {order.campaignTitle || order.cause} · {date(order.createdAt)}
                </p>
                <small>{order.ref}</small>
                {order.status === "SUCCESS" && (
                  <button className="primary" onClick={() => download(order)}>
                    <Download size={16} />
                    Download PDF receipt
                  </button>
                )}
                {order.status === "PENDING" && (
                  <>
                    <p>
                      {mode === "demo"
                        ? "Only the donor who created this simulation can choose its outcome."
                        : "Waiting for gateway confirmation. Status updates automatically."}
                    </p>
                    {mode === "demo" && order.owner === me._id && (
                      <div className="actions">
                        {["SUCCESS", "FAILED", "CANCELLED"].map((s) => (
                          <button
                            key={s}
                            className={s === "SUCCESS" ? "primary" : ""}
                            disabled={busy}
                            onClick={() =>
                              run(async () => {
                                await call("demo/" + ref, { status: s });
                                bump();
                              })
                            }
                          >
                            {pretty(s)}
                          </button>
                        ))}
                      </div>
                    )}
                    {admin && (
                      <form
                        onSubmit={submit((b) =>
                          update("admin/review/" + ref, b),
                        )}
                      >
                        <Field
                          name="note"
                          label="Admin review note"
                          minLength={3}
                          maxLength={250}
                        />
                        <button disabled={busy}>Save note</button>
                      </form>
                    )}
                  </>
                )}
                {admin && events && (
                  <>
                    <h3>Audit history</h3>
                    {events.map((event, i) => (
                      <div key={i}>
                        <b>{event.kind}</b> ·{" "}
                        {new Date(event.createdAt).toLocaleString()}
                        <p>{event.note}</p>
                      </div>
                    ))}
                  </>
                )}
              </div>
            ) : (
              <p>
                {data.currentRef === ref
                  ? "This donation is unavailable."
                  : "Checking payment…"}
              </p>
            ))}
        </Modal>
      )}
    </div>
  );
}
function Shell() {
  const [role, set] = useState("ADMIN");
  return !preview && !sessionStorage.token ? (
    <Auth />
  ) : (
    <App key={role} role={role} switchRole={set} />
  );
}
root.render(<Shell />);
