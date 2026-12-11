"use client";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  function alternar() {
    const el = document.documentElement;
    const escuro = !el.classList.contains("dark");
    el.classList.toggle("dark", escuro);
    localStorage.setItem("tema", escuro ? "escuro" : "claro");
  }
  return (
    <button onClick={alternar} className="btn-secundario !px-2.5" title="Alternar modo claro/escuro" aria-label="Alternar modo claro/escuro">
      <Sun className="hidden h-4 w-4 dark:block" />
      <Moon className="h-4 w-4 dark:hidden" />
    </button>
  );
}
