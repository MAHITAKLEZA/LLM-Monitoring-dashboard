const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const icon = name => `<svg class="i"><use href="#${name}"/></svg>`;
const num = n => n.toLocaleString("en-US");
const pct = (used, total) => Math.round(used / total * 100);
const sum = (list, key) => list.reduce((a, m) => a + m[key], 0);

// Simple stand-in marks, not the vendors' official logos.
const MODEL_ICONS = {
  qwen: '<path d="M12 2l8.700 5v10L12 22l-8.700-5V7z M12 7l4.300 2.500v5L12 17l-4.300-2.500v-5z" fill="none" stroke="#6d3be8" stroke-width="2.200"/>',
  gemma: '<text x="12" y="19" text-anchor="middle" font-size="21" font-weight="700" fill="#2a7de1">G</text>',
  nemotron: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" fill="#5f9e00"/><circle cx="12" cy="12" r="4" fill="none" stroke="#fff" stroke-width="2"/>',
  claude: '<path d="M12 2v20M2 12h20M5 5l14 14M19 5L5 19" stroke="#d9642c" stroke-width="2.600" stroke-linecap="round"/>',
  openai: '<g fill="none" stroke="#14172b" stroke-width="1.500"><ellipse cx="12" cy="12" rx="4.500" ry="10"/><ellipse cx="12" cy="12" rx="4.500" ry="10" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="4.500" ry="10" transform="rotate(120 12 12)"/></g>',
  gemini: '<path d="M12 1c1 6 5 10 11 11-6 1-10 5-11 11C11 17 7 13 1 12 7 11 11 7 12 1z" fill="#3f6fe0"/>'
};

function renderKpis(d) {
  const models = d.models;
  const local = models.filter(m => m.type === "local").length;
  const running = models.filter(m => m.running).length;
  const ramPct = pct(d.system.ram.used, d.system.ram.total);
  const change = v => `<small class="up">${v >= 0 ? "▲ +" : "▼ "}${v}% vs previous day</small>`;
  const meter = (v, color) => `<div class="meter" role="meter" aria-valuenow="${v}" aria-valuemin="0" aria-valuemax="100"><span style="width:${v}%;background:${color}"></span></div>`;
  const tile = (ic, label, value, extra, cls = "") =>
    `<div class="card kpi"><div class="kpi-icon ${cls}">${icon(ic)}</div><div class="kpi-body">${label}<strong>${value}</strong>${extra}</div></div>`;

  $("kpis").innerHTML =
    tile("layers", "Total Models", models.length, `<small>${local} Local • ${models.length - local} Cloud (API)</small>`) +
    tile("pulse", "Running Models", running, `<small class="up">${pct(running, models.length)}% Availability</small>`, "green") +
    tile("chat", "Total Requests", num(sum(models, "requests")), change(d.requestsChangePct)) +
    tile("db", "Total Tokens", sum(models, "tokens").toFixed(1) + " M", change(d.tokensChangePct)) +
    tile("chip", "GPU Usage", d.system.gpu.pct + "%", meter(d.system.gpu.pct, "#6d3be8")) +
    tile("ram", "RAM Usage", `${d.system.ram.used} / ${d.system.ram.total} GB`, meter(ramPct, "#2a7de1"));
}

function renderTable(d) {
  const opt = (v, unit) => v == null ? "—" : v + unit;
  $("models").innerHTML = d.models.map((m, i) => `
    <tr data-model="${esc(m.name)}">
      <td>${i + 1}</td>
      <td><div class="model"><svg viewBox="0 0 24 24" aria-hidden="true">${MODEL_ICONS[m.icon] || ""}</svg><div><button class="name" aria-haspopup="dialog">${esc(m.name)}</button>${m.sub ? `<small>${esc(m.sub)}</small>` : ""}</div></div></td>
      <td>${m.type === "local" ? `<span class="tag">${esc(m.version)}</span>` : esc(m.version)}</td>
      <td>${esc(m.params)}</td>
      <td><span class="badge ${m.type === "local" ? "local" : "cloud"}">${m.type === "local" ? icon("monitor") + "Local" : icon("cloud") + "Cloud (API)"}</span></td>
      <td><span class="badge ${m.running ? "running" : "stopped"}"><span class="dot"></span>${m.running ? "Running" : "Stopped"}</span></td>
      <td>${esc(opt(m.uptime, ""))}</td>
      <td>${opt(m.cpu, "%")}</td>
      <td>${opt(m.ram, " GB")}</td>
      <td>${opt(m.vram, " GB")}</td>
      <td>${num(m.requests)}</td>
      <td>${m.tokens.toFixed(1)} M</td>
      <td>${esc(m.last)}</td>
    </tr>`).join("");
}

function renderGauges(d) {
  const s = d.system;
  const gauges = [
    ["CPU", s.cpu.pct, s.cpu.note, "#22a84a"],
    ["RAM", pct(s.ram.used, s.ram.total), `${s.ram.used} GB / ${s.ram.total} GB`, "#2a7de1"],
    ["GPU", s.gpu.pct, s.gpu.note, "#6d3be8"],
    ["Disk", pct(s.disk.used, s.disk.total), s.disk.note, "#3b5bdb"]
  ];
  const arc = "M10 52 A40 40 0 0 1 90 52";
  $("gauges").innerHTML = gauges.map(([label, v, note, color]) => `
    <div>
      <b>${label}</b>
      <svg viewBox="0 0 100 58" role="img" aria-label="${label} ${v}%">
        <path d="${arc}" fill="none" stroke="#e6e6f2" stroke-width="11" stroke-linecap="round"/>
        <path d="${arc}" fill="none" stroke="${color}" stroke-width="11" stroke-linecap="round" pathLength="100" stroke-dasharray="${v} 200"/>
        <text x="50" y="53" text-anchor="middle" font-size="19" font-weight="700" fill="#14172b">${v}%</text>
      </svg>
      <small>${esc(note)}</small>
    </div>`).join("");
}

const tooltip = $("tooltip");
function showTip(event, text) {
  tooltip.textContent = text;
  tooltip.hidden = false;
  const w = tooltip.offsetWidth;
  tooltip.style.left = Math.min(event.clientX + 12, innerWidth - w - 8) + "px";
  tooltip.style.top = (event.clientY - 34) + "px";
}
const hideTip = () => { tooltip.hidden = true; };

const timeLabel = slot => {
  const h = Math.floor(slot / 2) % 24;
  return `${h % 12 || 12}:${slot % 2 ? "30" : "00"} ${h < 12 ? "AM" : "PM"}`;
};

function renderTrend(d) {
  const data = d.requestTrend;
  const W = 300, H = 170, L = 24, R = 4, T = 8, B = 20;
  const max = Math.max(4000, Math.ceil(Math.max(...data) / 1000) * 1000);
  // The axis runs 12 AM to 8:30 PM, matching the sample's last point.
  const x = i => L + i / (data.length - 1) * (W - L - R);
  const y = v => T + (1 - v / max) * (H - T - B);
  const line = data.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const grid = [0, .25, .5, .75, 1].map(f => {
    const v = max * f;
    return `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#ececf4"/><text x="${L - 6}" y="${y(v) + 3}" text-anchor="end">${v ? v / 1000 + "K" : 0}</text>`;
  }).join("");
  const ticks = ["12 AM", "4 AM", "8 AM", "12 PM", "4 PM", "8 PM"].map((t, i) =>
    i * 8 < data.length ? `<text x="${x(i * 8)}" y="${H - 4}" text-anchor="middle">${t}</text>` : "").join("");
  const rows = data.map((v, i) => `<tr><td>${timeLabel(i)}</td><td>${v}</td></tr>`).join("");

  $("trend-chart").innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Requests over the last 24 hours">
      <defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6d3be8" stop-opacity=".35"/><stop offset="1" stop-color="#6d3be8" stop-opacity=".03"/></linearGradient></defs>
      ${grid}${ticks}
      <path d="${line}L${x(data.length - 1)} ${y(0)}L${L} ${y(0)}Z" fill="url(#fade)"/>
      <path d="${line}" fill="none" stroke="#6d3be8" stroke-width="2" stroke-linejoin="round"/>
      <g id="cross" visibility="hidden"><line y1="${T}" y2="${y(0)}" stroke="#9a9db5"/><circle r="4" fill="#6d3be8" stroke="#fff" stroke-width="2"/></g>
      <rect id="hit" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent"/>
    </svg>
    <div class="sr-only"><table><caption>Requests by time</caption><tr><th>Time</th><th>Requests</th></tr>${rows}</table></div>`;

  const svg = $("trend-chart").querySelector("svg");
  const cross = svg.querySelector("#cross");
  const hit = svg.querySelector("#hit");
  hit.addEventListener("pointermove", e => {
    const box = svg.getBoundingClientRect();
    const px = (e.clientX - box.left) / box.width * W;
    const i = Math.max(0, Math.min(data.length - 1, Math.round((px - L) / (W - L - R) * (data.length - 1))));
    cross.setAttribute("visibility", "visible");
    cross.querySelector("line").setAttribute("x1", x(i));
    cross.querySelector("line").setAttribute("x2", x(i));
    cross.querySelector("circle").setAttribute("cx", x(i));
    cross.querySelector("circle").setAttribute("cy", y(data[i]));
    showTip(e, `${timeLabel(i)} · ${num(data[i])} requests`);
  });
  hit.addEventListener("pointerleave", () => { cross.setAttribute("visibility", "hidden"); hideTip(); });
}

function renderDonut(d) {
  const total = sum(d.models, "tokens");
  const R = 62, C = 2 * Math.PI * R, GAP = 2;
  let start = 0;
  const slices = d.models.map(m => {
    const share = m.tokens / total;
    const slice = `<circle data-tip="${esc(m.name)}: ${m.tokens.toFixed(1)} M tokens (${Math.round(share * 100)}%)" cx="80" cy="80" r="${R}" fill="none" stroke="${m.color}" stroke-width="26" stroke-dasharray="${Math.max(share * C - GAP, 0)} ${C}" stroke-dashoffset="${-start * C}" transform="rotate(-90 80 80)"/>`;
    start += share;
    return slice;
  }).join("");

  $("donut").innerHTML = `
    <svg viewBox="0 0 160 160" role="img" aria-label="Token share by model">
      ${slices}
      <text x="80" y="79" text-anchor="middle" font-size="22" font-weight="700" fill="#14172b">${total.toFixed(1)} M</text>
      <text x="80" y="97" text-anchor="middle" font-size="12" fill="#5b6078">Tokens</text>
    </svg>`;
  $("legend").innerHTML = d.models.map(m =>
    `<li><i style="background:${m.color}"></i><span>${esc(m.name)}</span><span>${Math.round(m.tokens / total * 100)}%</span></li>`).join("");

  $("donut").querySelectorAll("circle").forEach(c => {
    c.addEventListener("pointermove", e => showTip(e, c.dataset.tip));
    c.addEventListener("pointerleave", hideTip);
  });
}

// Alerts and the header pill are derived from the data, so they change when it does.
function renderHealth(d) {
  const down = d.models.filter(m => !m.running);
  const downCloud = down.filter(m => m.type === "cloud");
  const s = d.system;
  const usage = [["CPU", s.cpu.pct], ["GPU", s.gpu.pct], ["RAM", pct(s.ram.used, s.ram.total)], ["Disk", pct(s.disk.used, s.disk.total)]];
  const high = usage.filter(([, v]) => v >= 85).map(([n]) => n);
  const cloudNames = d.models.filter(m => m.type === "cloud").map(m => m.name).join(", ");

  const checks = [
    [!down.length, down.length ? `Stopped: ${down.map(m => m.name).join(", ")}` : "All models are healthy"],
    [!d.errors24h, d.errors24h ? `${d.errors24h} errors in last 24 hours` : "No errors in last 24 hours"],
    [!high.length, high.length ? `High usage: ${high.join(", ")}` : "GPU, RAM and Disk usage normal"],
    [!downCloud.length, downCloud.length ? `API unavailable: ${downCloud.map(m => m.name).join(", ")}` : `API services (${cloudNames}) operational`]
  ];
  $("alerts").innerHTML = checks.map(([ok, text]) =>
    `<li class="${ok ? "" : "warn"}"><b aria-label="${ok ? "OK" : "Warning"}">${ok ? "✓" : "!"}</b><span>${esc(text)}</span></li>`).join("");

  const healthy = checks.every(([ok]) => ok);
  $("health-pill").className = "pill " + (healthy ? "ok" : "warn");
  $("health-pill").innerHTML = `<span class="dot"></span>${healthy ? "All Systems Healthy" : "Attention Needed"}`;
}

function render() {
  const d = window.DASHBOARD_DATA;
  $("updated").textContent = d.updatedAt;
  [renderKpis, renderTable, renderGauges, renderTrend, renderDonut, renderHealth].forEach(f => f(d));
  window.markRows?.();
}

// Refresh re-reads data.js, so edits or an exporter overwriting it show up without a page reload.
$("refresh").addEventListener("click", () => {
  const btn = $("refresh");
  btn.classList.add("spin");
  const script = document.createElement("script");
  script.src = "data.js?t=" + Date.now();
  script.onload = () => { render(); script.remove(); };
  script.onerror = () => { script.remove(); alert("Could not reload data.js"); };
  document.body.appendChild(script);
  setTimeout(() => btn.classList.remove("spin"), 600);
});

render();
