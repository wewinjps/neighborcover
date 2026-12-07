// The shop's own data, used by its page, its local actions and its public action bridge.
// Sample data for the NeighborCover demonstration: no real shop, staff or bookings.
// Nothing personal is published here. The staff labels are initials on purpose.

export const SHOPS = {
  miso: {
    id: "miso",
    name: "Miso & Co. Bakery",
    kind: "bakery and coffee counter",
    city: "Daegu, South Korea",
    address: "Block 7, 2nd alley",
    hours: "07:30–19:00, closed Mondays",
    page: "./",
    quote_prefix: "MISO",
    roles: {
      counter: "Counter & coffee",
      stock: "Trays & stock",
    },
    staff: [
      {
        label: "B. Kim",
        roles: ["counter", "stock"],
        rate_krw: 18000,
        days: [2, 3, 4, 5, 6],
        from: "17:00",
        to: "21:00",
        condition: "Available after our 17:00 bake; B. Kim can start at your counter at 17:15.",
      },
      {
        label: "N. Lee",
        roles: ["counter"],
        rate_krw: 16000,
        days: [0, 6],
        from: "10:00",
        to: "18:00",
        condition: "Weekend only; N. Lee has not worked a grocery counter before.",
      },
    ],
    policy: {
      hold: "We confirm a hold on this site within two hours of a request; nothing is booked until we do.",
      notice: "6 hours",
      privacy: "We never share staff contracts, pay slips, customer orders or supplier terms.",
      limit: "At most one person per day, and never during our own 07:30–09:00 bake.",
    },
  },
  haneul: {
    id: "haneul",
    name: "Haneul Pharmacy",
    kind: "pharmacy",
    city: "Daegu, South Korea",
    address: "Block 7, corner of the market lane",
    hours: "09:00–21:00, every day",
    page: "./",
    quote_prefix: "HANEUL",
    roles: {
      counter: "Counter & till",
    },
    staff: [
      {
        label: "R. Cho",
        roles: ["counter"],
        rate_krw: 21000,
        days: [3, 4],
        from: "17:30",
        to: "21:00",
        condition: "R. Cho is a licensed pharmacy assistant; until 18:00 she stays on our counter.",
      },
      {
        label: "T. Nam",
        roles: ["counter"],
        rate_krw: 20000,
        days: [1, 2, 5],
        from: "18:00",
        to: "21:00",
        condition: "Weekday evenings only.",
      },
    ],
    policy: {
      hold: "We confirm a hold on this site within one hour of a request; nothing is booked until we do.",
      notice: "4 hours",
      privacy: "We never share prescription data, staff contracts or supplier terms.",
      limit: "At most one person per day, and never a pharmacist during opening hours.",
    },
  },
};

/**
 * Minutes since midnight for an "HH:MM" time.
 *
 * @param {string} time The time.
 * @return {number} Minutes.
 */
function minutes(time) {
  const [hours, mins] = time.split(":").map(Number);
  return hours * 60 + mins;
}

/**
 * The weekday of a YYYY-MM-DD date, 0 for Sunday.
 *
 * @param {string} iso The date.
 * @return {number} The weekday.
 */
function weekday(iso) {
  return new Date(`${iso}T12:00:00`).getDay();
}

/**
 * A date as "12 December" for a quote condition, from its ISO form.
 *
 * @param {string} iso The date.
 * @return {string} The readable date.
 */
function readable(iso) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
}

/**
 * Everything this shop publishes: its facts, its policy and the roles it can lend.
 *
 * @param {string} shopId The shop id.
 * @return {object} The public shop state.
 */
export function shopState(shopId) {
  const shop = SHOPS[shopId];
  if (!shop) {
    throw new Error(`There is no shop ${shopId} here.`);
  }
  return {
    shop: {
      id: shop.id,
      name: shop.name,
      kind: shop.kind,
      city: shop.city,
      address: shop.address,
      hours: shop.hours,
      site: shop.page,
    },
    roles_we_can_lend: shop.roles,
    policy: {
      hold: shop.policy.hold,
      notice_hours: shop.policy.notice,
      privacy: shop.policy.privacy,
      limit: shop.policy.limit,
    },
    note: "This is sample data for the NeighborCover demonstration. Nothing here books a person or moves money.",
  };
}

/**
 * Who can cover a window, from this shop's own published availability.
 *
 * @param {string} shopId The shop id.
 * @param {object} args date (YYYY-MM-DD), from (HH:MM), to (HH:MM), role.
 * @return {object} The offers, or the reason there are none.
 */
export function findOffers(shopId, args) {
  const shop = SHOPS[shopId];
  if (!shop) {
    throw new Error(`There is no shop ${shopId} here.`);
  }
  const date = String(args.date ?? "");
  const from = String(args.from ?? "");
  const to = String(args.to ?? "");
  const role = String(args.role ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, reason: "Give the date as YYYY-MM-DD, such as 2026-12-10.", field: "date" };
  }
  if (!/^\d{2}:\d{2}$/.test(from) || !/^\d{2}:\d{2}$/.test(to) || minutes(to) <= minutes(from)) {
    return { ok: false, reason: "Give the window as two HH:MM times, with the end after the start.", field: "from" };
  }
  if (!Object.hasOwn(shop.roles, role)) {
    return {
      ok: false,
      reason: `We can only lend people for ${Object.keys(shop.roles).join(" or ")}.`,
      field: "role",
    };
  }
  if (minutes(to) - minutes(from) < 120) {
    return { ok: false, reason: "We only release someone for two hours or more.", field: "from" };
  }
  const day = weekday(date);
  const offers = [];
  shop.staff.forEach((person, index) => {
    if (!person.roles.includes(role) || !person.days.includes(day)) {
      return;
    }
    const freeFrom = Math.max(minutes(person.from), minutes(from));
    const freeTo = Math.min(minutes(person.to), minutes(to));
    if (freeTo - freeFrom < 120) {
      return;
    }
    const quoteId = `${shop.quote_prefix}-${date.slice(5, 7)}${date.slice(8, 10)}-${String(index + 1).padStart(2, "0")}`;
    offers.push({
      staff_label: person.label,
      rate_krw: person.rate_krw,
      rate_text: `₩${person.rate_krw.toLocaleString("en-US")} per hour`,
      quote_id: quoteId,
      free: `${String(Math.floor(freeFrom / 60)).padStart(2, "0")}:${String(freeFrom % 60).padStart(2, "0")}–${String(Math.floor(freeTo / 60)).padStart(2, "0")}:${String(freeTo % 60).padStart(2, "0")}`,
      condition: person.condition,
    });
  });
  return {
    ok: true,
    shop: shop.name,
    date,
    day: readable(date),
    window: `${from}–${to}`,
    role,
    offers,
    found: offers.length,
    if_none:
      offers.length === 0
        ? `Nobody here is published as free for ${from}–${to} on ${readable(date)}. We cannot release anyone outside our published windows.`
        : null,
    policy: {
      hold: shop.policy.hold,
      notice_hours: shop.policy.notice,
      privacy: shop.policy.privacy,
      limit: shop.policy.limit,
    },
  };
}
