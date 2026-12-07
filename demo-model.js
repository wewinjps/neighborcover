// A scripted model, so the site can be demonstrated with no AI key at all.
//
// It replaces one thing only: the model's answer for a chat step. Everything the answer
// leads to is the real thing — the runtime's agent loop, the sandbox, this site's action
// registry, the consent card, the confirmation dialog, and the two neighbours' own
// published networks fetched from their own origin and run in this browser.
//
// Open the page with ?demo=1 (or press "Try the guided demo"). The page says, on screen,
// that the model is scripted. A visitor with a key is never routed here: the switch below
// matches the placeholder key this module installs for the demo session only.
import { LlmClient } from "./runtime/llm.js";

/** The key value that marks a demo session. Never a real provider key. */
export const DEMO_KEY = "demo-scripted";

/** The name the demo reports as its model, so a trace shows a scripted call. */
const DEMO_MODEL = "neighborcover-scripted-plan/1";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function textOf(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part === "string" ? part : part?.text || "")).join(" ");
  }
  return content == null ? "" : JSON.stringify(content);
}

function lastUserText(messages) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role === "user") return textOf(messages[index].content);
  }
  return "";
}

/** The messages after the last user message: what this turn has done so far. */
function turnOf(messages) {
  let index = messages.length - 1;
  while (index >= 0 && messages[index]?.role !== "user") index -= 1;
  return messages.slice(index + 1);
}

function toolMessages(messages) {
  return messages.filter((message) => message?.role === "tool" && message.name);
}

function lastToolMessage(messages, name) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role === "tool" && (!name || message.name === name)) return message;
  }
  return null;
}

/** Parse a tool result string as JSON, when it is JSON. */
function asJson(text) {
  try {
    return JSON.parse(text);
  } catch {}
  const start = String(text || "").indexOf("{");
  const end = String(text || "").lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(String(text).slice(start, end + 1));
    } catch {}
  }
  return null;
}

/** Depth-first search for the first object that satisfies the test. */
function deepFind(value, test, seen = new Set()) {
  if (!value || typeof value !== "object" || seen.has(value)) return null;
  seen.add(value);
  if (test(value)) return value;
  for (const child of Array.isArray(value) ? value : Object.values(value)) {
    const found = deepFind(child, test, seen);
    if (found) return found;
  }
  return null;
}

/** The payload of a tool result, wherever the runtime put it. */
function resultJson(text) {
  const parsed = asJson(text);
  return parsed || null;
}

function readGaps(messages) {
  const message = lastToolMessage(messages, "website_get_store_state");
  if (!message) return null;
  const found = deepFind(resultJson(message.content), (node) => Array.isArray(node.gaps));
  return found ? found.gaps : null;
}

function pickGap(messages) {
  const gaps = readGaps(messages);
  if (!gaps || !gaps.length) return null;
  const counter = gaps.find((gap) => gap.role === "counter") || gaps[0];
  return counter;
}

const won = (value) => `₩${Number(value).toLocaleString("en-US")}`;

/* ── peer shop level: the neighbour's own assistant ─────────────────────────── */

function parseWindow(text) {
  const date = (String(text).match(/\b(\d{4}-\d{2}-\d{2})\b/) || [])[1];
  const hours = String(text).match(/\b(\d{1,2}:\d{2})\s*(?:-|–|—|to)\s*(\d{1,2}:\d{2})\b/);
  const role = (String(text).match(/\b(counter|stock|delivery)\b/i) || [])[1];
  if (!date || !hours || !role) return null;
  const pad = (value) => (value.length === 4 ? `0${value}` : value);
  return { date, from: pad(hours[1]), to: pad(hours[2]), role: role.toLowerCase() };
}

function shopName(messages) {
  const message = lastToolMessage(messages, "website_get_shop_state");
  const text = message ? message.content : "";
  const match = String(text).match(/"name"\s*:\s*"([^"]+)"/);
  return match ? match[1] : "this shop";
}

function planPeer(messages) {
  const turn = turnOf(messages);
  const called = new Set(turn.filter((m) => m?.role === "tool").map((m) => m.name));
  if (!called.has("website_get_shop_state")) {
    return { call: "website_get_shop_state", args: {} };
  }
  if (!called.has("website_get_availability")) {
    const window = parseWindow(lastUserText(messages));
    if (!window) {
      return { text: "I need the date as YYYY-MM-DD, the hours as HH:MM-HH:MM and the role." };
    }
    return { call: "website_get_availability", args: window };
  }
  const message = lastToolMessage(turn, "website_get_availability");
  const payload = resultJson(message ? message.content : "");
  const offers = (deepFind(payload, (node) => Array.isArray(node.offers)) || {}).offers || [];
  const name = shopName(messages);
  if (!offers.length) {
    const reason = (deepFind(payload, (node) => typeof node.reason === "string") || {}).reason;
    return { text: `${name}: nobody is published as free for that window. ${reason || ""}`.trim() };
  }
  const offer = offers[0];
  const extra = offers.length > 1 ? ` (${offers.length} people free here)` : "";
  return {
    text: [
      `Free: ${offer.staff_label} at ${name} for ${offer.from}-${offer.to} as ${offer.role_label || offer.role}.${extra}`,
      `label: ${offer.staff_label}`,
      `rate_krw: ${offer.rate_krw}`,
      `quote_id: ${offer.quote_id}`,
      `condition: ${offer.condition || "none"}`,
    ].join("\n"),
  };
}

/* ── broker level: the agent that talks to both neighbours ──────────────────── */

function remoteTools(tools) {
  return (tools || []).filter((tool) => /miso|haneul/i.test(tool?.function?.name || ""));
}

function shopLabelOf(toolName) {
  return /miso/i.test(toolName) ? "Miso & Co. Bakery" : "Haneul Pharmacy";
}

function peerAnswer(content) {
  const parsed = asJson(content);
  if (parsed && typeof parsed.text === "string") return parsed.text;
  return String(content || "");
}

function planBroker(messages, tools) {
  const turn = turnOf(messages);
  const called = new Set(turn.filter((m) => m?.role === "tool").map((m) => m.name));
  const remotes = remoteTools(tools);
  const next = remotes.find((tool) => !called.has(tool.function.name));
  if (next) {
    const request = lastUserText(messages);
    return {
      call: next.function.name,
      args: {
        request: `${request} Give the staff label, the hourly rate in won, the quote id and any condition.`,
      },
    };
  }
  const blocks = [];
  for (const tool of remotes) {
    const message = lastToolMessage(turn, tool.function.name);
    const answer = message ? peerAnswer(message.content) : "No answer.";
    blocks.push(`${shopLabelOf(tool.function.name)}\n${answer}`);
  }
  return { text: blocks.join("\n\n") };
}

/* ── top level: Haebom Mart's own assistant ─────────────────────────────────── */

function quoteBlocks(text) {
  const quotes = [];
  for (const block of String(text).split(/\n\s*\n/)) {
    const label = (block.match(/label:\s*([^\n]+)/i) || [])[1];
    const rate = (block.match(/rate_krw:\s*([\d,]+)/i) || [])[1];
    const quoteId = (block.match(/quote_id:\s*([A-Za-z0-9-]+)/i) || [])[1];
    if (!label || !rate || !quoteId) continue;
    const neighborId = /miso/i.test(quoteId) ? "miso" : /haneul/i.test(quoteId) ? "haneul" : (/miso/i.test(block) ? "miso" : "haneul");
    const condition = (block.match(/condition:\s*([^\n]+)/i) || [])[1];
    quotes.push({
      neighbor_id: neighborId,
      shop: neighborId === "miso" ? "Miso & Co. Bakery" : "Haneul Pharmacy",
      label: label.trim(),
      rate_krw: Number(String(rate).replace(/,/g, "")),
      quote_id: quoteId.trim(),
      condition: condition ? condition.trim() : "",
    });
  }
  return quotes;
}

function planTop(messages, tools) {
  const turn = turnOf(messages);
  const done = turn.filter((message) => message?.role === "tool");
  const user = lastUserText(messages);
  const names = new Set(done.map((message) => message.name));
  const available = new Set((tools || []).map((tool) => tool?.function?.name));
  const brokerMessage = lastToolMessage(turn, "neighbor_broker");
  const quotes = brokerMessage ? quoteBlocks(peerAnswer(brokerMessage.content)) : quotesFromHistory(messages);
  const gap = pickGap(messages);
  const wantsRecord = /record|confirm|book it|go ahead/i.test(user) && quotes.length > 0;
  const wantsAsk = /ask|neighbour|neighbor|cover|compare|quote|cost|who/i.test(user);

  // A turn that needs the board reads it first, exactly as the instructions ask: a
  // request is always checked against a fresh read of this turn.
  if (!names.has("website_get_store_state") && (wantsRecord || wantsAsk) && available.has("website_get_store_state")) {
    return { call: "website_get_store_state", args: {} };
  }

  if (names.has("website_get_store_state") && !names.has("neighbor_broker") && !names.has("website_record_cover_request")) {
    if (wantsRecord && gap && available.has("website_record_cover_request")) {
      const cheapest = [...quotes].sort((a, b) => a.rate_krw - b.rate_krw)[0];
      return {
        call: "website_record_cover_request",
        args: {
          shift_id: gap.shift_id,
          neighbor_id: cheapest.neighbor_id,
          staff_label: cheapest.label,
          rate_krw: cheapest.rate_krw,
          quote_id: cheapest.quote_id,
        },
      };
    }
    if (wantsAsk && gap && available.has("neighbor_broker") && !names.has("website_record_cover_request")) {
      return {
        call: "neighbor_broker",
        args: {
          request: `Cover for the ${gap.role_label || gap.role} on ${gap.date}, ${gap.gap_from}-${gap.gap_to}. Compare both neighbours: who is free, at what hourly rate in won, the quote id and any condition.`,
        },
      };
    }
  }

  if (names.has("website_record_cover_request")) {
    const message = lastToolMessage(turn, "website_record_cover_request");
    const payload = resultJson(message ? message.content : "");
    const refused = (deepFind(payload, (node) => node.ok === false) || {}).reason;
    if (refused) return { text: `The board refused that request: ${refused}` };
    const request = deepFind(payload, (node) => node.ok === true && node.request && typeof node.request === "object")?.request
      || deepFind(payload, (node) => typeof node.id === "string" && /^REQ-/.test(node.id))
      || {};
    const receipt = deepFind(payload, (node) => typeof node.receipt === "string")?.receipt || "";
    return {
      text: [
        `Recorded **${request.id || "the request"}**${receipt ? ` (receipt \`${receipt}\`)` : ""} on your board${request.quote_id ? ` against quote \`${request.quote_id}\`` : ""}.`,
        "",
        "That is a request, not a booking: the gap stays open here until the neighbour's own shop confirms the hold on its site.",
      ].join("\n"),
    };
  }

  if (names.has("neighbor_broker") && quotes.length) {
    const cheapest = [...quotes].sort((a, b) => a.rate_krw - b.rate_krw)[0];
    const rows = quotes.map(
      (quote) => `| ${quote.shop} | ${quote.label} | ${won(quote.rate_krw)}/h | \`${quote.quote_id}\` |`,
    );
    return {
      text: [
        "Both neighbours' own agents answered. Neither of them can book anyone — each says who is published as free, and what it costs.",
        "",
        "| Shop | Staff label | Rate | Quote |",
        "| --- | --- | --- | --- |",
        ...rows,
        "",
        `${cheapest.shop} is the cheaper quote at ${won(cheapest.rate_krw)} an hour, inside your band. Say **record it** and I will put the request on the board — the neighbour's own shop still confirms the hold on its site.`,
      ].join("\n"),
    };
  }

  if (names.has("website_get_store_state")) {
    const gaps = readGaps(messages) || [];
    const lines = gaps.map(
      (item) => `- **${item.day}**, ${item.gap_from}–${item.gap_to} (${item.role_label || item.role}) — ${item.reason || "uncovered"}`,
    );
    return {
      text: [
        `You have **${gaps.length} open gap${gaps.length === 1 ? "" : "s"}** on the board:`,
        "",
        ...lines,
        "",
        "Shall I ask both neighbours whether they can cover one, and what they charge?",
      ].join("\n"),
    };
  }

  const lastTool = done[done.length - 1];
  if (lastTool && String(lastTool.content).startsWith("The user declined")) {
    return { text: "Understood — no contact with that shop. Nothing was sent." };
  }
  if (!done.length && available.has("website_get_store_state")) {
    return { call: "website_get_store_state", args: {} };
  }
  return { text: "I read the page and the neighbours' published networks. Ask me where you are short, or which neighbour can cover a gap." };
}

/** Quote rows the assistant itself printed in an earlier turn (the board keeps no copy). */
function quotesFromHistory(messages) {
  const found = [];
  for (const message of messages) {
    const text = textOf(message.content);
    if (!text) continue;
    const rows = text.match(/\|\s*(Miso & Co\. Bakery|Haneul Pharmacy)\s*\|\s*([^|]+?)\s*\|\s*₩?([\d,]+)\s*\/h\s*\|\s*`?([A-Za-z0-9-]+)`?\s*\|/g) || [];
    for (const row of rows) {
      const parts = row.split("|").map((part) => part.trim());
      const shop = parts[1];
      if (found.some((quote) => quote.quote_id === parts[4])) continue;
      found.push({
        neighbor_id: /miso/i.test(shop) ? "miso" : "haneul",
        shop,
        label: parts[2],
        rate_krw: Number(parts[3].replace(/[₩,\/h\s]/g, "")),
        quote_id: parts[4].replace(/`/g, ""),
      });
    }
  }
  return found;
}

/* ── the scripted client ────────────────────────────────────────────────────── */

function toolNames(tools) {
  return (tools || []).map((tool) => tool?.function?.name || "");
}

function choosePlan(messages, tools) {
  const names = toolNames(tools);
  if (names.includes("website_get_availability") || names.includes("website_get_shop_state")) {
    return planPeer(messages);
  }
  if (remoteTools(tools).length) return planBroker(messages, tools);
  return planTop(messages, tools);
}

let callCounter = 0;

async function streamText(text, onContentDelta, signal) {
  if (!onContentDelta) return;
  for (let index = 0; index < text.length; index += 12) {
    if (signal?.aborted) return;
    onContentDelta(text.slice(index, index + 12));
    await sleep(12);
  }
}

async function scriptedChat({ model, messages, tools, origin, parentSpan, onContentDelta, signal }) {
  const span = this.trace?.start("model_call", {
    parent: parentSpan,
    origin,
    model: DEMO_MODEL,
    mock: true,
    routerHost: "scripted-plan",
    endpoint: "browser://neighborcover-demo",
    keySource: "none: scripted demo plan",
    toolNames: toolNames(tools),
  });
  try {
    const plan = choosePlan(messages || [], tools || []);
    await sleep(320);
    if (signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
    if (plan.call) {
      callCounter += 1;
      const toolCalls = [
        {
          id: `call_demo_${callCounter}`,
          type: "function",
          function: { name: plan.call, arguments: JSON.stringify(plan.args || {}) },
        },
      ];
      this.trace?.end(span, {
        finishReason: "tool_calls",
        contentChars: 0,
        toolCalls: [plan.call],
        usage: null,
        mock: true,
        verifiedReal: false,
        respModel: DEMO_MODEL,
        routeKind: "scripted-plan",
      });
      return { content: "", toolCalls, finishReason: "tool_calls", usage: null, model: DEMO_MODEL };
    }
    await streamText(plan.text || "", onContentDelta, signal);
    this.trace?.end(span, {
      finishReason: "stop",
      contentChars: (plan.text || "").length,
      toolCalls: [],
      usage: null,
      mock: true,
      verifiedReal: false,
      respModel: DEMO_MODEL,
      routeKind: "scripted-plan",
    });
    return { content: plan.text || "", toolCalls: [], finishReason: "stop", usage: null, model: DEMO_MODEL };
  } catch (error) {
    this.trace?.fail(span, error);
    throw error;
  }
}

let installed = false;

/** Route this demo session's model calls to the scripted plan. Idempotent. */
export function installScriptedModel() {
  if (installed) return;
  installed = true;
  const original = LlmClient.prototype.chat;
  LlmClient.prototype.chat = function chat(request) {
    if (this.apiKey === DEMO_KEY) return scriptedChat.call(this, request || {});
    return original.call(this, request);
  };
}

/** True when this page load asked for the demo. */
export function demoRequested() {
  const params = new URLSearchParams(location.search);
  return params.get("demo") === "1";
}
