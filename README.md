# NeighborCover

**A shift-cover network made only of shops' own websites — no marketplace, no shared database, no platform fee.**

NeighborCover is an entry for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/) (Cognizant, with the MIT NANDA programme, Mozilla Otari and AWS). It is built to the [Minimum Viable Specification for a Worldwide Agentic Web, MVP profile 0.3](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md).

- **Live site:** https://wewinjps.github.io/neighborcover/
- **Inspector tool:** https://wewinjps.github.io/neighborcover/inspector.html
- **Published network:** `https://wewinjps.github.io/neighborcover/neighborcover`
- **Peer shops:** `https://raw.githack.com/wewinjps/neighborcover/main/peer/miso/miso_and_co` and `…/peer/haneul/haneul_pharmacy` (served from raw.githack.com, a second origin)

**No key? Press “Try the guided demo”.** The page runs the whole loop with a scripted
model plan instead of an LLM: the plan only chooses which tool to call, and every call it
chooses runs for real — this site's actions, the confirmation dialog, the consent card, and
both neighbours' published networks fetched from their own origin. The page says so on
screen, and the demo is never used when a key is present.

---

## The problem

A neighbourhood shop loses a shift — a school pickup, a sick day, a delivery nobody
picked up. Today the shift goes to a staffing marketplace. The marketplace holds the
relationship, the worker's data and a fee, and the shop's own schedule becomes a
second-class record. Small shops end up on a dozen platforms, each holding a copy of
something that belongs to the shop.

The agentic web offers a different shape: **each shop keeps its own site, its own data
and its own agent, and the agents talk to each other.** No registry, no aggregator, no
server-side agent runtime. A browser is the container, and the manager is still the one
who decides.

## What it does

1. The manager opens **Haebom Mart's own site** and its board shows one evening gap:
   Thursday, 18:00–20:00, counter.
2. The manager asks the shop's assistant: *"Ask both neighbours who can cover Thursday
   evening, and what it costs."*
3. The assistant reads the board through `website_get_store_state`, then delegates to
   `neighbor_broker`, which names two neighbouring shops by their **network URLs**.
4. The browser shows a **consent card** — origin, purpose, first 140 characters of the
   request — before any contact. On Allow, the caller fetches each neighbour's
   `agent-manifest.json`, network definition and `links.json`, and runs that shop's graph
   **in this browser**, on the manager's key, under this site's limits.
5. Each neighbour's own action bridge answers `get_availability` from its own published
   data, and returns a staff label, an hourly rate and a quote id.
6. The manager sees both quotes, confirms one, and the page records the request with a
   receipt. The neighbour's own shop confirms the hold on its own site — **neither agent
   can commit the other.**

## Why it is a non-obvious use of an agentic site

Most agentic-site demos are a shop's chat assistant. NeighborCover makes the site itself
the unit of a **federation of equals**:

- **Quote, not booking.** A neighbour's agent can publish availability but cannot commit
  a person. Commitment stays with the shop that owns the person, on its own site.
- **The trust boundary is the product.** What crosses the wire is the date, the hours,
  the role and the rate — never a staff name, a customer, a phone number or a basket.
  Each shop publishes exactly the fields it chose, and nothing else leaves its origin.
- **No middleman to trust.** There is no platform to sign up to and no shared database
  to breach. Two independent static sites are enough.
- **The manager stays the decider.** Reads run freely; the one write needs a confirmation
  dialog built from the page's own rules, and the dialog's check is the same function the
  write runs.

## Architecture

```
Browser (the manager's)
┌─────────────────────────────────────────────────────────────────────┐
│  Haebom Mart site (GitHub Pages)                                    │
│  ┌───────────────────────────┐   consent card (origin + request)    │
│  │ haebom_manager            │──────────────┐                       │
│  │  ├ website_get_store_state│              │                       │
│  │  ├ website_find_coverage… │              │                       │
│  │  └ neighbor_broker        │              │                       │
│  └───────────────────────────┘              ▼                       │
│         page actions (read / write / irreversible + dialog)         │
│                                    ┌──────────────────────────────┐ │
│                                    │ runtime (nsdeploy, Browser)  │ │
│                                    │ fetches peer manifest,       │ │
│                                    │ network.json, links.json     │ │
│                                    │ runs the peer graph locally  │ │
│                                    └──────────┬───────────────────┘ │
└───────────────────────────────────────────────┼─────────────────────┘
                                                │ CORS GET (public files)
                          ┌─────────────────────┴─────────────────────┐
                          │ Neighbour sites (raw.githack, 2nd origin) │
                          │  miso_and_co        haneul_pharmacy       │
                          │  manifest + network + links + bridge      │
                          │  bridge action: get_availability (read)   │
                          │  answers from the shop's own data module  │
                          └───────────────────────────────────────────┘
```

## The network

| Agent | Job | Tools |
| --- | --- | --- |
| `haebom_manager` (front) | Owns the conversation and the board; decides when to ask a neighbour | `neighbor_broker` + the page's `website_*` tools |
| `neighbor_broker` | Asks one or both neighbouring shops' own agents for a quote | the two peer network URLs |

| Page action | Effect | What it does |
| --- | --- | --- |
| `get_store_state` | read | Shop, clock, seven-day board, gaps, neighbours, policy, recorded requests |
| `find_coverage_gaps` | read | Just the open gaps and the cover rules |
| `check_cover_request` | read | The same check the dialog and the write use, without recording |
| `record_cover_request` | **irreversible** | Records one request; the browser asks the manager first; returns a receipt |
| `cancel_cover_request` | **irreversible** | Cancels a request and reopens the gap |

Peer action: `get_availability` (read) on each neighbour, shared through its
`bridge/bridge-actions.js` with the listed caller origins only.

## Conformance to MVP profile 0.3

| Profile requirement | Where |
| --- | --- |
| §2 Portable network in the Neuro SAN data model | `neighborcover.hocon` → `neighborcover.network.json` (resolved, data-only) |
| §2.1 Identity, agents, schemas, model settings | the same file |
| §3.1 Parse/validate, agent loop, site actions, bounds | `runtime/`, `site-actions.js`, `max_steps: 14` |
| §3.2 Peer loading by exact network name, consent | `neighbor_broker` + `allowed_peers` + `link_labels` |
| §3.3 Minimum public files with CORS | `agent-manifest.json`, `neighborcover.network.json`, `links.json`, `agent-mcp.json`, `.well-known/` |
| §3.4 Browser origin requirements | GitHub Pages + raw.githack send `Access-Control-Allow-Origin` |
| §4 Pluggable inference, BYOK | `llm_router` (Otari hosted) and the settings panel for any OpenAI-compatible router |
| §5 Private context by exception; fail closed | no `sly_data`; every refusal returns `{ok:false, reason}`; peers get only the request text |
| §6 Interoperability checks | Inspector tool + the tests below |

## The Inspector (a tool for the community)

`inspector.html` fetches any published network URL and reports, in the browser, whether
the manifest resolves by exact name, whether the graph's tools resolve, whether each peer
origin is declared, whether the public files are CORS-readable, and what the check cannot
see. It has no dependencies and uploads nothing. Other teams can point it at their own
entry before submitting.

## Run it locally

The browser runtime needs HTTP and CORS, not `file://`:

```shell
node skills/agentify-website/scripts/serve_site.mjs . --port 8080
```

(`skills/agentify-website` is the skill folder from the
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web)
repository. `python3 -m http.server` sends no CORS header, so peers cannot be read.)

To try the assistant, open **⚙ AI model settings** and add a key from Otari
(`https://api.otari.ai/api/v1`, model `alibaba/qwen3.8-flash`) or from any
OpenAI-compatible router under **Advanced settings**. On localhost the runtime also saves
the key in a cookie for that host; afterwards choose **Delete setup** and close the tab.

For a local peer, serve `peer/miso` on another host name (for example
`http://localhost:8081`), add that origin to `allowed_peers` in `agent-manifest.json` and
to the peer's `bridge/bridge-actions.js` `CALLERS`, and rebuild.

## Tests

```shell
node skills/agentify-website/scripts/build_network.mjs neighborcover.hocon --manifest agent-manifest.json --check
node --test "tests/*.test.mjs"
```

The 12 tests cover: the board's shape, dates built from the visitor's clock, recording a
request and its receipt, the second-request refusal, the rate band, the quote-id format,
an unknown neighbour, a covered shift, cancellation reopening the gap, the dialog's check
agreeing with the write, the dialog's terms, and that no personal data appears in what is
sent to a neighbour.

## Files

```
index.html                  the shop's board, the neighbour cards, the assistant
script.js                   the shop's data and its operations (App.page)
site-actions.js             the five actions the runtime exposes as website_* tools
site.js                     mounts the assistant, owns the confirmation dialogs
neighborcover.hocon         the network, in the Neuro SAN model (source of truth)
neighborcover.network.json  built, resolved definition — do not edit by hand
agent-manifest.json         the public index a caller reads
links.json                  publisher-owned peer bindings (none needed here)
bridge/                     the page other agent sites load (written by the build)
inspector.html, inspector.js  the conformance inspector
runtime/                    nsdeploy's browser runtime, copied unchanged
tests/                      node tests
```

## Limits, honestly

- **Static, sample data.** Haebom Mart, its staff and both neighbours are fictional. No
  request reaches a real shop, books a person or moves money.
- **BYOK.** A static page cannot hide a publisher key, so visitors bring their own. The
  neighbour's graph runs on the visitor's key inside the caller's page; the neighbour's
  site never receives it.
- **Read-only peer.** The neighbour shares a read, not a write: a hold is confirmed by
  that shop on its own site. This is deliberate — it keeps commitment with the shop that
  owns the person — and it is also the profile's MVP boundary for cross-site writes.
- **Same host for both peers.** In this demonstration both neighbour networks are served
  from one static host (raw.githack.com) that is a different origin from this page. It has
  to serve HTML with the right content type, because a caller runs the neighbour's action
  bridge in a hidden frame on the neighbour's origin; a CDN that serves `.html` as
  `text/plain` (jsDelivr does) cannot host a bridge. A real deployment gives each shop its
  own domain; the protocol is unchanged.
- **No shared history.** A peer gets only the request text: no chat history, no private
  context.

## Licence

MIT. Sample data and copy by Haebom Studio. The runtime is nsdeploy's, from Cognizant AI
Lab, under its own licence (see `runtime/`).
