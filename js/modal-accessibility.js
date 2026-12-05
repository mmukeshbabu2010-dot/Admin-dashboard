/* Shared modal accessibility behaviour. Kept dependency-free for browser and Node tests. */
(function (global) {
  "use strict";

  const FOCUSABLE_SELECTOR = 'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, object, embed, [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

  function activate(body, overlay) {
    if (!body || !overlay) return;
    body.classList.add("modal-open");
    const target = overlay.querySelector("input:not([type=hidden]), select, textarea")
      || overlay.querySelector("button");
    if (target) target.focus();
  }

  function deactivate(body) {
    if (body) body.classList.remove("modal-open");
  }

  function trapFocus(event, overlay, activeElement) {
    if (!event || event.key !== "Tab" || !overlay) return false;
    const focusables = Array.prototype.slice.call(overlay.querySelectorAll(FOCUSABLE_SELECTOR))
      .filter((element) => element.getClientRects().length && element.getAttribute("aria-hidden") !== "true");

    if (!focusables.length) {
      event.preventDefault();
      const dialog = overlay.querySelector('[role="dialog"]');
      if (dialog) {
        dialog.setAttribute("tabindex", "-1");
        dialog.focus();
      }
      return true;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const inside = typeof overlay.contains === "function" && overlay.contains(activeElement);
    if (event.shiftKey && (activeElement === first || !inside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (activeElement === last || !inside)) {
      event.preventDefault();
      first.focus();
    }
    return true;
  }

  global.AdminModalAccessibility = Object.freeze({ activate, deactivate, trapFocus });
})(window);
