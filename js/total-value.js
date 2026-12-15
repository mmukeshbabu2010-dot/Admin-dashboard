/* Shared parsing of server-supplied record totals. */
(function (global) {
  "use strict";

  // Null, empty strings, booleans, NaN and negative numbers are not usable
  // totals. Fall back to the number of rows actually loaded so a broken API
  // cannot make the UI show "-1 records" or zero when rows are present.
  function value(total, fallback) {
    if (total === null || total === undefined) return fallback;
    if (typeof total === "string" && !total.trim()) return fallback;
    if (typeof total === "boolean") return fallback;
    const number = Number(total);
    return Number.isFinite(number) && number >= 0 ? number : fallback;
  }

  global.AdminTotals = Object.freeze({ value });
})(typeof window !== "undefined" ? window : globalThis);
