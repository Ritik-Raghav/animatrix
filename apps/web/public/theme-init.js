// Applies the saved theme before the first paint, so there is no flash of the wrong theme.
// A separate file (not an inline script) so the Content Security Policy can forbid inline scripts.
// Graphite (dark) is the default; Paper (light) is the `.light` class.
(function () {
  var light = false;
  try {
    var t = localStorage.getItem("animatrix:theme") || "system";
    light =
      t === "light" || (t === "system" && matchMedia("(prefers-color-scheme: light)").matches);
  } catch {
    /* storage blocked: keep the default dark theme */
  }
  var root = document.documentElement;
  root.classList.toggle("light", light);
  root.classList.toggle("dark", !light);
  root.style.colorScheme = light ? "light" : "dark";
})();
