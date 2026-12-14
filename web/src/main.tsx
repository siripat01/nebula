import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/styles/index.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root missing from index.html");

createRoot(root).render(
  <StrictMode>
    <h1 className="font-display text-2xl font-semibold">Nebula</h1>
  </StrictMode>,
);
