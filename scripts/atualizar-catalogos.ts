/**
 * Rotina diária: atualiza os catálogos da Aldo Solar, Belenus e Fotus.
 * Uso: npm run catalogo:atualizar   (no Render, roda como Cron Job todo dia às 06:00 de Manaus)
 * Nunca imprime credenciais: só fornecedor, situação e quantidade de itens.
 */
import { atualizarTodos } from "../src/lib/catalogo/rotina";
import { fecharDb } from "../src/db";

/** Tabela ausente: o banco ainda não recebeu as migrações. */
const semTabelas = (e: unknown) => /does not exist|não existe/i.test(String((e as { cause?: { message?: string } })?.cause?.message ?? (e as Error)?.message ?? ""));

atualizarTodos("rotina_diaria")
  .then(async (rs) => {
    for (const r of rs) console.log(`[${new Date().toISOString()}] ${r.fornecedor}: ${r.status} · ${r.mensagem}${r.status !== "sucesso" ? ` · última atualização com sucesso: ${r.ultimaAtualizacaoComSucesso ?? "nunca"}` : ""}`);
    // Sai com erro só se um fornecedor configurado falhar (para o Render avisar); "depende de API" não é erro.
    // Fecha o banco antes de sair: no banco embutido (PGlite) é o que grava em disco.
    await fecharDb();
    process.exit(rs.some((r) => r.status === "falha") ? 1 : 0);
  })
  .catch(async (e) => {
    console.error(
      "Rotina de catálogos falhou:",
      semTabelas(e) ? "o banco ainda não tem as tabelas do catálogo. Rode npm run db:migrate (o serviço web faz isso ao iniciar)." : e instanceof Error ? e.message.split("\n")[0] : "erro",
    );
    await fecharDb().catch(() => {});
    process.exit(1);
  });
