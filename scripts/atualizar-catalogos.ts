/**
 * Rotina diária: atualiza os catálogos da Aldo Solar e da Belenus.
 * Uso: npm run catalogo:atualizar   (no Render, roda como Cron Job todo dia às 06:00 de Manaus)
 * Nunca imprime credenciais: só fornecedor, situação e quantidade de itens.
 */
import { atualizarTodos } from "../src/lib/catalogo/rotina";

atualizarTodos("rotina_diaria")
  .then((rs) => {
    for (const r of rs) console.log(`[${new Date().toISOString()}] ${r.fornecedor}: ${r.status} · ${r.mensagem}${r.status !== "sucesso" ? ` · última atualização com sucesso: ${r.ultimaAtualizacaoComSucesso ?? "nunca"}` : ""}`);
    // Sai com erro só se um fornecedor configurado falhar (para o Render avisar); "depende de API" não é erro.
    process.exit(rs.some((r) => r.status === "falha") ? 1 : 0);
  })
  .catch((e) => {
    console.error("Rotina de catálogos falhou:", e instanceof Error ? e.message : "erro");
    process.exit(1);
  });
