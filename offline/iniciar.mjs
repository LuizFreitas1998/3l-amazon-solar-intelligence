// Versão offline do 3L Amazon Solar Intelligence: banco embutido, sem internet.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { exec } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = path.dirname(fileURLToPath(import.meta.url));
const dados = path.resolve(app, "..", "dados");
mkdirSync(dados, { recursive: true });
const arqSegredo = path.join(dados, "segredo.txt");
if (!existsSync(arqSegredo)) writeFileSync(arqSegredo, randomBytes(32).toString("base64"));

const PORTA = process.env.PORT ?? "3210";
Object.assign(process.env, {
  NODE_ENV: "production",
  SOLAR_OFFLINE: "1",
  DATABASE_URL: `pglite:${path.join(dados, "banco")}`,
  SESSION_SECRET: readFileSync(arqSegredo, "utf8").trim(),
  APP_ROOT: app,
  PORT: PORTA,
  HOSTNAME: "127.0.0.1",
  NEXT_TELEMETRY_DISABLED: "1",
});

console.log("3L Amazon Solar Intelligence — versão offline de teste");
console.log("Preparando o banco local…");
await import("./preparar.mjs");
const endereco = `http://127.0.0.1:${PORTA}`;
console.log("Iniciando…");
process.chdir(app);
await import("./server.js");
setTimeout(() => {
  console.log(`\nPronto: ${endereco}\nUsuário: admin@demo.3lamazon · senha: Solar3L@demo2026\nPara encerrar, feche esta janela.\n`);
  if (!process.env.SEM_NAVEGADOR) {
    const cmd = process.platform === "win32" ? `start "" "${endereco}"` : process.platform === "darwin" ? `open "${endereco}"` : `xdg-open "${endereco}"`;
    exec(cmd);
  }
}, 2500);
