/* Form value helpers shared by the dashboard UI and its tests. */
(function (global) {
  "use strict";

  const DATE_PREFIX = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/;

  // Treat a leading calendar date ("2026-12-07", including an ISO timestamp) as
  // a local day so a UTC-negative timezone does not show the previous date.
  // Other strings use normal Date rules.
  function parseDate(value) {
    if (value === null || value === undefined || value === "") return null;
    const text = String(value).trim();
    if (!text) return null;
    const match = DATE_PREFIX.exec(text);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]) - 1;
      const day = Number(match[3]);
      const date = new Date(year, month, day);
      // Reject impossible dates such as 2026-02-31 that JS would roll over.
      if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return null;
      return date;
    }
    const date = new Date(text);
    return isNaN(date.getTime()) ? null : date;
  }

  // Format a stored value for <input type="date">, which only accepts
  // YYYY-MM-DD. Values like "2026-12-07T00:00:00Z" would otherwise blank the
  // field and be saved back as empty.
  function dateInputValue(value) {
    if (value === null || value === undefined || value === "") return "";
    const date = parseDate(value);
    if (!date) return "";
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return date.getFullYear() + "-" + month + "-" + day;
  }

  // Keep a stored value selectable even when it is not in the configured option
  // list, so editing a row cannot silently replace it with the first option.
  function selectOptions(options, value) {
    const list = Array.isArray(options) ? options.slice() : [];
    const text = value === null || value === undefined ? "" : String(value);
    if (text && !list.some((option) => String(option) === text)) list.push(text);
    return list;
  }

  global.AdminFormValues = Object.freeze({ parseDate, dateInputValue, selectOptions });
})(typeof window !== "undefined" ? window : globalThis);
