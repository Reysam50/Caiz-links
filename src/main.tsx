import React from "react";
import ReactDOM from "react-dom/client";
import { TooltipProvider } from "@/components/ui/tooltip";
import App from "./App";
import "./index.css";

const root = document.documentElement;
const storedTheme = localStorage.getItem("caiz-theme");

if (storedTheme === "light") {
  root.classList.remove("dark");
} else {
  root.classList.add("dark");
  localStorage.setItem("caiz-theme", "dark");
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <TooltipProvider delayDuration={300}>
      <App />
    </TooltipProvider>
  </React.StrictMode>
);