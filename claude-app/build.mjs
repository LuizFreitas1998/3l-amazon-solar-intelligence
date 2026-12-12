import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const raiz = path.dirname(fileURLToPath(import.meta.url));
const r = await build({
  entryPoints: [path.join(raiz, "src/app.tsx")],
  bundle: true, minify: true, write: false, format: "iife", target: "es2022",
  jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
  alias: { "@": path.join(raiz, "../src") },
  nodePaths: [path.join(raiz, "node_modules"), path.join(raiz, "../node_modules")],
  // jsPDF traz módulos opcionais (html2canvas, canvg, dompurify) que não usamos
  external: ["html2canvas", "canvg", "dompurify"],
  logLevel: "warning",
});
let js = r.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const css = readFileSync(path.join(raiz, "src/estilo.css"), "utf8");
const html = readFileSync(path.join(raiz, "modelo.html"), "utf8").replace("/*CSS*/", () => css).replace("/*JS*/", () => js);
mkdirSync(path.join(raiz, "dist"), { recursive: true });
writeFileSync(path.join(raiz, "dist/index.html"), html);
copyFileSync(path.join(raiz, "public/hsp-municipios.json"), path.join(raiz, "dist/hsp-municipios.json"));
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB`);
