// Agentic Web Inspector — fetch a published agent site and check it against the
// Worldwide Agentic Web MVP profile (0.3) in the visitor's browser.
//
// It reads only public files, with a cross-origin GET, so a check that succeeds also
// proves that the site serves those files with browser-readable CORS headers. It never
// runs the network, never sends a key, and never writes anything to the site.

const report = document.querySelector("#report");
const form = document.querySelector("#inspector-form");
const input = document.querySelector("#network-url");

/**
 * One line of the report.
 *
 * @param {string} verdict "pass", "warn" or "fail".
 * @param {string} what The check.
 * @param {string} detail What was found.
 * @param {string} why Why it matters, when that is not obvious.
 */
function addCheck(verdict, what, detail, why = "") {
  const row = document.createElement("div");
  row.className = "check";
  const label = document.createElement("span");
  label.className = `verdict ${verdict}`;
  label.textContent = verdict.toUpperCase();
  const body = document.createElement("div");
  body.className = "what";
  body.textContent = what;
  const small = document.createElement("small");
  small.textContent = why ? `${detail} — ${why}` : detail;
  body.append(small);
  row.append(label, body);
  report.append(row);
}

/**
 * A heading inside the report.
 *
 * @param {string} text The heading.
 */
function addHeading(text) {
  const heading = document.createElement("h3");
  heading.textContent = text;
  report.append(heading);
}

/**
 * Fetch a public file and report its status.
 *
 * @param {string} url The address.
 * @return {Promise<object>} status, ok, text and contentType.
 */
async function fetchPublic(url) {
  const started = performance.now();
  try {
    const response = await fetch(url, { cache: "no-store", mode: "cors" });
    const text = await response.text();
    return {
      url,
      status: response.status,
      ok: response.ok,
      text,
      contentType: response.headers.get("content-type") || "",
      ms: Math.round(performance.now() - started),
    };
  } catch (error) {
    return { url, status: 0, ok: false, text: "", error: String(error), ms: Math.round(performance.now() - started) };
  }
}

/**
 * Split a network URL into the site base and the network name (spec §3.2 step 1).
 *
 * @param {string} raw The URL the visitor typed.
 * @return {object} base, name, origin or an error.
 */
function resolve(raw) {
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    return { error: "That is not a URL. Paste the full address, starting with https://." };
  }
  if (!["https:", "http:"].includes(url.protocol)) {
    return { error: "Only http and https addresses can be checked." };
  }
  if (url.protocol === "http:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    return { error: "A public site must use https; http is only acceptable for local development (spec §3.3)." };
  }
  const parts = url.pathname.split("/").filter(Boolean);
  const name = parts.pop();
  if (!name) {
    return { error: "The URL must end with the network name, such as https://shop.example/miso_and_co." };
  }
  const base = new URL(url.href);
  base.pathname = `/${parts.join("/")}${parts.length ? "/" : ""}`;
  base.search = "";
  base.hash = "";
  return { base: base.href, name: decodeURIComponent(name), origin: url.origin };
}

/**
 * Check that a tool reference resolves inside the network.
 *
 * @param {Array} agents The network's agents.
 * @param {string} reference A tool reference.
 * @param {Array} allowedPeers The manifest's allowed peer origins.
 * @return {object} ok and why.
 */
function resolveTool(agents, reference, allowedPeers) {
  if (typeof reference !== "string") {
    return { ok: false, why: "a tool entry that is not a string" };
  }
  if (agents.some((agent) => agent.name === reference)) {
    return { ok: true, why: "internal agent" };
  }
  if (/^https?:\/\//.test(reference)) {
    const origin = new URL(reference).origin;
    if (allowedPeers.includes(origin)) {
      return { ok: true, why: `peer network on ${origin}, allowed` };
    }
    return { ok: false, why: `peer on ${origin}, which allowed_peers does not list — the runtime would refuse it` };
  }
  return { ok: false, why: "neither an agent in this network nor a URL" };
}

/**
 * Run every check for one URL.
 *
 * @param {string} raw The URL the visitor typed.
 */
async function inspect(raw) {
  report.textContent = "";
  const target = resolve(raw);
  if (target.error) {
    addHeading("Could not start");
    addCheck("fail", "Network URL", target.error);
    return;
  }
  addHeading(`${target.name} on ${target.origin}`);

  // 1. Manifest.
  const manifestUrl = new URL("agent-manifest.json", target.base).href;
  const manifestFetch = await fetchPublic(manifestUrl);
  if (!manifestFetch.ok) {
    addCheck("fail", "agent-manifest.json", manifestFetch.error
      ? `the request failed: ${manifestFetch.error}`
      : `HTTP ${manifestFetch.status} in ${manifestFetch.ms} ms`);
    addCheck("warn", "CORS", "not established", "a failed fetch may also be a missing Access-Control-Allow-Origin");
    return;
  }
  addCheck("pass", "agent-manifest.json", `HTTP ${manifestFetch.status} · ${manifestFetch.ms} ms · ${manifestFetch.contentType || "no content type"}`);

  let manifest;
  try {
    manifest = JSON.parse(manifestFetch.text);
  } catch {
    addCheck("fail", "Manifest is JSON", "the file did not parse as JSON");
    return;
  }
  addCheck("pass", "Manifest is JSON", `${manifestFetch.text.length.toLocaleString("en-US")} bytes`);

  // 2. The network, by exact name.
  const networks = Array.isArray(manifest.networks) ? manifest.networks : [];
  if (!networks.length) {
    addCheck("fail", "networks[]", "the manifest lists no networks");
    return;
  }
  const entry = networks.find((network) => network.name === target.name);
  if (!entry) {
    addCheck("fail", "Exact network name", `the URL names "${target.name}" but the manifest lists ${networks.map((n) => n.name).join(", ")} — a caller must fail rather than pick another`);
    return;
  }
  addCheck("pass", "Exact network name", `"${target.name}" is listed`);

  const missing = ["front_man", "hocon"].filter((field) => !entry[field]);
  addCheck(missing.length ? "fail" : "pass", "Required manifest fields", missing.length ? `missing ${missing.join(", ")}` : `front_man "${entry.front_man}", hocon "${entry.hocon}"`);

  const router = manifest.llm_router || {};
  const routerOk = router.mock === true || Boolean(router.base_url);
  addCheck(routerOk ? "pass" : "fail", "Inference (§4)", router.publisher_funded ? `site-funded ${router.base_url}` : router.mock ? "mock mode" : `BYOK via ${router.base_url || "nothing"}`);

  const policy = manifest.peer_policy || {};
  addCheck(policy.mode === "closed" ? "pass" : "warn", "Peer policy", `mode "${policy.mode || "missing"}"`, policy.mode === "closed" ? "a closed policy lists exactly who may be contacted" : "an open policy lets the network ask any origin");

  const allowedPeers = Array.isArray(manifest.allowed_peers) ? manifest.allowed_peers : [];
  addCheck("pass", "allowed_peers", allowedPeers.length ? allowedPeers.join(" · ") : "none — this network contacts no other origin");

  const actions = manifest.actions || {};
  addCheck(actions.bridge ? "pass" : "warn", "Action bridge", actions.bridge || "none", actions.bridge ? "other sites load this page in a hidden frame to run this site's shared actions" : "without it, a caller must open a popup, and a read-only network is fine");

  // 3. The network definition.
  const networkUrl = new URL(entry.hocon, target.base).href;
  const networkFetch = await fetchPublic(networkUrl);
  if (!networkFetch.ok) {
    addCheck("fail", "Network definition", networkFetch.error ? networkFetch.error : `HTTP ${networkFetch.status}`);
    return;
  }
  addCheck("pass", "Network definition", `HTTP ${networkFetch.status} · ${(networkFetch.text.length / 1024).toFixed(1)} KB · ${networkFetch.contentType || "no content type"}`);

  let network;
  try {
    network = JSON.parse(networkFetch.text);
  } catch {
    addCheck("fail", "Network is JSON", "the resolved definition did not parse");
    return;
  }
  const agents = Array.isArray(network.tools) ? network.tools : [];
  addCheck(agents.length ? "pass" : "fail", "Agents", agents.length ? agents.map((agent) => agent.name).join(", ") : "the definition has no agents");

  const names = new Set();
  let duplicates = 0;
  for (const agent of agents) {
    if (names.has(agent.name)) {
      duplicates += 1;
    }
    names.add(agent.name);
  }
  addCheck(duplicates ? "fail" : "pass", "Unique agent names", duplicates ? `${duplicates} duplicate name(s)` : `${names.size} distinct`);

  addCheck(entry.front_man && names.has(entry.front_man) ? "pass" : "fail", "Front agent resolves", entry.front_man ? `"${entry.front_man}"` : "not named");

  let broken = 0;
  let peers = 0;
  for (const agent of agents) {
    for (const reference of Array.isArray(agent.tools) ? agent.tools : []) {
      const result = resolveTool(agents, reference, allowedPeers);
      if (result.why.includes("peer network")) {
        peers += 1;
      }
      if (!result.ok) {
        broken += 1;
        addCheck("fail", `${agent.name} → ${String(reference).slice(0, 60)}`, result.why);
      }
    }
  }
  addCheck(broken ? "fail" : "pass", "Every tool resolves", broken ? `${broken} unresolved reference(s)` : `${peers} peer reference(s), all allowed`);

  const noModel = agents.filter((agent) => !agent.model_name).length;
  addCheck(!network.llm_config?.model_name ? "warn" : "pass", "Model hint", network.llm_config?.model_name || "none", "the caller's router still decides; the hint only fills an empty setting");

  // 4. Supporting public files.
  const linksFetch = await fetchPublic(new URL("links.json", target.base).href);
  addCheck(linksFetch.ok ? "pass" : "warn", "links.json", linksFetch.ok ? `HTTP ${linksFetch.status}` : "missing — only needed for named peer references");

  if (actions.bridge) {
    const bridgeFetch = await fetchPublic(new URL(actions.bridge, target.base).href);
    addCheck(bridgeFetch.ok ? "pass" : "warn", "Action bridge page", bridgeFetch.ok ? `HTTP ${bridgeFetch.status}` : "the bridge did not load; it may refuse framing or be absent");
  }

  addCheck("pass", "CORS", "the cross-origin reads above succeeded", "the browser read these files from another origin, so the site sends Access-Control-Allow-Origin (spec §3.4)");

  addHeading("What this check cannot see");
  addCheck("warn", "Behaviour at run time", "not exercised", "this tool reads published files only: it does not run the network, so consent cards, confirmation dialogs and the model's answers need the caller's own runtime and key");
  addCheck("warn", "Private data behind actions", "not inspected", "a bridge may read a server or private data; only its caller-origin list is public");
}

form?.addEventListener("submit", (event) => {
  event.preventDefault();
  const raw = input.value.trim();
  if (raw) {
    void inspect(raw);
    const url = new URL(window.location.href);
    url.searchParams.set("url", raw);
    window.history.replaceState(null, "", url);
  }
});

const initial = new URL(window.location.href).searchParams.get("url");
if (initial) {
  input.value = initial;
  void inspect(initial);
} else if (input?.value) {
  void inspect(input.value);
}
