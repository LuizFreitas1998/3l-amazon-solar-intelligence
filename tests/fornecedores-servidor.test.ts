import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("server-only", () => ({}));
const { estadoFornecedor, consultarFornecedor } = await import("@/lib/catalogo/fornecedores-servidor");

describe("conectores de fornecedores (servidor)", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("sem credencial ou sem API oficial não ficam operacionais", () => {
    vi.stubEnv("ALDO_USERNAME", "");
    expect(estadoFornecedor("aldo").estado).toBe("nao_configurado");
    vi.stubEnv("BELENUS_USERNAME", "u");
    vi.stubEnv("BELENUS_PASSWORD", "p");
    vi.stubEnv("BELENUS_API_URL", "");
    expect(estadoFornecedor("belenus")).toMatchObject({ estado: "depende_de_api" });
    expect(estadoFornecedor("belenus").mensagem).toContain("BELENUS_API_URL");
  });
  it("autentica por fornecedor, identifica a origem e não expõe a senha", async () => {
    for (const p of ["ALDO", "BELENUS"]) {
      vi.stubEnv(`${p}_USERNAME`, "u");
      vi.stubEnv(`${p}_PASSWORD`, `segredo-${p}`);
      vi.stubEnv(`${p}_API_URL`, `https://${p.toLowerCase()}.exemplo.invalid`);
    }
    const chamadas: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      chamadas.push(url);
      if (url.endsWith("/auth/login")) return new Response(JSON.stringify({ access_token: "tk", expires_in: 600 }), { status: 200 });
      return new Response(JSON.stringify({ produtos: [{ sku: "A1", descricao: "Grampo intermediário 35mm", preco: "4,50" }] }), { status: 200 });
    });
    const r = await consultarFornecedor("belenus", () => "id1");
    expect(r.itens[0]).toMatchObject({ fornecedor: "Belenus", categoria: "fixacao", preco: 4.5, origem: "API Belenus" });
    expect(JSON.stringify(r)).not.toContain("segredo");
    const a = await consultarFornecedor("aldo", () => "id2");
    expect(a.fornecedor).toBe("Aldo Solar");
    expect(chamadas.filter((c) => c.includes("belenus"))).toHaveLength(2);
    await expect(consultarFornecedor("belenus", () => "id3")).rejects.toMatchObject({ codigo: "limite", fornecedor: "Belenus" });
  });
});
