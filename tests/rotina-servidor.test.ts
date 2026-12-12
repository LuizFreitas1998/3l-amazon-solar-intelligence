import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

vi.mock("server-only", () => ({}));
const dir = mkdtempSync(path.join(tmpdir(), "rotina-"));

describe("rotina diária de catálogos (servidor)", async () => {
  beforeAll(async () => {
    const c = new PGlite(dir);
    await migrate(drizzle(c), { migrationsFolder: path.join(__dirname, "..", "drizzle") });
    await c.close();
    vi.stubEnv("DATABASE_URL", `pglite:${dir}`);
  });
  afterAll(async () => {
    const { fecharDb } = await import("@/db");
    await fecharDb();
    rmSync(dir, { recursive: true, force: true });
  });

  it("grava sucesso e itens; falha seguinte mantém o catálogo e registra o motivo; sem credencial não fica operacional", async () => {
    const { atualizarFornecedor, atualizarTodos } = await import("@/lib/catalogo/rotina");
    const { db, schema } = await import("@/db");
    vi.stubEnv("ALDO_USERNAME", "u");
    vi.stubEnv("ALDO_PASSWORD", "segredo");
    vi.stubEnv("ALDO_API_URL", "https://aldo.exemplo.invalid");
    vi.stubEnv("BELENUS_USERNAME", "");
    let falhar = false;
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.endsWith("/auth/login")) return new Response(JSON.stringify({ access_token: "tk", expires_in: 600 }), { status: 200 });
      if (falhar) return new Response("erro", { status: 503 });
      return new Response(JSON.stringify({ produtos: [{ sku: "K1", descricao: "Kit fotovoltaico 4,68 kWp", preco: "15.300,00" }, { sku: "M1", descricao: "Módulo 585W", preco: "700" }] }), { status: 200 });
    });
    const r1 = await atualizarFornecedor("aldo", "rotina_diaria");
    expect(r1).toMatchObject({ status: "sucesso", itens: 2 });
    expect(r1.ultimaAtualizacaoComSucesso).toBeTruthy();
    vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ["Date"] });
    falhar = true;
    const r2 = await atualizarFornecedor("aldo", "rotina_diaria");
    vi.useRealTimers();
    expect(r2.status).toBe("falha");
    expect(r2.ultimaAtualizacaoComSucesso).toBe(r1.ultimaAtualizacaoComSucesso);
    const itens = await db.select().from(schema.catalogoItens);
    expect(itens).toHaveLength(2);
    const todos = await atualizarTodos("rotina_diaria");
    expect(todos.find((x) => x.fornecedor === "Belenus")?.status).toBe("nao_configurado");
    const consultas = await db.select().from(schema.catalogoConsultas);
    expect(consultas.every((c) => c.status !== "em_andamento" && c.concluidoEm)).toBe(true);
    expect(JSON.stringify(consultas)).not.toContain("segredo");
  });
});
