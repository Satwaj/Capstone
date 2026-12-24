import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.jsx";
import { SiteEffects } from "./effects";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
    <SiteEffects />
  </StrictMode>,
);
