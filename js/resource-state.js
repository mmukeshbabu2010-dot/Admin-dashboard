/* Invalidate cached records and any in-flight reads for changed credentials. */
(function (global) {
  "use strict";

  function invalidateResources(state, names) {
    if (!state || !Array.isArray(names)) return;

    names.forEach((name) => {
      if (typeof name !== "string" || !name) return;
      state.requestSequence = (Number(state.requestSequence) || 0) + 1;
      state.requestIds[name] = state.requestSequence;
      delete state.cache[name];
      delete state.errors[name];
      delete state.totals[name];
      delete state.serverPaged[name];
    });
  }

  global.AdminResourceState = Object.freeze({ invalidateResources });
})(typeof window !== "undefined" ? window : globalThis);
