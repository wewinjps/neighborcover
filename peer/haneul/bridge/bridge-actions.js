// The reads this shop shares with the sites that call its network, through its action
// bridge. The build names this file in bridge/agent-manifest.json. A caller loads that
// page in a hidden frame on this shop's origin, so each read runs here, with this shop's
// own data, and the caller never sees anything this file does not return.
//
// This demonstration runs the caller from GitHub Pages and locally, so CALLERS lists
// those exact origins. A real shop would list only the sites it has agreed with.
import { shopState, findOffers } from "../shop-data.js";
import { SHOPS } from "../shop-data.js";
import { SHOP_ID } from "../shop-config.js";

const SHOP = SHOPS[SHOP_ID];
const ROLES = Object.keys(SHOP.roles);

class BridgeActions {
  /**
   * The exact origins allowed to call these reads.
   */
  static CALLERS = [
    "https://wewinjps.github.io",
    "http://127.0.0.1:8080",
    "http://localhost:8081",
  ];

  /**
   * Register the two shared reads.
   *
   * @param {object} actions The runtime registry facade.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.shopStateAction());
    actions.register(BridgeActions.availabilityAction());
  }

  /**
   * Describe the shared read of the shop's public facts.
   *
   * @return {object} The action definition.
   */
  static shopStateAction() {
    return {
      name: "get_shop_state",
      description:
        "Read this shop's public facts: its kind, address, opening hours, the roles it can lend, its hold policy and privacy rule, and the next seven days with each person's free window and rate. Changes nothing. Call it before answering about what this shop offers.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.CALLERS,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: BridgeActions.shopState,
    };
  }

  /**
   * Return the public shop state.
   *
   * @return {object} The state.
   */
  static shopState() {
    return {
      ...shopState(SHOP_ID),
      staff_published: SHOP.staff.map((person) => ({
        staff_label: person.label,
        roles: person.roles,
        from: person.from,
        to: person.to,
        rate_krw: person.rate_krw,
        condition: person.condition,
      })),
    };
  }

  /**
   * Describe the shared read that finds cover for a window.
   *
   * @return {object} The action definition.
   */
  static availabilityAction() {
    return {
      name: "get_availability",
      description:
        "Who at this shop is published as free for one window: give the date as YYYY-MM-DD, the start and end as HH:MM, and the role. Returns each free person's label, hourly rate in won, quote id, the exact hours they are free and any condition, or the shop's own reason when nobody is free. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.CALLERS,
      inputSchema: {
        type: "object",
        properties: {
          date: { type: "string", description: "The date, as YYYY-MM-DD." },
          from: { type: "string", description: "The start of the window, as HH:MM." },
          to: { type: "string", description: "The end of the window, as HH:MM." },
          role: { type: "string", enum: ROLES, description: "The role the caller needs." },
        },
        required: ["date", "from", "to", "role"],
        additionalProperties: false,
      },
      execute: BridgeActions.availability,
    };
  }

  /**
   * Return the offers for a window.
   *
   * @param {object} args The window.
   * @return {object} The offers or the reason there are none.
   */
  static availability(args) {
    return findOffers(SHOP_ID, args);
  }
}

export const registerActions = BridgeActions.registerActions;
