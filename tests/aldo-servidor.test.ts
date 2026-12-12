import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("server-only", () => ({}));
const { estadoAldo, consultarAldo } = await import("@/lib/catalogo/aldo-servidor");

describe("conector Aldo (servidor)", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("sem credencial ou sem API oficial não fica operacional", () => {
    vi.stubEnv("ALDO_USERNAME", "");
    expect(estadoAldo().estado).toBe("nao_configurado");
    vi.stubEnv("ALDO_USERNAME", "u");
    vi.stubEnv("ALDO_PASSWORD", "p");
    vi.stubEnv("ALDO_API_URL", "");
    expect(estadoAldo().estado).toBe("depende_de_api");
  });
  it("autentica, lê o catálogo e não expõe a senha", async () => {
    vi.stubEnv("ALDO_USERNAME", "u");
    vi.stubEnv("ALDO_PASSWORD", "segredo-123");
    vi.stubEnv("ALDO_API_URL", "https://api.exemplo.invalid");
    const chamadas: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      chamadas.push(url);
      if (url.endsWith("/auth/login")) return new Response(JSON.stringify({ access_token: "tk", expires_in: 600 }), { status: 200 });
      return new Response(JSON.stringify({ produtos: [{ sku: "A1", descricao: "Módulo 550W", preco: "650,00" }] }), { status: 200 });
    });
    const r = await consultarAldo(() => "id1");
    expect(r.itens[0]).toMatchObject({ sku: "A1", preco: 650, precoStatus: "confirmado", origem: "API Aldo Solar" });
    expect(JSON.stringify(r)).not.toContain("segredo-123");
    expect(chamadas).toHaveLength(2);
    await expect(consultarAldo(() => "id2")).rejects.toMatchObject({ codigo: "limite" });
  });
});
