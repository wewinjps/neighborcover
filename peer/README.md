# NeighborCover peer shops

Two independent shop websites whose agents answer one question for a neighbouring shop:
**is someone here published as free to cover a shift, and at what rate?**

They are the public half of [NeighborCover](https://github.com/wewinjps/neighborcover),
an entry for the Open Agentic Web Challenge. Each folder is its own agent site with its own
`agent-manifest.json`, network definition, `links.json` and action bridge.

| Shop | Network URL | What it lends |
| --- | --- | --- |
| Miso & Co. Bakery | `https://cdn.jsdelivr.net/gh/wewinjps/neighborcover@main/peer/miso/miso_and_co` | counter & coffee, trays & stock |
| Haneul Pharmacy | `https://cdn.jsdelivr.net/gh/wewinjps/neighborcover@main/peer/haneul/haneul_pharmacy` | counter & till |

Served through jsDelivr so they are a **different origin** from the caller on GitHub Pages,
which is what makes the consent card and the cross-origin CORS check real. In a real
deployment each shop would have its own domain; nothing else changes.

## What a calling shop gets

A read action, `get_availability`, shared through the shop's action bridge:

```
get_availability({date: "2026-12-10", from: "18:00", to: "20:00", role: "counter"})
→ {ok: true, shop: "Miso & Co. Bakery",
   offers: [{staff_label: "B. Kim", rate_krw: 18000,
             quote_id: "MISO-1210-01", free: "18:00–20:00",
             condition: "Available after our 17:00 bake; …"}]}
```

Nothing else is shared. The bridge lists the caller origins it accepts
(`https://wewinjps.github.io` and the two local test origins); any other origin gets
nothing.

The shop's own page also mounts its own assistant, so each site's agent can be used
directly, not only by a neighbour.

## What is never shared

Staff pay and contracts, customer orders, supplier terms. The data module
(`shop-data.js`) holds only what the shop chose to publish: initials, roles, free windows,
hourly rates, conditions and policy.

## Sample data

Both shops, their staff and their windows are sample data for the demonstration. Nothing
here books a person or moves money.

## Build

```shell
cd miso   && node skills/agentify-website/scripts/build_network.mjs miso_and_co.hocon --manifest agent-manifest.json
cd haneul && node skills/agentify-website/scripts/build_network.mjs haneul_pharmacy.hocon --manifest agent-manifest.json
```

`skills/agentify-website` comes from
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web).

MIT.
