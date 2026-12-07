// Unit tests for the page's rules and the agent's actions. They run without a browser:
// script.js and site-actions.js guard every use of the document.
//
//   node --test tests/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { Page, NEIGHBORS, POLICY } from "../script.js";
import { SiteActions } from "../site-actions.js";

const MISo = NEIGHBORS.find((neighbor) => neighbor.id === "miso");

/**
 * A page with one known Thursday gap, as the site builds it.
 *
 * @return {object} The page and the gap.
 */
function setup() {
  const page = new Page();
  const gap = page.gaps().find((entry) => entry.hours === 2 && entry.role === "counter");
  assert.ok(gap, "the board has one two-hour counter gap");
  return { page, gap };
}

test("the board publishes one counter gap and one uncovered delivery shift", () => {
  const page = new Page();
  const gaps = page.gaps();
  assert.equal(gaps.length, 2);
  const counter = gaps.find((gap) => gap.role === "counter");
  assert.equal(counter.gap_from, "18:00");
  assert.equal(counter.gap_to, "20:00");
  assert.equal(counter.hours, 2);
  assert.equal(counter.status, "open");
});

test("every shift is dated from today, and the week has seven days", () => {
  const page = new Page();
  const days = new Set(page.shifts.map((shift) => shift.date));
  assert.equal(days.size, 7);
  const today = page.now().today;
  assert.ok(days.has(today));
});

test("a valid cover request records a receipt and closes the gap on the board", () => {
  const { page, gap } = setup();
  const result = page.recordCoverRequest({
    shift_id: gap.shift_id,
    neighbor_id: "miso",
    staff_label: "B. Kim",
    rate_krw: 18000,
    quote_id: "MISO-1210-01",
  });
  assert.equal(result.ok, true);
  assert.match(result.receipt, /^NC-/);
  const after = page.gaps().find((entry) => entry.shift_id === gap.shift_id);
  assert.equal(after.status, "cover requested");
  assert.equal(after.request_id, result.request.id);
});

test("a second request for the same gap is refused and changes nothing", () => {
  const { page, gap } = setup();
  page.recordCoverRequest({
    shift_id: gap.shift_id,
    neighbor_id: "miso",
    staff_label: "B. Kim",
    rate_krw: 18000,
    quote_id: "MISO-1210-01",
  });
  const second = page.recordCoverRequest({
    shift_id: gap.shift_id,
    neighbor_id: "haneul",
    staff_label: "R. Cho",
    rate_krw: 21000,
    quote_id: "HANEUL-1210-01",
  });
  assert.equal(second.ok, false);
  assert.equal(second.field, "shift_id");
  assert.equal(page.requests.length, 1);
});

test("a rate above the shop's band is refused with its own reason", () => {
  const { page, gap } = setup();
  const result = page.recordCoverRequest({
    shift_id: gap.shift_id,
    neighbor_id: "miso",
    staff_label: "B. Kim",
    rate_krw: POLICY.maxRateKrw + 1,
    quote_id: "MISO-1210-01",
  });
  assert.equal(result.ok, false);
  assert.equal(result.field, "rate_krw");
  assert.equal(page.requests.length, 0);
});

test("a quote id that is not the neighbour's format is refused", () => {
  const { page, gap } = setup();
  for (const quote of ["", "free", "miso-1210-01", "MISO-12-01"]) {
    const result = page.recordCoverRequest({
      shift_id: gap.shift_id,
      neighbor_id: "miso",
      staff_label: "B. Kim",
      rate_krw: 18000,
      quote_id: quote,
    });
    assert.equal(result.ok, false, `quote ${JSON.stringify(quote)} is refused`);
    assert.equal(result.field, "quote_id");
  }
});

test("an unknown neighbour is refused", () => {
  const { page, gap } = setup();
  const result = page.recordCoverRequest({
    shift_id: gap.shift_id,
    neighbor_id: "some-marketplace",
    staff_label: "A. Person",
    rate_krw: 18000,
    quote_id: "MISO-1210-01",
  });
  assert.equal(result.ok, false);
  assert.equal(result.field, "neighbor_id");
});

test("a covered shift cannot be asked for", () => {
  const page = new Page();
  const covered = page.shifts.find((shift) => !shift.gap);
  const result = page.recordCoverRequest({
    shift_id: covered.id,
    neighbor_id: "miso",
    staff_label: "B. Kim",
    rate_krw: 18000,
    quote_id: "MISO-1210-01",
  });
  assert.equal(result.ok, false);
  assert.match(result.reason, /already fully covered/);
});

test("cancelling puts the gap back on the board", () => {
  const { page, gap } = setup();
  const recorded = page.recordCoverRequest({
    shift_id: gap.shift_id,
    neighbor_id: "miso",
    staff_label: "B. Kim",
    rate_krw: 18000,
    quote_id: "MISO-1210-01",
  });
  const cancelled = page.cancelCoverRequest({ request_id: recorded.request.id });
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.request.status, "cancelled");
  assert.equal(page.gaps().find((entry) => entry.shift_id === gap.shift_id).status, "open");
});

test("the dialog's read-only check returns the same refusal as the write", () => {
  const { page, gap } = setup();
  const args = {
    shift_id: gap.shift_id,
    neighbor_id: "miso",
    staff_label: "B. Kim",
    rate_krw: 999999,
    quote_id: "MISO-1210-01",
  };
  const check = SiteActions.describeCoverRequest(args);
  assert.ok(check.refusal);
  assert.equal(check.refusal, page.checkCoverRequest(args).reason);
});

test("the dialog shows the terms the request will use", () => {
  const { page, gap } = setup();
  const details = SiteActions.describeCoverRequest({
    shift_id: gap.shift_id,
    neighbor_id: "haneul",
    staff_label: "R. Cho",
    rate_krw: 21000,
    quote_id: "HANEUL-1210-01",
  });
  assert.equal(details.Neighbour, "Haneul Pharmacy");
  assert.equal(details.Rate, "₩21,000 per hour");
  assert.equal(details["Requested hours"], "2");
  assert.equal(details["Cost if confirmed"], "₩42,000");
});

test("a request carries no staff name, customer name or phone number to the neighbour", () => {
  const { page, gap } = setup();
  const result = page.recordCoverRequest({
    shift_id: gap.shift_id,
    neighbor_id: "miso",
    staff_label: "B. Kim",
    rate_krw: 18000,
    quote_id: "MISO-1210-01",
  });
  const wire = JSON.stringify({
    shift_id: result.request.shift_id,
    role: result.request.role,
    gap: result.request.gap,
    neighbor: result.request.neighbor_id,
    rate: result.request.rate_krw,
    quote: result.request.quote_id,
  });
  assert.ok(!/J\. Park|S\. Yoon|M\. Choi|010-|@/.test(wire));
  assert.equal(MISo.withholds.length, 3);
});
