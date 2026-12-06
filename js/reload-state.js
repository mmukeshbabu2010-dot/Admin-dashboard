/* Pure helpers for reload-result handling and resource-independent views. */
(function () {
  "use strict";

  window.AdminReloadState = {
    shouldNotify(results) {
      return !results.some((result) => result && result.stale);
    },
    shouldRerenderView(view) {
      return view === "overview" || view === "analytics";
    }
  };
})();
