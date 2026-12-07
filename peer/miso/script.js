// This shop's page: its own published availability, read from its own data module.
// The page, the site's local actions and its public bridge all read the same file.
import { SHOPS, shopState, findOffers } from "./shop-data.js";
import { SHOP_ID } from "./shop-config.js";

/**
 * The page object the site's actions wrap.
 */
export class App {
  static page = new Page();
}

export class Page {
  /**
   * The shop's facts as the page and the assistant report them.
   *
   * @return {object} The shop state.
   */
  getState() {
    const state = shopState(SHOP_ID);
    return {
      ...state,
      now: new Date().toISOString(),
      availability: this.week(),
      staff_count: SHOPS[SHOP_ID].staff.length,
    };
  }

  /**
   * The next seven days, with the windows this shop has published for each person.
   *
   * @return {Array<object>} One entry per day.
   */
  week() {
    const shop = SHOPS[SHOP_ID];
    const days = [];
    for (let offset = 0; offset < 7; offset += 1) {
      const date = new Date();
      date.setHours(12, 0, 0, 0);
      date.setDate(date.getDate() + offset);
      const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
        date.getDate(),
      ).padStart(2, "0")}`;
      const weekday = date.getDay();
      const people = shop.staff
        .filter((person) => person.days.includes(weekday))
        .map((person) => ({
          staff_label: person.label,
          roles: person.roles.map((role) => shop.roles[role]),
          window: `${person.from}–${person.to}`,
          rate_krw: person.rate_krw,
          condition: person.condition,
        }));
      days.push({
        date: iso,
        day: date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }),
        people,
      });
    }
    return days;
  }

  /**
   * Who can cover a window, from this shop's own published availability.
   *
   * @param {object} args date, from, to and role.
   * @return {object} The offers, or the reason there are none.
   */
  getAvailability(args) {
    return findOffers(SHOP_ID, args);
  }
}

if (typeof document !== "undefined") {
  const shop = SHOPS[SHOP_ID];
  const state = App.page.getState();

  const fill = (selector, text) => {
    const node = document.querySelector(selector);
    if (node) {
      node.textContent = text;
    }
  };

  fill("#shop-name", shop.name);
  fill("#shop-kind", shop.kind);
  fill("#shop-address", `${shop.address} · ${shop.city}`);
  fill("#shop-hours", shop.hours);
  fill("#hold-policy", shop.policy.hold);
  fill("#privacy-policy", shop.policy.privacy);
  fill("#limit-policy", shop.policy.limit);
  document.title = `${shop.name} · a published agent network`;

  const rows = document.querySelector("#availability-rows");
  if (rows) {
    for (const day of state.availability) {
      const row = document.createElement("tr");
      if (!day.people.length) {
        row.className = "row-closed";
      }
      const cells = [
        day.day,
        day.people.length
          ? day.people.map((person) => `${person.staff_label} · ${person.window}`).join(" / ")
          : "Nobody published",
        day.people.length ? day.people.map((person) => person.roles.join(", ")).join(" / ") : "—",
        day.people.length
          ? day.people.map((person) => `₩${person.rate_krw.toLocaleString("en-US")}/h`).join(" / ")
          : "—",
      ];
      for (const value of cells) {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.append(cell);
      }
      rows.append(row);
    }
  }

  window.__peer = { App };
}
