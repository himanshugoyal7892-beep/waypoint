/* global localStorage, window, document */
// Applies the saved dashboard theme before first paint (no flash). Default: follow the computer,
// indigo contours.
(function () {
  try {
    var pref = localStorage.getItem("wp-theme") || "system";
    var dark =
      pref === "dark" ||
      (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
    var palette = localStorage.getItem("wp-palette");
    if (palette && /^[a-z]{3,20}$/.test(palette) && palette !== "indigo")
      document.documentElement.setAttribute("data-palette", palette);
  } catch {
    /* storage blocked: stay light, default theme */
  }
})();
