// Chargé avant tout le reste : choisit le thème, et refuse d'être affiché dans le cadre d'un autre site.
document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") || localStorage.getItem("qg-theme") || "sombre";
if (window.top !== window.self) document.documentElement.style.display = "none";
