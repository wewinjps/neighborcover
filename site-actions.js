// Haebom Mart's operations, registered with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Each action wraps a method on App.page, the page object script.js exports, so the
// assistant and the manager's own buttons share one set of rules. The runtime checks
// arguments against inputSchema before execute runs, and asks the manager to confirm an
// "irreversible" action first. Operations refuse bad input by returning
// {ok: false, reason, field} and change nothing then.
import { App, NEIGHBORS } from "./script.js";

/** The short reasons a request can be refused, for the dialog's details. */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * @param {object} actions The runtime registry facade with a register() method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.findGapsAction());
    actions.register(SiteActions.checkCoverRequestAction());
    actions.register(SiteActions.recordCoverRequestAction());
    actions.register(SiteActions.cancelCoverRequestAction());
  }

  /**
   * Describe the read action that returns the page's data and current state.
   *
   * @return {object} The action definition.
   */
  static readStateAction() {
    return {
      name: "get_store_state",
      description:
        "Read the shop, today's date and time, the seven-day shift board with every open gap, the two neighbour shops and their published network URLs, the rules for cover, and every request recorded in this tab. Call it before answering about any of these, and again in each turn that needs it: the manager can change the board on the page too.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.readState,
    };
  }

  /**
   * Return a fresh copy of their page state.
   *
   * @return {object} The page state as plain JSON data.
   */
  static readState() {
    return App.page.state();
  }

  /**
   * Describe the read action that lists open gaps only.
   *
   * @return {object} The action definition.
   */
  static findGapsAction() {
    return {
      name: "find_coverage_gaps",
      description:
        "List the open gaps for the next seven days, nearest first, with the date, role, the exact uncovered hours, the reason and whether a cover request is already recorded. Use it to answer 'where am I short?' without reading the whole board.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.findGaps,
    };
  }

  /**
   * List the open gaps.
   *
   * @return {object} The gaps and the shop's cover rules.
   */
  static findGaps() {
    return {
      now: App.page.now(),
      gaps: App.page.gaps(),
      policy: App.page.state().policy,
    };
  }

  /**
   * Describe the read action the dialog uses to show a request's exact terms.
   *
   * @return {object} The action definition.
   */
  static checkCoverRequestAction() {
    return {
      name: "check_cover_request",
      description:
        "Check a cover request without recording it: the shift exists and has a gap, no other request is open for it, the neighbour is one of the two on this page, and the rate is inside the shop's band. Returns the readable terms or the shop's reason for refusing. Call it before you propose a request; the browser's confirmation dialog also calls it.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {
          shift_id: { type: "string", description: "The shift id from website_get_store_state." },
          neighbor_id: { type: "string", enum: NEIGHBORS.map((n) => n.id), description: "The neighbour's id." },
          staff_label: { type: "string", description: "The short staff label the neighbour's own agent gave." },
          rate_krw: { type: "integer", description: "The neighbour's hourly rate in Korean won." },
          quote_id: { type: "string", description: "The quote id the neighbour's own agent returned, such as MISO-1210-01." },
        },
        required: ["shift_id", "neighbor_id", "staff_label", "rate_krw", "quote_id"],
        additionalProperties: false,
      },
      execute: SiteActions.checkCoverRequest,
    };
  }

  /**
   * Check a request without changing the board.
   *
   * @param {object} args The request arguments.
   * @return {object} The terms, or the refusal.
   */
  static checkCoverRequest(args) {
    return App.page.checkCoverRequest(args);
  }

  /**
   * Describe the irreversible action that records a cover request.
   *
   * @return {object} The action definition.
   */
  static recordCoverRequestAction() {
    return {
      name: "record_cover_request",
      description:
        "Record one cover request for an open gap, after the manager agrees. It needs the neighbour's own quote: ask that neighbour's agent through its network, then use its staff label, hourly rate and quote id exactly as it returned them. This records a request on this board; it is not a booking, and the neighbour confirms on its own site. The browser asks the manager to confirm first. Returns the request and its receipt, or the shop's reason for refusing.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        properties: {
          shift_id: { type: "string", description: "The shift id from website_get_store_state." },
          neighbor_id: { type: "string", enum: NEIGHBORS.map((n) => n.id), description: "The neighbour's id." },
          staff_label: { type: "string", maxLength: 40, description: "The short staff label the neighbour's agent gave." },
          rate_krw: { type: "integer", description: "The neighbour's hourly rate in Korean won." },
          quote_id: { type: "string", description: "The quote id the neighbour's agent returned." },
        },
        required: ["shift_id", "neighbor_id", "staff_label", "rate_krw", "quote_id"],
        additionalProperties: false,
      },
      execute: SiteActions.recordCoverRequest,
    };
  }

  /**
   * Record the request through the page's own operation.
   *
   * @param {object} args The confirmed arguments.
   * @return {object} The request and receipt, or the refusal.
   */
  static recordCoverRequest(args) {
    const result = App.page.recordCoverRequest(args);
    if (result.ok && typeof document !== "undefined") {
      App.page.mark(result.request.shift_id);
      window.__neighborcover?.renderAll?.();
      window.__neighborcover?.toast?.(`Request ${result.request.id} recorded · receipt ${result.receipt}`);
    }
    return result;
  }

  /**
   * Describe the irreversible action that cancels a request.
   *
   * @return {object} The action definition.
   */
  static cancelCoverRequestAction() {
    return {
      name: "cancel_cover_request",
      description:
        "Cancel one recorded cover request, which puts its gap back on the board as open. Ask the manager which request if there is more than one. The browser asks them to confirm first. Returns the cancelled request, or the shop's reason for refusing.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        properties: {
          request_id: { type: "string", description: "The request id, such as REQ-001." },
        },
        required: ["request_id"],
        additionalProperties: false,
      },
      execute: SiteActions.cancelCoverRequest,
    };
  }

  /**
   * Cancel the request through the page's own operation.
   *
   * @param {object} args The confirmed arguments.
   * @return {object} The cancelled request, or the refusal.
   */
  static cancelCoverRequest(args) {
    const result = App.page.cancelCoverRequest(args);
    if (result.ok && typeof document !== "undefined") {
      window.__neighborcover?.renderAll?.();
      window.__neighborcover?.toast?.(`Request ${result.request.id} cancelled. The gap is open again.`);
    }
    return result;
  }

  /**
   * Give the confirmation dialog the readable terms of a cover request, from the page's
   * own read-only check, so the dialog can never show terms the site would refuse.
   *
   * @param {object} args The request arguments.
   * @return {object} Details by label, or {refusal: reason}.
   */
  static describeCoverRequest(args) {
    const check = App.page.checkCoverRequest(args);
    if (!check.ok) {
      return { refusal: check.reason };
    }
    return {
      Shift: `${check.day}, ${check.gap} · ${check.role_label}`,
      Neighbour: check.neighbor_name,
      "Staff label": check.staff_label,
      Rate: check.rate_text,
      "Requested hours": String(check.hours),
      "Cost if confirmed": check.cost_text,
      "Their quote": check.quote_id,
      "What happens next": "This records the request on your board. The neighbour's shop confirms the hold on its own site; the gap stays open here until it does.",
    };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;

// The page's confirmation dialog uses this through site.js.
export { SiteActions };
