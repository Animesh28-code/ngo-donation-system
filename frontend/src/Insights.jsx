import React, { useState } from "react";
import {
  HeartHandshake,
  Users,
  Wallet,
  HandCoins,
  BookOpen,
  HeartPulse,
  Droplets,
  Wheat,
} from "lucide-react";
export const causes = ["Education", "Clean water", "Food relief", "Health"];
export const icons = [BookOpen, Droplets, Wheat, HeartPulse];
export const colors = ["#098365", "#5c99ef", "#f3b34d", "#a68be4"];
export const number = (n) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 2 });
export const money = (n) => "LKR " + number(n / 100);
const compact = (n) =>
  new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);
export const date = (t) =>
  new Date(t).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
function curve(points) {
  return points
    .map(([x, y], i) => {
      if (!i) return "M0 " + y;
      const [px, py] = points[i - 1],
        mid = (px + x) / 2;
      return "C" + mid + " " + py + " " + mid + " " + y + " " + x + " " + y;
    })
    .join(" ");
}
export function Insights({ stats, range, admin, filter, setFilter }) {
  const [metric, set] = useState("cents"),
    [hover, point] = useState(null);
  const data = Array.from({ length: range }, (_, i) => {
    const d = new Date(Date.now() - (range - 1 - i) * 86400000)
      .toISOString()
      .slice(0, 10);
    return (
      stats.days.find((x) => x._id === d) || { _id: d, cents: 0, count: 0 }
    );
  });
  const sum = (k) => data.reduce((a, r) => a + r[k], 0),
    amount = sum("cents"),
    count = sum("count");
  const values = data.map((x) =>
    metric === "cents" ? x.cents / 100 : x.count,
  );
  const unit = Math.pow(10, Math.floor(Math.log10(Math.max(...values, 4) / 4)));
  const max = Math.ceil(Math.max(4, ...values) / 4 / unit) * unit * 4;
  const points = values.map((v, i) => [
    (600 * i) / (range - 1),
    160 - (v / max) * 160,
  ]);
  const active = data[hover];
  return (
    <>
      <div className="kpis">
        {[
          [Wallet, "Total raised", amount, true],
          [HeartHandshake, "Donations", count],
          [
            Users,
            admin ? "Unique donors" : "Causes supported",
            admin ? stats.donors : stats.causes.length,
          ],
          [
            HandCoins,
            "Average gift",
            count ? Math.round(amount / count) : 0,
            true,
          ],
        ].map(([Icon, label, v, currency], i) => (
          <section key={label}>
            <div className="line">
              <span className={"tile t" + i}>
                <Icon size={20} />
              </span>
              {label}
            </div>
            <strong>
              {currency && <small>LKR </small>}
              {number(currency ? v / 100 : v)}
            </strong>
          </section>
        ))}
      </div>
      <div className="graphs">
        <section>
          <div className="split">
            <h2>Donation trends</h2>
            <div className="switch">
              {["cents", "count"].map((k, i) => (
                <button
                  key={k}
                  aria-pressed={k === metric}
                  onClick={() => set(k)}
                >
                  {i ? "Count" : "Amount"}
                </button>
              ))}
            </div>
          </div>
          <div
            className="plot"
            tabIndex={0}
            role="slider"
            aria-label="Daily donations"
            aria-valuemin={1}
            aria-valuemax={range}
            aria-valuenow={active ? hover + 1 : range}
            aria-valuetext={
              date((active || data.at(-1))._id) +
              " " +
              (metric === "cents" ? "LKR " : "") +
              values[active ? hover : range - 1]
            }
            onKeyDown={(e) => {
              if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
                e.preventDefault();
                point(
                  Math.max(
                    0,
                    Math.min(
                      range - 1,
                      (hover ?? range - 1) + (e.key === "ArrowLeft" ? -1 : 1),
                    ),
                  ),
                );
              }
            }}
            onPointerMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              point(
                Math.max(
                  0,
                  Math.min(
                    range - 1,
                    Math.round(((e.clientX - r.left) / r.width) * (range - 1)),
                  ),
                ),
              );
            }}
            onPointerLeave={() => point(null)}
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <div className="tick" key={i} style={{ bottom: i * 25 + "%" }}>
                <span>{compact((max * i) / 4)}</span>
              </div>
            ))}
            <svg
              viewBox="0 0 600 160"
              preserveAspectRatio="none"
              width="100%"
              height="100%"
            >
              <defs>
                <linearGradient id="fill" x2="0" y2="1">
                  <stop stopColor="#20b68b" stopOpacity=".32" />
                  <stop offset="1" stopColor="#20b68b" stopOpacity=".015" />
                </linearGradient>
              </defs>
              <path fill="url(#fill)" d={curve(points) + "L600 160H0Z"} />
              <path
                d={curve(points)}
                stroke="#088363"
                fill="none"
                strokeWidth="3"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {active && (
              <div
                className="guide"
                style={{ left: (hover / (range - 1)) * 100 + "%" }}
              >
                <b style={{ top: points[hover][1] / 1.6 + "%" }} />
                <output style={hover > range / 2 ? { right: 6 } : { left: 6 }}>
                  {date(active._id)}
                  <br />
                  {metric === "cents"
                    ? money(active.cents)
                    : active.count + " gifts"}
                </output>
              </div>
            )}
            <div className="split axis">
              {[0, 1, 2, 3, 4].map((i) => (
                <span key={i}>
                  {date(data[Math.round((i * (range - 1)) / 4)]._id).slice(
                    0,
                    -5,
                  )}
                </span>
              ))}
            </div>
          </div>
        </section>
        <section>
          <div className="split">
            <h2>Giving by cause</h2>
            {filter && (
              <button className="link" onClick={() => setFilter("")}>
                Clear
              </button>
            )}
          </div>
          <div className="ringbox">
            <div className="ring">
              <svg viewBox="0 0 120 120">
                <circle
                  cx="60"
                  cy="60"
                  r="49"
                  fill="none"
                  stroke="#eff3f3"
                  strokeWidth="16"
                />
                {causes.map((c, i) => {
                  const frac = (k) =>
                    ((stats.causes.find((a) => a._id === k)?.cents || 0) /
                      (amount || 1)) *
                    100;
                  const len = frac(c),
                    off = causes.slice(0, i).reduce((n, k) => n + frac(k), 0);
                  return (
                    len > 0 && (
                      <circle
                        key={c}
                        cx="60"
                        cy="60"
                        r="49"
                        pathLength="100"
                        transform="rotate(-90 60 60)"
                        stroke={colors[i]}
                        strokeDasharray={
                          Math.max(0.01, len - (len === 100 ? 0 : 0.7)) + " 100"
                        }
                        strokeDashoffset={-off}
                        fill="none"
                        strokeWidth="16"
                      />
                    )
                  );
                })}
              </svg>
              <div>
                <b>{number(count)}</b>
                <small>Gifts</small>
              </div>
            </div>
            <div className="legend">
              {causes.map((c, i) => {
                const v = stats.causes.find((x) => x._id === c)?.cents || 0;
                return (
                  <button
                    key={c}
                    title={money(v)}
                    aria-pressed={filter === c}
                    onClick={() => setFilter(filter === c ? "" : c)}
                  >
                    <i style={{ background: colors[i] }} />
                    {c}
                    <b>{amount ? Math.round((v * 100) / amount) : 0}%</b>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
export function Landscape({ cause }) {
  const i = causes.indexOf(cause);
  const [sky, far, near, leaf] = [
    ["#ffdfac", "#edac68", "#9baa70", "#216652"],
    ["#bce5f8", "#81c5db", "#439aac", "#13596e"],
    ["#ffe2b5", "#f4b876", "#d78842", "#657837"],
    ["#e4defa", "#b6aedc", "#8688c3", "#474d80"],
  ][i];
  return (
    <svg
      className="scene"
      viewBox="0 0 400 132"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="400" height="132" fill={sky} />
      <circle cx="279" cy="43" r="27" fill="#fff6d8" />
      <path
        fill="#fff"
        opacity=".75"
        d="M65 40q4-11 16-9q12-22 31-2q16-3 21 11M321 55q3-9 17-10q13-15 25 1q10-1 14 9"
      />
      <path
        fill={far}
        d="M0 75L54 43L130 88L200 51L268 87L331 57L400 78V132H0Z"
      />
      <path fill={near} d="M0 60Q65 59 160 97T400 61V132H0Z" />
      <path fill={leaf} d="M0 93Q116 66 232 110L400 80V132H0Z" />
      {i === 1 ? (
        <>
          <path fill="#8bdfff" d="M0 109Q98 98 197 101T400 99V132H0Z" />
          <path
            stroke="#efffff"
            strokeWidth="3"
            d="M85 116h45m45-8h34m60 11h45m-125 5h50"
          />
          <path fill="#effbfb" d="M173 62h52l-8 28h-37z" />
          <path
            stroke="#364f63"
            strokeWidth="4"
            d="M181 87l-4 17m39-17 5 17m-42-8h40"
          />
          <path fill="#13769b" d="M168 62l31-19 31 19z" />
        </>
      ) : i === 2 ? (
        <>
          <path fill="#ffd166" d="M0 112Q210 61 400 111V132H0" />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
            <path
              key={n}
              fill="#ba672e"
              d={
                "M" + (n * 55 - 45) + " 132 L205 90 L" + (n * 55 - 13) + " 132Z"
              }
            />
          ))}
        </>
      ) : (
        <>
          <rect x="125" y="77" width="150" height="32" fill="#ffedca" />
          <path fill={i ? "#695397" : "#cd5637"} d="M115 78l14-19h142l14 19z" />
          <path fill="#fff8dd" d="M171 109V71l29-23 29 23v38" />
          <path
            fill="none"
            stroke={i ? "#695397" : "#ab3d2d"}
            strokeWidth="6"
            d="M165 74l35-29 35 29"
          />
          <path
            stroke="#234c52"
            strokeWidth="10"
            d="M141 84v15m17-15v15m84-15v15m17-15v15M196 86v23m8-23v23"
          />
          {i ? (
            <path stroke="#c64b57" strokeWidth="5" d="M200 61v17m-8-8h16" />
          ) : (
            <circle cx="200" cy="71" r="6" fill="#f2af4e" />
          )}
          <path fill="#eac797" d="M191 109h18l30 23h-77z" />
        </>
      )}
      {[22, 56, 95, 319, 351, 377].map((x, k) => (
        <g
          key={x}
          transform={
            "translate(" +
            x +
            " " +
            (k % 2 ? 103 : 119) +
            ") scale(" +
            (k % 3 === 0 ? 0.7 : 1) +
            ")"
          }
        >
          <ellipse
            cy="-40"
            rx="15"
            ry={k % 2 ? 31 : 43}
            fill={k % 2 ? leaf : near}
          />
          <path stroke={leaf} strokeWidth="4" d="M0 4v-56" />
        </g>
      ))}
      <path
        d="M0 118q30-21 67 0q33-8 58 14H0M400 110q-30-16-59 10q-39-6-69 12h128"
        fill={leaf}
      />
      <path
        stroke={leaf}
        strokeWidth="2"
        fill="none"
        d="M152 27q6-1 9 5q3-6 10-5m59 9q4-1 7 4q2-5 7-4"
      />
    </svg>
  );
}
