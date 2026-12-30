import * as React from "react";
import * as ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// After a deployment the files of an older, still open version are gone; loading
// the page again gets the new ones. Not twice in a row, in case that doesn't help.
window.addEventListener("vite:preloadError", () => {
  const last = Number(sessionStorage.getItem("chunk-reload"));
  if (Date.now() - last < 10_000) return;
  sessionStorage.setItem("chunk-reload", String(Date.now()));
  location.reload();
});
