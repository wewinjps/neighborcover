// Haebom Mart — the page's data and its operations.
//
// Every fact the assistant reports comes from this file through a read action, and every
// change it makes goes through one of the methods below. The page's own buttons call the
// same methods, so the assistant and the manager share one set of rules.
//
// The shop, its staff, its shifts and the two neighbor shops are sample data for this
// demonstration. Nothing here contacts a real shop or moves money.

const WON = new Intl.NumberFormat("en-US");

/** The shop this page belongs to. */
export const SHOP = {
  name: "Haebom Mart",
  kind: "neighbourhood grocery",
  city: "Daegu, South Korea",
  timezone: "Asia/Seoul",
  hours: "08:00–20:00, every day",
  counterPeak: "18:00–20:00 on weekdays",
  site: "https://wewinjps.github.io/neighborcover/",
};

/** Rules the shop applies to every cover request. Kept here, not in the agent's text. */
export const POLICY = {
  minGapHours: 2,
  maxRateKrw: 22000,
  minRateKrw: 12000,
  noticeHours: 6,
  confirmation:
    "A cover request is not a booking. The neighbour's own shop confirms the hold on its own site; until then the gap stays open here.",
  privacy:
    "A request to a neighbour carries the shift, the role and the rate — never a staff name, a customer name, a phone number or a basket.",
};

/** The neighbours whose sites publish an agent network. */
export const NEIGHBORS = [
  {
    id: "miso",
    name: "Miso & Co. Bakery",
    distance: "120 m away",
    network:
      "https://cdn.jsdelivr.net/gh/wewinjps/neighborcover@main/peer/miso/miso_and_co",
    page: "https://cdn.jsdelivr.net/gh/wewinjps/neighborcover@main/peer/miso/",
    lends: ["counter", "stock"],
    shares: ["roles they can lend", "free windows for the next 7 days", "their hourly rate", "their hold policy"],
    withholds: ["staff pay and contracts", "customer orders", "supplier terms"],
  },
  {
    id: "haneul",
    name: "Haneul Pharmacy",
    distance: "260 m away",
    network:
      "https://cdn.jsdelivr.net/gh/wewinjps/neighborcover@main/peer/haneul/haneul_pharmacy",
    page: "https://cdn.jsdelivr.net/gh/wewinjps/neighborcover@main/peer/haneul/",
    lends: ["counter"],
    shares: ["roles they can lend", "free windows for the next 7 days", "their hourly rate", "their hold policy"],
    withholds: ["prescription data", "staff pay and contracts", "supplier terms"],
  },
];

/** The roles a shift can need. */
export const ROLES = {
  counter: "Counter & checkout",
  delivery: "Local delivery",
  stock: "Shelf & stock",
};

const STAFF = ["J. Park", "S. Yoon", "M. Choi", "D. Han", "Y. Seo", "H. Lim"];

/**
 * The date for an offset from today, in the visitor's own calendar.
 *
 * @param {number} offset Days from today.
 * @return {string} The date as YYYY-MM-DD.
 */
function isoDay(offset) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * A day's date in the shop's own words, such as "Thursday, 10 December".
 *
 * @param {string} iso The date as YYYY-MM-DD.
 * @return {string} The readable date.
 */
export function readableDay(iso) {
  const date = new Date(`${iso}T12:00:00`);
  return date.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

/**
 * Minutes between two "HH:MM" times.
 *
 * @param {string} from The start time.
 * @param {string} to The end time.
 * @return {number} The number of minutes.
 */
export function minutesBetween(from, to) {
  const [fh, fm] = from.split(":").map(Number);
  const [th, tm] = to.split(":").map(Number);
  return th * 60 + tm - (fh * 60 + fm);
}

/**
 * A plain number of hours, such as "2" or "2.5".
 *
 * @param {number} minutes A duration in minutes.
 * @return {number} The duration in hours.
 */
export function hoursOf(minutes) {
  return Math.round((minutes / 60) * 10) / 10;
}

/**
 * The shift board: the next seven days, with one short evening gap and one uncovered
 * delivery shift. Generated from today so the demonstration always shows the week ahead.
 *
 * @return {Array<object>} The shifts.
 */
function buildShifts() {
  const shifts = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const date = isoDay(offset);
    shifts.push({
      id: `${date}-counter-am`,
      date,
      role: "counter",
      from: "08:00",
      to: "14:00",
      staff: STAFF[offset % STAFF.length],
      gap: null,
    });
    const eveningGap =
      offset === 3
        ? { from: "18:00", to: "20:00", reason: "school pickup — J. Park leaves at 18:00" }
        : null;
    shifts.push({
      id: `${date}-counter-pm`,
      date,
      role: "counter",
      from: "14:00",
      to: "20:00",
      staff: eveningGap ? "J. Park" : STAFF[(offset + 2) % STAFF.length],
      gap: eveningGap,
    });
    shifts.push({
      id: `${date}-delivery`,
      date,
      role: "delivery",
      from: "16:00",
      to: "20:00",
      staff: offset === 4 ? null : STAFF[(offset + 4) % STAFF.length],
      gap:
        offset === 4
          ? { from: "16:00", to: "20:00", reason: "no one assigned yet" }
          : null,
    });
  }
  return shifts;
}

/**
 * One page of the shop's operations: the data, the rules and every change.
 */
export class Page {
  constructor() {
    this.shifts = buildShifts();
    this.requests = [];
    this.counter = 0;
    this.highlight = null;
  }

  /**
   * The shop's local clock, so the assistant can resolve "today" and "Thursday evening".
   *
   * @return {object} The date, the time and the ISO timestamp.
   */
  now() {
    const date = new Date();
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
      date.getDate(),
    ).padStart(2, "0")}`;
    return {
      today: iso,
      today_readable: readableDay(iso),
      local_time: date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      timezone: SHOP.timezone,
    };
  }

  /**
   * The whole state: what the page shows and what the assistant reads.
   *
   * @return {object} The shop, its shifts, its gaps, its neighbours and its requests.
   */
  state() {
    return {
      shop: {
        name: SHOP.name,
        kind: SHOP.kind,
        city: SHOP.city,
        hours: SHOP.hours,
        counter_peak: SHOP.counterPeak,
        site: SHOP.site,
      },
      now: this.now(),
      roles: ROLES,
      policy: {
        min_gap_hours: POLICY.minGapHours,
        rate_band_krw: `${WON.format(POLICY.minRateKrw)}–${WON.format(POLICY.maxRateKrw)} per hour`,
        notice_hours: POLICY.noticeHours,
        confirmation: POLICY.confirmation,
        privacy: POLICY.privacy,
      },
      staff: this.shifts.length ? [...new Set(this.shifts.map((s) => s.staff).filter(Boolean))] : [],
      shifts: this.shifts.map((shift) => this.describeShift(shift)),
      gaps: this.gaps(),
      neighbors: NEIGHBORS.map((neighbor) => ({
        id: neighbor.id,
        name: neighbor.name,
        distance: neighbor.distance,
        network: neighbor.network,
        page: neighbor.page,
        lends: neighbor.lends,
        shares: neighbor.shares,
        withholds: neighbor.withholds,
      })),
      requests: this.requests.map((request) => ({ ...request })),
      request_count: this.requests.length,
    };
  }

  /**
   * One shift as the page and the assistant describe it.
   *
   * @param {object} shift A shift from this.shifts.
   * @return {object} The shift with readable dates, hours and gap.
   */
  describeShift(shift) {
    const active = this.requests.find(
      (request) => request.shift_id === shift.id && request.status === "requested",
    );
    return {
      id: shift.id,
      date: shift.date,
      day: readableDay(shift.date),
      role: shift.role,
      role_label: ROLES[shift.role],
      from: shift.from,
      to: shift.to,
      staff: shift.staff,
      gap: shift.gap
        ? {
            from: shift.gap.from,
            to: shift.gap.to,
            hours: hoursOf(minutesBetween(shift.gap.from, shift.gap.to)),
            reason: shift.gap.reason,
            requested: active ? active.id : null,
          }
        : null,
    };
  }

  /**
   * Every gap on the board, nearest first.
   *
   * @return {Array<object>} The open gaps.
   */
  gaps() {
    const gaps = [];
    for (const shift of this.shifts) {
      if (!shift.gap) {
        continue;
      }
      const active = this.requests.find(
        (request) => request.shift_id === shift.id && request.status === "requested",
      );
      gaps.push({
        shift_id: shift.id,
        day: readableDay(shift.date),
        date: shift.date,
        role: shift.role,
        role_label: ROLES[shift.role],
        shift_from: shift.from,
        shift_to: shift.to,
        gap_from: shift.gap.from,
        gap_to: shift.gap.to,
        hours: hoursOf(minutesBetween(shift.gap.from, shift.gap.to)),
        reason: shift.gap.reason,
        status: active ? "cover requested" : "open",
        request_id: active ? active.id : null,
      });
    }
    return gaps;
  }

  /**
   * Find a shift by its id.
   *
   * @param {string} shiftId The shift id.
   * @return {object|null} The shift, or null.
   */
  shiftById(shiftId) {
    return this.shifts.find((shift) => shift.id === shiftId) || null;
  }

  /**
   * Find a neighbour by its id.
   *
   * @param {string} neighborId The neighbour id, such as "miso".
   * @return {object|null} The neighbour, or null.
   */
  neighborById(neighborId) {
    return NEIGHBORS.find((neighbor) => neighbor.id === neighborId) || null;
  }

  /**
   * Check a cover request without changing anything. The confirmation dialog and the
   * request itself both call this, so the dialog can never show a request the site would
   * refuse.
   *
   * @param {object} args shift_id, neighbor_id, staff_label, rate_krw and quote_id.
   * @return {object} ok true with the details, or ok false with a reason and field.
   */
  checkCoverRequest(args) {
    const shift = this.shiftById(String(args.shift_id ?? ""));
    if (!shift) {
      return { ok: false, reason: "That shift is not on this week's board.", field: "shift_id" };
    }
    if (!shift.gap) {
      return { ok: false, reason: "That shift is already fully covered.", field: "shift_id" };
    }
    const active = this.requests.find(
      (request) => request.shift_id === shift.id && request.status === "requested",
    );
    if (active) {
      return {
        ok: false,
        reason: `A request for this gap is already recorded (${active.id}). Cancel it before asking another shop.`,
        field: "shift_id",
      };
    }
    const neighbor = this.neighborById(String(args.neighbor_id ?? ""));
    if (!neighbor) {
      return {
        ok: false,
        reason: "Choose one of the two neighbour shops on this page.",
        field: "neighbor_id",
      };
    }
    const staff = String(args.staff_label ?? "").trim();
    if (staff.length < 2 || staff.length > 40) {
      return {
        ok: false,
        reason: "The staff label must be the short label the neighbour gave (2–40 characters).",
        field: "staff_label",
      };
    }
    const rate = Number(args.rate_krw);
    if (!Number.isInteger(rate) || rate < POLICY.minRateKrw || rate > POLICY.maxRateKrw) {
      return {
        ok: false,
        reason: `This shop pays between ₩${WON.format(POLICY.minRateKrw)} and ₩${WON.format(POLICY.maxRateKrw)} an hour for cover. The neighbour's quote must be inside that band.`,
        field: "rate_krw",
      };
    }
    const quote = String(args.quote_id ?? "").trim();
    if (!/^[A-Z0-9]{3,8}-\d{4}-\d{2}$/.test(quote)) {
      return {
        ok: false,
        reason:
          "The quote id is the one the neighbour's own agent returned, like MISO-1210-01. Ask the neighbour again if you do not have it.",
        field: "quote_id",
      };
    }
    const hours = hoursOf(minutesBetween(shift.gap.from, shift.gap.to));
    if (hours < POLICY.minGapHours) {
      return {
        ok: false,
        reason: `This shop only asks a neighbour for gaps of ${POLICY.minGapHours} hours or more.`,
        field: "shift_id",
      };
    }
    return {
      ok: true,
      shift_id: shift.id,
      day: readableDay(shift.date),
      role_label: ROLES[shift.role],
      gap: `${shift.gap.from}–${shift.gap.to}`,
      hours,
      neighbor_name: neighbor.name,
      neighbor_network: neighbor.network,
      staff_label: staff,
      rate_krw: rate,
      rate_text: `₩${WON.format(rate)} per hour`,
      cost_krw: Math.round(rate * hours),
      cost_text: `₩${WON.format(Math.round(rate * hours))}`,
      quote_id: quote,
    };
  }

  /**
   * Record a cover request on the board, after the manager confirmed it. This changes
   * this page only: the neighbour's shop still confirms the hold on its own site.
   *
   * @param {object} args The same arguments checkCoverRequest() takes.
   * @return {object} ok true with the request and its receipt, or ok false with a reason.
   */
  recordCoverRequest(args) {
    const check = this.checkCoverRequest(args);
    if (!check.ok) {
      return check;
    }
    this.counter += 1;
    const request = {
      id: `REQ-${String(this.counter).padStart(3, "0")}`,
      receipt: `NC-${Date.now().toString(36).toUpperCase().slice(-4)}-${String(this.counter).padStart(2, "0")}`,
      shift_id: check.shift_id,
      day: check.day,
      role: check.role_label,
      gap: check.gap,
      hours: check.hours,
      neighbor_id: String(args.neighbor_id),
      neighbor_name: check.neighbor_name,
      neighbor_network: check.neighbor_network,
      staff_label: check.staff_label,
      rate_krw: check.rate_krw,
      cost_krw: check.cost_krw,
      quote_id: check.quote_id,
      status: "requested",
      created_at: new Date().toISOString(),
    };
    this.requests.push(request);
    return {
      ok: true,
      request: { ...request },
      receipt: request.receipt,
      note: POLICY.confirmation,
    };
  }

  /**
   * Cancel a recorded cover request. The gap returns to the board as open.
   *
   * @param {object} args request_id.
   * @return {object} ok true with the cancelled request, or ok false with a reason.
   */
  cancelCoverRequest(args) {
    const id = String(args.request_id ?? "");
    const request = this.requests.find((entry) => entry.id === id);
    if (!request) {
      return { ok: false, reason: `There is no request ${id} on this board.`, field: "request_id" };
    }
    if (request.status !== "requested") {
      return {
        ok: false,
        reason: `Request ${id} is already ${request.status}.`,
        field: "request_id",
      };
    }
    request.status = "cancelled";
    request.cancelled_at = new Date().toISOString();
    return { ok: true, request: { ...request }, note: "The gap is open again on the board." };
  }

  /**
   * Ask the page to highlight one shift after a change, so the manager sees where it
   * landed.
   *
   * @param {string} shiftId The shift to highlight.
   */
  mark(shiftId) {
    this.highlight = shiftId;
  }
}

/**
 * The page object shared by the page's own buttons and the assistant's actions.
 */
export class App {
  static page = new Page();
}

// The page itself. Node tests import this module without a DOM, so every use of the
// document is behind this check.
if (typeof document !== "undefined") {
  const $ = (selector) => document.querySelector(selector);

  /**
   * Render the shift board.
   */
  function renderBoard() {
    const body = $("#board-rows");
    if (!body) {
      return;
    }
    const state = App.page.state();
    body.textContent = "";
    for (const shift of state.shifts) {
      const row = document.createElement("tr");
      if (shift.gap) {
        row.className = "row-gap";
      }
      if (App.page.highlight === shift.id) {
        row.classList.add("row-new");
      }
      const day = document.createElement("td");
      day.textContent = shift.day;
      const time = document.createElement("td");
      time.className = "mono";
      time.textContent = `${shift.from}–${shift.to}`;
      const role = document.createElement("td");
      role.textContent = shift.role_label;
      const staff = document.createElement("td");
      staff.textContent = shift.gap ? `${shift.staff ?? "—"} · gap ${shift.gap.from}–${shift.gap.to}` : shift.staff ?? "—";
      if (shift.gap) {
        staff.className = "gap-cell";
      }
      const status = document.createElement("td");
      if (shift.gap) {
        const tag = document.createElement("span");
        tag.className = shift.gap.requested ? "tag tag-requested" : "tag tag-open";
        tag.textContent = shift.gap.requested ? "cover requested" : "open gap";
        status.append(tag);
      } else {
        const tag = document.createElement("span");
        tag.className = "tag tag-covered";
        tag.textContent = "covered";
        status.append(tag);
      }
      row.append(day, time, role, staff, status);
      body.append(row);
    }
    App.page.highlight = null;
  }

  /**
   * Render the neighbour cards.
   */
  function renderNeighbors() {
    const list = $("#neighbor-list");
    if (!list) {
      return;
    }
    list.textContent = "";
    for (const neighbor of NEIGHBORS) {
      const card = document.createElement("article");
      card.className = "neighbor";
      const head = document.createElement("div");
      head.className = "neighbor-head";
      const name = document.createElement("h3");
      name.textContent = neighbor.name;
      const distance = document.createElement("span");
      distance.className = "muted";
      distance.textContent = neighbor.distance;
      head.append(name, distance);
      const shares = document.createElement("p");
      shares.innerHTML = `<strong>Publishes</strong> ${neighbor.shares.join(" · ")}.`;
      const withholds = document.createElement("p");
      withholds.className = "muted";
      withholds.innerHTML = `<strong>Never shares</strong> ${neighbor.withholds.join(" · ")}.`;
      const ask = document.createElement("button");
      ask.type = "button";
      ask.className = "ghost";
      ask.textContent = "Ask their agent";
      ask.addEventListener("click", () => {
        const input = $("#ns-input");
        if (input) {
          input.value = `Ask ${neighbor.name} whether they can cover ${App.page.gaps()[0]?.day ?? "our next gap"} ${App.page.gaps()[0]?.gap_from ?? ""}–${App.page.gaps()[0]?.gap_to ?? ""} on the counter, and what it costs.`;
          input.focus();
        }
        document.querySelector("#assistant")?.scrollIntoView({ behavior: "smooth" });
      });
      const link = document.createElement("a");
      link.className = "mono small";
      link.href = neighbor.page;
      link.target = "_blank";
      link.rel = "noreferrer";
      link.textContent = "open their site ↗";
      card.append(head, shares, withholds, ask, link);
      list.append(card);
    }
  }

  /**
   * Render the recorded requests.
   */
  function renderRequests() {
    const body = $("#request-rows");
    const empty = $("#request-empty");
    const table = $("#request-table");
    if (!body || !empty || !table) {
      return;
    }
    body.textContent = "";
    const requests = App.page.state().requests;
    if (!requests.length) {
      empty.hidden = false;
      table.hidden = true;
      return;
    }
    empty.hidden = true;
    table.hidden = false;
    for (const request of requests) {
      const row = document.createElement("tr");
      const cells = [
        request.id,
        request.day,
        `${request.gap} · ${request.role}`,
        `${request.neighbor_name} · ${request.staff_label}`,
        `${request.rate_text ?? `₩${WON.format(request.rate_krw)}/h`}`,
        request.receipt,
        request.status,
      ];
      for (const value of cells) {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.append(cell);
      }
      const actions = document.createElement("td");
      if (request.status === "requested") {
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "ghost small";
        cancel.textContent = "Cancel";
        cancel.addEventListener("click", () => {
          const result = App.page.cancelCoverRequest({ request_id: request.id });
          if (result.ok) {
            toast(`Cancelled ${request.id}. The gap is open again.`);
            renderAll();
          }
        });
        actions.append(cancel);
      }
      row.append(actions);
      body.append(row);
    }
  }

  /**
   * Show a short message at the top of the page.
   *
   * @param {string} message The message.
   */
  function toast(message) {
    const node = $("#toast");
    if (!node) {
      return;
    }
    node.textContent = message;
    node.hidden = false;
    window.clearTimeout(toast.timer);
    toast.timer = window.setTimeout(() => {
      node.hidden = true;
    }, 6000);
  }

  /**
   * Render the whole page.
   */
  function renderAll() {
    renderBoard();
    renderNeighbors();
    renderRequests();
  }

  renderAll();
  window.__neighborcover = { App, renderAll, toast };
}
