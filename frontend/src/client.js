export const preview = import.meta.env.MODE === "showcase";
let demo;
export async function api(
  path,
  body,
  method = body ? "POST" : "GET",
  key,
  role,
) {
  if (preview) {
    if (!demo) demo = (await import("./showcase")).createShowcase();
    return demo(path, body, method, key, role);
  }
  const r = await fetch("/api/" + path, {
    method,
    headers: {
      Authorization: "Bearer " + (sessionStorage.token || ""),
      "Content-Type": "application/json",
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401 && sessionStorage.token) {
    delete sessionStorage.token;
    location.reload();
  }
  if (r.ok && path === "admin/export") return r.blob();
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Request failed");
  return data;
}
export function subscribe(refresh) {
  const controller = new AbortController();
  let retry, delay;
  async function connect() {
    try {
      const response = await fetch("/api/updates", {
        signal: controller.signal,
        headers: { Authorization: "Bearer " + sessionStorage.token },
      });
      if (!response.ok) throw Error();
      const stream = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader();
      let buffer = "";
      refresh();
      while (true) {
        const { done, value } = await stream.read();
        if (done) break;
        buffer += value;
        const messages = buffer.split("\n\n");
        buffer = messages.pop();
        if (messages.some((m) => m.startsWith("data:"))) {
          clearTimeout(delay);
          delay = setTimeout(refresh, 300);
        }
      }
    } catch {
      /* Reconnect and recover missed changes from the database. */
    }
    if (!controller.signal.aborted) {
      refresh();
      retry = setTimeout(connect, 5000);
    }
  }
  connect();
  return () => {
    controller.abort();
    clearTimeout(retry);
    clearTimeout(delay);
  };
}
export function redirect({ url, fields }) {
  const form = document.createElement("form");
  form.action = url;
  form.method = "post";
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input");
    Object.assign(input, { type: "hidden", name, value });
    form.append(input);
  }
  document.body.append(form);
  form.submit();
}
export async function receipt(r) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF();
  pdf.setFillColor("#104739").rect(0, 0, 210, 45, "F");
  pdf.setTextColor("#ffffff").setFontSize(24).text("KindLedger", 18, 27);
  pdf.setTextColor("#153934").setFontSize(21).text("Donation receipt", 18, 65);
  pdf
    .setFontSize(12)
    .text(
      "SIMULATED PAYMENT  /  " +
        r.mode.toUpperCase() +
        "  /  NO FUNDS TRANSFERRED",
      18,
      78,
    );
  const lines = [
    ["Amount", "LKR " + (r.cents / 100).toFixed(2)],
    ["Reference", r.ref],
    ["Created (UTC)", new Date(r.createdAt).toISOString()],
    ["Cause", r.cause],
    ["Status", "Successful"],
  ];
  lines.forEach(([k, v], i) => {
    const y = 99 + i * 20;
    pdf
      .setDrawColor("#d5ded9")
      .line(18, y - 10, 192, y - 10)
      .text(k, 18, y)
      .text(v, 69, y);
  });
  pdf.text(
    "For demonstration only. No tax relief or proof of payment.",
    18,
    218,
  );
  pdf.save("KindLedger-" + r.ref + ".pdf");
}
