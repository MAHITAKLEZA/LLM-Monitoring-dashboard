// Model panel and "Latest Version" column, from the open models.dev catalogue (no key, nothing sent but the request).
// Checked when the page opens, every 10 minutes while it stays open, on returning to the tab, and on Refresh.
// compare.html has no app.js, so these two helpers are defined here when missing.
window.$ ??= id => document.getElementById(id);
window.esc ??= s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const FEED_URL = "https://models.dev/api.json";
const FEED_KEY = "llm-dashboard-releases-v4";
const SEEN_KEY = "llm-dashboard-seen-v3";
const NEW_DAYS = 14;
// Variants that are never a family's main model. They still appear in the panel.
const SPECIALISED = /\b(healthcare|cyber|mythos|safety|guard|embed\w*|image|audio|tts|live|realtime|translate|transcribe|omni|lite|mini|nano|bolt|lightning|codex|coder|oss|latest|search|chat|instant|math|robotics|computer)\b/i;
const FAMILIES = {
  Qwen: { maker: "Alibaba", provider: "alibaba", match: /^qwen/, main: m => m.openWeight },
  Gemma: { maker: "Google", provider: "google", match: /^gemma/ },
  Nemotron: {
    maker: "NVIDIA", provider: "nvidia", match: /nemotron/, main: m => { const size = parseFloat(m.id.match(/-(\d+)B/i)?.[1]); return size >= 8 && size <= 40; } /* runs on one PC */,
    notice: "The sample data lists “Nemotron 4 14B”. I found no released model by that name. Check which model your server is actually running."
  },
  Claude: {
    maker: "Anthropic", provider: "anthropic", match: /^claude/,
    // Opus and Sonnet can ship on the same day; prefer the larger.
    prefer: /opus/,
    notice: "The sample data lists “Claude 4.1 (Sonnet)”. 4.1 was an Opus release, so check the model ID in your API calls."
  },
  OpenAI: { maker: "OpenAI", provider: "openai", match: /^gpt/ },
  Gemini: { maker: "Google", provider: "google", match: /^gemini/ }
};
// Local families come from each maker's official Hugging Face account, not from the catalogue.
const MANUAL = {};
const HF_DAYS = 365; // only uploads from the last year
const OFFICIAL = {
  Qwen: { query: "author=Qwen", keep: /^Qwen\d/,
    skip: /(GGUF|GPTQ|AWQ|FP8|INT4|INT8|bnb|MLX|NVFP4|-Base|-SFT|-hf$|Aligner|Guard|Embedding|Reranker|TTS|ASR|Image|Audio|Edit|Omni|Coder|Math|SafeRL|AgentWorld)/i },
  Gemma: { query: "author=google&search=gemma", keep: /^gemma-\d+(\.\d+)?n?-/, days: 1000, // releases are far apart
    skip: /(qat|assistant|gguf|keras|pytorch|flax|awq|tflite|litert|mobile|-aps|-jpn)/i },
  Nemotron: { query: "author=nvidia&search=nemotron", days: 1000, keep: /^(NVIDIA-)?Nemotron-(([3-9]|\d\d)(\.\d+)?-(Nano|Super|Ultra|Lightning|Bolt)|Nano-\d+B-v2$)/i,
    skip: /(Omni|Safety|SoloSpec|DFlash|DSpark|LiLiCorr|MTP|GenRM|Embed|Rerank|Transcribe|Decision|Parse|Math)/i }
};
const INPUTS = { "image-text-to-text": ["text", "image"], "any-to-any": ["text", "image", "audio"] };

// One entry per model: the instruction, base and number-format copies are merged.
function officialModels(family, repos, retired) {
  const rule = OFFICIAL[family];
  const found = new Map();
  for (const repo of repos) {
    const [org, repoName] = repo.id.split("/");
    const created = Date.parse(repo.createdAt);
    if (!rule.keep.test(repoName) || rule.skip.test(repoName) || Date.now() - created > (rule.days || HF_DAYS) * 86400000) continue;
    const key = repoName.replace(/^NVIDIA-/, "")
      .replace(/(-(Base|BF16|2GB|4GB|24GB))+$/i, "").replace(/(-(FP8|NVFP4|MXFP8|GGUF|BF16|2GB|4GB|24GB))+$/i, "")
      .replace(/-(Instruct|Thinking)(-\d{4})?$/i, "").replace(/-(it|pt)$/i, "");
    const old = found.get(key);
    if (old) {
      old.created = Math.min(old.created, created);
      old.downloads = Math.max(old.downloads, repo.downloads || 0);
      old.likes = Math.max(old.likes, repo.likes || 0);
      continue;
    }
    const name = family === "Qwen" ? key.replace("-", " ") : key.replace(/^gemma/, "Gemma").replace(/-/g, " ");
    found.set(key, {
      id: key, name, created, org, repo: repo.id, hf: true, openWeight: true,
      deprecated: retired.has(key.toLowerCase()),
      size: key.match(/(?:^|-)(E?\d+(?:\.\d+)?[BMT])(?=-|$)/i)?.[1] || "Not in the name",
      downloads: repo.downloads || 0, likes: repo.likes || 0,
      license: (repo.tags || []).find(t => t.startsWith("license:"))?.slice(8) || "See model page",
      inputs: INPUTS[repo.pipeline_tag] || ["text"],
      context: 0, maxOutput: null, priceIn: -1, priceOut: -1, efforts: [], about: ""
    });
  }
  return [...found.values()].sort((a, b) => b.created - a.created);
}

const plainId = id => id.toLowerCase().replace(/^nvidia\//, "").replace(/^nvidia-/, "").replace(/-(it|instruct)$/, "");

// Older Gemma config files are locked behind Google's terms, so these come from the launch posts
// (huggingface.co/blog/gemma3 and /gemma2).
const PUBLISHED_CONTEXT = [[/^gemma-3-(4|12|27)b$/i, 128000], [/^gemma-2-/i, 8192],
  [/^nemotron-nano-(9|12)b-v2/i, 128000]]; // Nemotron 2: from its model page

// Price and description come from the catalogue entry of the same model, if any.
// Context size comes from the maker's own config file when the catalogue has none.
async function complete(list, catalogue) {
  const known = new Map(catalogue.map(m => [plainId(m.id), m]));
  const previous = new Map(Object.values(feed?.families || {}).flat().filter(m => m.hf).map(m => [m.repo, m]));
  await Promise.all(list.map(async m => {
    const match = known.get(plainId(m.id));
    if (match) Object.assign(m, { context: match.context, priceIn: match.priceIn, priceOut: match.priceOut,
      maxOutput: match.maxOutput, about: match.about });
    if (m.context) return;
    m.context = PUBLISHED_CONTEXT.find(([id]) => id.test(m.id))?.[1] || 0;
    if (m.context) return;
    m.context = previous.get(m.repo)?.context || 0;
    if (m.context) return;
    try {
      const config = await (await fetch(`https://huggingface.co/${m.repo}/raw/main/config.json`)).json();
      m.context = config.text_config?.max_position_embeddings || config.max_position_embeddings || 0;
    } catch { /* no readable config: the table links to the model page instead */ }
  }));
  return list;
}

// Replaces the catalogue's list for the local families. If Hugging Face fails, the last official list is kept.
async function addOfficial(families) {
  await Promise.all(Object.entries(OFFICIAL).map(async ([family, rule]) => {
    const catalogue = families[family] || [];
    const retired = new Set(catalogue.filter(m => m.deprecated).map(m => m.id.toLowerCase()));
    try {
      const response = await fetch(`https://huggingface.co/api/models?${rule.query}&sort=createdAt&direction=-1&limit=1000`, { cache: "no-store" });
      if (!response.ok) throw new Error(response.status);
      const list = officialModels(family, await response.json(), retired);
      if (!list.length) throw new Error("empty list");
      const full = await complete(list, catalogue);
      families[family] = full;
    } catch {
      const last = feed?.families[family];
      if (last?.[0]?.hf) families[family] = last;
    }
  }));
  return families;
}

const CAPABILITIES = [
  [m => m.reasoning, "Reasoning (step-by-step thinking)"],
  [m => m.tools, "Tool calling"],
  [m => m.structured, "Structured (JSON schema) output"]
];

const stored = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const store = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked: keep in memory only */ }
};

let feed = stored(FEED_KEY, null);
let feedFailed = false;
const seen = new Set(stored(SEEN_KEY, []));

// Keep only the six families and the fields that are shown.
function slim(catalogue) {
  const result = {};
  for (const [family, rule] of Object.entries(FAMILIES)) {
    result[family] = Object.values(catalogue[rule.provider]?.models || {})
      .filter(m => rule.match.test(m.id) && m.release_date)
      .map(m => ({
        id: m.id,
        name: m.name.replace(/\s+IT$/, ""),
        created: Date.parse(m.release_date),
        context: m.limit?.context || 0,
        maxOutput: m.limit?.output || null,
        inputs: m.modalities?.input || [],
        priceIn: m.cost?.input ?? -1,
        priceOut: m.cost?.output ?? -1,
        reasoning: Boolean(m.reasoning),
        tools: Boolean(m.tool_call),
        structured: Boolean(m.structured_output),
        efforts: m.reasoning_options?.find(o => o.type === "effort")?.values || [],
        cutoff: m.knowledge || null,
        openWeight: Boolean(m.open_weights),
        deprecated: m.status === "deprecated",
        about: m.description || ""
      }));
  }
  return result;
}

function familyModels(name) {
  const listed = feed?.families[name];
  if (!listed) return [];
  const extra = (MANUAL[name] || []).filter(x => !listed.some(m => m.id.startsWith(x.id)))
    .map(x => ({ ...x, created: Date.parse(x.date), openWeight: true, manual: true, priceIn: -1, priceOut: -1, efforts: [] }));
  return [...listed, ...extra].sort((a, b) => b.created - a.created);
}

// The newest general-purpose release of a family.
function mainModel(name) {
  const rule = FAMILIES[name];
  const general = familyModels(name).filter(m =>
    !m.deprecated && (m.hf || !SPECIALISED.test(m.id)) && (!rule.main || rule.main(m)));
  const newest = general.filter(m => m.created === general[0]?.created);
  return newest.find(m => rule.prefer?.test(m.id)) || newest[0];
}

const isNew = m => Date.now() - m.created < NEW_DAYS * 86400000 && !seen.has(m.id);
// "claude-opus-5.6" and "claude-opus-5.5" share a line; so do "qwen3.8-27b" and "qwen3.6-27b".
const line = id => id.replace(/\d+([.-]\d+)*/g, "#").replace(/-#(?=-|$)/g, "");
const tokensText = n => n >= 1e6 ? +(n / 1e6).toFixed(2) + "M" : Math.round(n / 1000) + "K";
const money = n => "$" + +n.toFixed(3);

const day = m => new Date(m.created).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const unknown = '<span class="muted">Not listed</span>';
// Hand-added entries have no capability data, so "no" would be a guess.
const yesNo = key => m => m.manual || m.hf ? unknown : m[key] ? "✓ Yes" : "✕ No";
const price = key => m => m[key] > 0 ? money(m[key]) : unknown;

// [label, cell, value to rank, which end is best]
const ROWS = [
  ["Released", m => day(m)],
  ["Context (tokens)", m => m.context ? tokensText(m.context) : unknown, m => +(m.context / 1e6).toFixed(2), Math.max],
  ["Reply limit (tokens)", m => m.maxOutput ? tokensText(m.maxOutput) : unknown, m => Math.round(m.maxOutput / 1000), Math.max],
  ["Input price", price("priceIn"), m => m.priceIn, Math.min],
  ["Output price", price("priceOut"), m => m.priceOut, Math.min],
  ["Accepts", m => esc(m.inputs.join(", "))],
  ["RAM needed", m => m.hf ? ramText(m) : "0 GB extra (online)"],
  ["Reasoning", yesNo("reasoning")],
  ["Tool calling", yesNo("tools")],
  ["Structured output", yesNo("structured")],
  ["Open weights", m => m.openWeight ? "✓ Yes" : "✕ No"],
  ["Knowledge cutoff", m => m.cutoff ? esc(m.cutoff) : unknown]
];

// One table row per spec, one cell per model; marks the best listed value in each row,
// unless more than maxLeaders models tie for it.
function specRows(models, maxLeaders = Infinity, rows = ROWS) {
  return rows.map(([label, cell, value, pick]) => {
    const values = value ? models.map(value).filter(v => v > 0) : [];
    let best = values.length > 1 ? pick(...values) : null;
    if (best !== null && values.filter(v => v === best).length > maxLeaders) best = null;
    const cells = models.map(model => {
      const wins = best !== null && value(model) === best;
      return `<td${wins ? ' class="best"' : ""}>${cell(model)}${wins ? ' <span class="badge running">Best</span>' : ""}</td>`;
    }).join("");
    return `<tr><th scope="row">${label}</th>${cells}</tr>`;
  }).join("");
}

// What a version gains and loses against the one before it, from published specs only.
// Hand-added entries only compare context and inputs.
function tradeoffs(model, older) {
  const better = [], worse = [];
  const size = (label, key) => {
    if (model[key] && older[key] && model[key] !== older[key])
      (model[key] > older[key] ? better : worse).push(`${label}: ${tokensText(older[key])} → ${tokensText(model[key])}`);
  };
  const cost = (label, key) => {
    if (model[key] > 0 && older[key] > 0 && model[key] !== older[key])
      (model[key] < older[key] ? better : worse).push(`${label} price: ${money(older[key])} → ${money(model[key])}`);
  };
  size("Context", "context");
  size("Reply limit", "maxOutput");
  if (!model.openWeight && !older.openWeight) { // open-source models are free to download, so no prices
    cost("Input", "priceIn");
    cost("Output", "priceOut");
  }
  if (!model.manual && !older.manual && !model.hf && !older.hf) {
    CAPABILITIES.forEach(([has, label]) => {
      if (has(model) !== has(older)) (has(model) ? better : worse).push(label.replace(" (step-by-step thinking)", ""));
    });
  }
  model.inputs.filter(i => !older.inputs.includes(i)).forEach(i => better.push(`Accepts ${i}`));
  older.inputs.filter(i => !model.inputs.includes(i)).forEach(i => worse.push(`No ${i} input`));
  if (model.openWeight !== older.openWeight) (model.openWeight ? better : worse).push("Open weights (self-hosting)");
  return { better, worse };
}

// What sets a version apart from the others shown (newest first).
function standouts(model, list) {
  const found = [];
  const older = list.slice(list.indexOf(model) + 1);
  if (older.length) {
    model.inputs.filter(i => !older.some(o => o.inputs.includes(i))).forEach(i => found.push(`First to accept ${i}`));
    if (!model.manual) CAPABILITIES.forEach(([has, label]) => {
      if (has(model) && !older.some(has)) found.push(`First with ${label.replace(" (step-by-step thinking)", "").toLowerCase()}`);
    });
  }
  const leads = (label, key, pick) => {
    const values = list.map(m => m[key]).filter(v => v > 0);
    if (values.length > 1 && model[key] === pick(...values) && values.filter(v => v === model[key]).length <= 2)
      found.push(label);
  };
  leads("Largest context", "context", Math.max);
  leads("Longest replies", "maxOutput", Math.max);
  leads("Cheapest input", "priceIn", Math.min);
  leads("Cheapest output", "priceOut", Math.min);
  return found;
}

// What sets a version apart from the others shown (newest first).
function standouts(model, list) {
  const found = [];
  const older = list.slice(list.indexOf(model) + 1);
  if (older.length) {
    model.inputs.filter(i => !older.some(o => o.inputs.includes(i))).forEach(i => found.push(`First to accept ${i}`));
    if (!model.manual) CAPABILITIES.forEach(([has, label]) => {
      if (has(model) && !older.some(has)) found.push(`First with ${label.replace(" (step-by-step thinking)", "").toLowerCase()}`);
    });
  }
  const leads = (label, key, pick) => {
    const values = list.map(m => m[key]).filter(v => v > 0);
    if (values.length > 1 && model[key] === pick(...values) && values.filter(v => v === model[key]).length <= 2)
      found.push(label);
  };
  leads("Largest context", "context", Math.max);
  leads("Longest replies", "maxOutput", Math.max);
  leads("Cheapest input", "priceIn", Math.min);
  leads("Cheapest output", "priceOut", Math.min);
  return found;
}

// For a version with nothing unique: how it stands against another one, so no cell is left empty.
function against(model, other) {
  if (!other) return `Accepts ${model.inputs.join(", ")}`;
  const total = m => m.priceIn > 0 && m.priceOut > 0 ? m.priceIn + m.priceOut : 0;
  if (total(model) && total(other)) {
    const ratio = total(other) / total(model);
    if (ratio >= 1.05) return `About ${+ratio.toFixed(1)}× cheaper than ${other.name}`;
    if (ratio <= 0.95) return `About ${+(1 / ratio).toFixed(1)}× pricier than ${other.name}`;
    return `About the same price as ${other.name}`;
  }
  if (model.context && other.context) {
    if (model.context === other.context) return `Same context as ${other.name}`;
    return `${model.context > other.context ? "Larger" : "Smaller"} context than ${other.name} (${tokensText(model.context)} vs ${tokensText(other.context)})`;
  }
  return `Accepts ${model.inputs.join(", ")}`;
}

// The version view shows main models only, one column each.
// Families run locally show downloadable (open-weight) versions only, never API-only cloud ones.
const LOCAL_FAMILIES = ["Qwen", "Gemma", "Nemotron"];
// Official lists are already filtered, so only deprecated entries are dropped from them.
const listedVersions = (all, name) => all.filter(m => !m.onlineOnly && (m.hf || (!SPECIALISED.test(m.id) && (name === "Gemini" || !/flash/i.test(m.id)))) &&
  (!m.deprecated || /^gemini-2\.5-(pro|flash)$/.test(m.id)) && // 2.5 is shown, labelled Deprecated
  (m.openWeight || !LOCAL_FAMILIES.includes(name)));

const versionNumber = m => m.id.match(/(?:qwen|gemma|nemotron)-?(\d+(\.\d+)?)/i)?.[1] || m.id.match(/nemotron.*-v(\d+)$/i)?.[1] ||
  m.id.match(/^(?:claude-[a-z]+|gpt|gemini)-(\d+(?:[.-]\d(?!\d))?)/i)?.[1].replace("-", ".");

// Which model fills a cloud version's column, most preferred first.
const FLAGSHIP = { Claude: [/opus/, /sonnet/, /fable/], OpenAI: [/^gpt-[\d.]+$/, /astra/, /sol/, /terra/], Gemini: [/pro-preview$/, /pro/, /flash(-preview)?$/, /flash/] };

// Local families get one column per version number. It is filled by the model the dashboard row shows,
// or else by the one closest to 27B.
function mainVersions(all, name) {
  const list = listedVersions(all, name);
  const latest = mainModel(name);
  if (!LOCAL_FAMILIES.includes(name)) {
    const rank = m => m === latest ? -1 : (i => i < 0 ? 99 : i)((FLAGSHIP[name] || []).findIndex(p => p.test(m.id)));
    const key = m => versionNumber(m) || m.id;
    return list.filter(m => list.filter(o => key(o) === key(m)).sort((x, y) => rank(x) - rank(y))[0] === m)
      .sort((x, y) => (y === latest) - (x === latest) || (versionNumber(y) || 0) - (versionNumber(x) || 0));
  }
  const distance = m => m === latest ? -1 : Math.abs(Math.log((parseFloat(m.id.match(/-E?(\d+(\.\d+)?)B/i)?.[1]) || 0.001) / 27));
  return list.filter(m => versionNumber(m) &&
    list.filter(o => versionNumber(o) === versionNumber(m)).sort((x, y) => distance(x) - distance(y))[0] === m)
    .sort((x, y) => versionNumber(y) - versionNumber(x));
}

// Same model line across generations: "Qwen3.6-27B" follows "Qwen3.5-27B".
const officialLine = id => id.replace(/^(\D+?)\d+(\.\d+)?/, "$1#");

function billions(x) {
  const found = x.size?.match(/^E?(\d+(?:\.\d+)?)([MBT])$/i);
  return found ? found[1] * { M: 0.001, B: 1, T: 1000 }[found[2].toUpperCase()] : 0;
}
// Real 4-bit (Q4_K_M) file sizes in GB, measured on Hugging Face (unsloth and bartowski copies), 30 Dec 2026.
// Versions not listed here get a rough estimate (0.6 GB per billion parameters), marked as such.
const FILE_GB = {
  "qwen4-35b-a3b": 35, "qwen3.8-27b": 17, "qwen3.6-27b": 17, "qwen3.5-9b": 6,
  "gemma-4-12b": 7, "gemma-3-27b": 17, "gemma-2-27b": 17,
  "nemotron-3.5-lightning-30b-a3b": 25, "nemotron-3-nano-30b-a3b": 25, "nemotron-nano-12b-v2": 8
};
const memoryGB = m => FILE_GB[m.id.toLowerCase()] ?? Math.ceil(billions(m) * 0.6);
// A computer size that holds the model and leaves about 6 GB for the system and the conversation.
// 0 when the model's size is unknown, Infinity when it needs server hardware.
const ramGB = m => memoryGB(m) ? [8, 16, 32, 64, 128, 256, 512].find(size => size >= memoryGB(m) + 6) ?? Infinity : 0;
const ramText = m => ramGB(m) === Infinity ? "Server hardware" : ramGB(m) ? ramGB(m) + " GB" : "See official page";

function officialHighlights(m, all) {
  const list = [], size = billions(m), sizes = all.map(billions).filter(v => v > 0);
  const active = m.id.match(/-A(\d+(?:\.\d+)?)B/i)?.[1];
  if (active && size) list.push("Faster for its size: uses " + active + "B of " + m.size.replace(/^E/i, "") + " at a time");
  const differ = new Set(sizes).size > 1; // no size contest when all match
  if (differ && size === Math.max(...sizes)) list.push("Largest, for the hardest tasks");
  if (differ && size === Math.min(...sizes)) list.push("Smallest and lightest");
  const longest = Math.max(...all.map(x => x.context || 0));
  if (m.context === longest && all.some(x => x.context && x.context < longest)) list.push("Reads the longest documents");
  [["image", "Understands images"], ["audio", "Understands speech and sound"]].forEach(([input, label]) => {
    if (m.inputs.includes(input) && !all.every(x => x.inputs.includes(input))) list.push(label);
  });
  if (m.downloads === Math.max(...all.map(x => x.downloads || 0))) list.push("Most popular");
  if (!list.length) list.push("Accepts " + m.inputs.join(", "));
  return list.slice(0, 3);
}

// The family and version number only, without sub-model names.
function versionLabel(name, m) {
  const prefix = { Qwen: "Qwen", OpenAI: "GPT-" }[name] ?? name + " ";
  return versionNumber(m) ? prefix + versionNumber(m) : m.name;
}

function versionTable(all, name) {
  const latest = mainModel(name) || all[0]; // the same model the dashboard row shows
  const change = (m, i) => {
    const before = all[i + 1];
    if (!before) return '<span class="muted">No earlier version</span>';
    const { better, worse } = tradeoffs(m, before);
    if (free && ramGB(m) && ramGB(before) && ramGB(m) !== ramGB(before))
      (ramGB(m) < ramGB(before) ? better : worse).push(`RAM: ${ramText(before)} → ${ramText(m)}`);
    const points = (items, mark, kind) => items.map(t => `<li class="${kind}"><span aria-hidden="true">${mark}</span> ${esc(t)}</li>`).join("");
    return `<small class="muted">vs ${esc(label(before))}</small>${better.length || worse.length
      ? `<ul class="points">${points(better, "✓", "good")}${points(worse, "✕", "bad")}</ul>`
      : "Same listed specs"}`;
  };
  const label = m => versionLabel(name, m);
  const highlights = m => (m.hf ? officialHighlights(m, all) : standouts(m, all)).map(t => `<li>★ ${esc(t)}</li>`).join("");
  const price = value => value > 0 ? money(value) : '<span class="muted">Not listed</span>';
  const free = LOCAL_FAMILIES.includes(name);
  const head = all.map(m => `<th scope="col"${m.id === latest.id ? ' class="latest"' : ""}>${esc(label(m))}
    ${m.id === latest.id ? '<span class="badge running">Latest</span>' : ""}${isNew(m) ? '<span class="badge new">New</span>' : ""}${m.manual ? '<span class="badge old">Added by hand</span>' : ""}${m.deprecated ? '<span class="badge old">Deprecated</span>' : ""}
    <small class="muted">${day(m)}</small>${m.hf ? `<small><a href="https://huggingface.co/${esc(m.repo)}" target="_blank" rel="noopener">Official page</a></small>` : ""}</th>`).join("");
  const row = (label, cell) => `<tr><th scope="row">${label}</th>${all.map((m, i) => `<td${m.id === latest.id ? ' class="latest"' : ""}>${cell(m, i)}</td>`).join("")}</tr>`;
  return `<div class="vtable-scroll" tabindex="0"><table class="vtable" style="width:${150 + all.length * 230}px">
    <thead><tr><td></td>${head}</tr></thead>
    <tbody>
      ${row("Best for", m => esc(m.about || (m.hf ? `Open ${/^[\dE]/.test(m.size) ? m.size.toUpperCase() + " " : ""}model for ${m.inputs.join(", ")}` : "No description listed")))}
      ${row("Stands out", (m, i) => highlights(m) ? `<ul class="chips">${highlights(m)}</ul>` : esc(against(m, all[i ? 0 : 1] && { ...all[i ? 0 : 1], name: label(all[i ? 0 : 1]) })))}
      ${row("Change from previous", change)}
      ${free ? row("Price", () => "Free") : ""}
      ${free ? "" : row("Input $/1M", m => price(m.priceIn))}
      ${free ? "" : row("Output $/1M", m => price(m.priceOut))}
      ${free ? "" : row("RAM needed", () => '<b>0 GB extra</b><small class="muted">Runs on the company\'s servers</small>')}
      ${free ? row("RAM needed", m => {
        const known = ramGB(m) && ramGB(m) !== Infinity;
        return known ? `<b>${ramText(m)}</b><small class="muted">Recommended computer RAM</small>` : ramText(m);
      }) : ""}
      ${row("Context", m => m.context ? tokensText(m.context) : m.hf ? "See official page" : "Not listed")}
      ${row("Accepts", m => esc(m.inputs.join(", ")))}
    </tbody>
  </table></div>`;
}

const details = $("details");

// Opening a family marks its releases as seen.
function openDetails(name) {
  const family = FAMILIES[name];
  if (!family) return;
  const all = familyModels(name);
  details.innerHTML = `
    <div class="details-head">
      <button class="back" autofocus>← Back to dashboard</button>
      <div><h2 id="details-title">${esc(name)} versions</h2></div>
    </div>
    ${family.notice ? `<p class="notice">${esc(family.notice)}</p>` : ""}
    ${all.length
      ? `${versionTable(mainVersions(all, name), name)}`
      : '<p class="feed-note">Releases are not available yet. Check your internet connection, then press Refresh.</p>'}`;
  details.showModal();
  all.forEach(m => seen.add(m.id));
  store(SEEN_KEY, [...seen]);
  markRows();
}

// Puts the newest listed release in the Version column. Until the list loads, data.js values stay.
function showLatest(row) {
  const latest = mainModel(row.dataset.model);
  if (!latest) return;
  const [, , version, params] = row.cells;
  const tag = version.querySelector(".tag");
  (tag || version).textContent = versionLabel(row.dataset.model, latest);
  version.title = `Newest general-purpose release, ${new Date(latest.created).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
  // The old size and family label described the previous version. Sizes are only known when the name states one.
  const sample = window.DASHBOARD_DATA?.models.find(m => m.name === row.dataset.model);
  params.textContent = sample?.type === "cloud" ? sample.params : latest.name.match(/\b\d+(\.\d+)?B\b/)?.[0] ?? "—";
  row.querySelector(".model small")?.remove();
}

// Latest version and new-release counts on the table rows, and the "last checked" line on the comparison page.
function markRows() {
  document.querySelectorAll("#models tr[data-model]").forEach(row => {
    showLatest(row);
    row.querySelector(".badge.new")?.remove();
    const count = familyModels(row.dataset.model).filter(isNew).length;
    if (count) row.querySelector(".name").insertAdjacentHTML("afterend", `<span class="badge new">${count} new</span>`);
  });
  const when = feed ? new Date(feed.fetchedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null;
  const status = $("feed-status"); // only the comparison page shows it
  if (status) status.textContent = feedFailed
    ? (when ? `Could not check for releases; showing the list from ${when}` : "Could not check for new releases")
    : (when ? `Releases checked ${when}` : "Checking for new releases…");
  // The header shows the last successful model check, not the sample data's date.
  const header = $("updated");
  if (header) header.textContent = when ? when + (feedFailed ? " (latest check failed)" : "") : (feedFailed ? "check failed" : "checking…");
  window.onReleases?.();
}

async function checkReleases() {
  try {
    const response = await fetch(FEED_URL, { cache: "no-store" });
    if (!response.ok) throw new Error(response.status);
    const families = slim(await response.json());
    if (!Object.values(families).some(list => list.length)) throw new Error("empty catalogue");
    await addOfficial(families);
    feed = { fetchedAt: Date.now(), families };
    feedFailed = false;
    store(FEED_KEY, feed);
  } catch {
    feedFailed = true;
  }
  markRows();
}

// The name is a real button, so keyboard users get the same action as a row click.
$("models")?.addEventListener("click", e => {
  const row = e.target.closest("tr[data-model]");
  if (row) openDetails(row.dataset.model);
});
// A click on the backdrop targets the dialog itself.
details?.addEventListener("click", e => {
  if (e.target === details || e.target.closest(".back")) details.close();
});

markRows();
checkReleases();
setInterval(checkReleases, 10 * 60 * 1000);
// Browsers slow timers in background tabs, so also check when the tab is looked at again.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && Date.now() - (feed?.fetchedAt || 0) > 10 * 60 * 1000) checkReleases();
});
$("refresh").addEventListener("click", checkReleases);
