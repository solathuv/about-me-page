import { init } from "./app/init.js";

init().catch(error => {
  document.getElementById("page-loader")?.classList.add("is-ready");
  console.error("Solath initialization failed:", error);
  const status = document.getElementById("status");
  if (status) status.textContent = "Не удалось запустить сайт. Проверьте консоль браузера.";
});
