// Analytics load only after the user agrees, so nothing fires on load.
document.getElementById("agree").addEventListener("click", () => {
  const s = document.createElement("script");
  s.src = "https://www.googletagmanager.com/gtag/js?id=G-TEST";
  document.head.append(s);
});
