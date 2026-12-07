// This shop's own actions, registered with the agent runtime on its page.
// agent-manifest.json lists them in actions.agentTools, so they reach the shop's own
// assistant as website_get_shop_state and website_get_availability. The public bridge
// (bridge/bridge-actions.js) shares the same two reads with the shops that call this site.
import { App } from "./script.js";
import { SHOPS } from "./shop-data.js";
import { SHOP_ID } from "./shop-config.js";

const SHOP = SHOPS[SHOP_ID];
const ROLES = Object.keys(SHOP.roles);

class SiteActions {
  /**
   * Register the two reads.
   *
   * @param {object} actions The runtime registry facade.
   */
  static registerActions(actions) {
    actions.register(SiteActions.shopStateAction());
    actions.register(SiteActions.availabilityAction());
  }

  /**
   * Describe the read of the shop's public facts and its published week.
   *
   * @return {object} The action definition.
   */
  static shopStateAction() {
    return {
      name: "get_shop_state",
      description:
        "Read this shop's public facts: its kind, address, opening hours, the roles it can lend, its hold policy, its privacy rule, the number of people it publishes, and the next seven days with each person's free window and rate. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.shopState,
    };
  }

  /**
   * Return the shop state.
   *
   * @return {object} The state.
   */
  static shopState() {
    return App.page.getState();
  }

  /**
   * Describe the read that finds cover for one window.
   *
   * @return {object} The action definition.
   */
  static availabilityAction() {
    return {
      name: "get_availability",
      description:
        "Who at this shop is published as free for one window: give the date as YYYY-MM-DD, the start and end as HH:MM, and the role. Returns each free person's label, hourly rate in won, quote id, the exact hours they are free and any condition, or the shop's own reason when nobody is free. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {
          date: { type: "string", description: "The date, as YYYY-MM-DD." },
          from: { type: "string", description: "The start of the window, as HH:MM on a 24-hour clock." },
          to: { type: "string", description: "The end of the window, as HH:MM on a 24-hour clock." },
          role: { type: "string", enum: ROLES, description: "The role the caller needs." },
        },
        required: ["date", "from", "to", "role"],
        additionalProperties: false,
      },
      execute: SiteActions.availability,
    };
  }

  /**
   * Return the offers for a window.
   *
   * @param {object} args The window.
   * @return {object} The offers or the reason there are none.
   */
  static availability(args) {
    return App.page.getAvailability(args);
  }
}

export const registerActions = SiteActions.registerActions;
export { SiteActions };
