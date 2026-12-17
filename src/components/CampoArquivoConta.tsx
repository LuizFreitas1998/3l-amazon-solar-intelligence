"use client";

const TIPOS = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"];
const MAX = 15 * 1024 * 1024;

/** Confere o arquivo antes de enviar, para um formato errado não apagar os campos já digitados. */
export function CampoArquivoConta() {
  return (
    <input
      type="file"
      name="arquivo"
      accept={TIPOS.join(",")}
      capture="environment"
      className="input"
      onChange={(ev) => {
        const el = ev.currentTarget;
        const f = el.files?.[0];
        let erro = "";
        if (f && !TIPOS.includes(f.type)) erro = "Formato não suportado. Envie PDF, JPG, PNG ou WEBP.";
        else if (f && f.size > MAX) erro = "Arquivo acima de 15 MB.";
        el.setCustomValidity(erro);
        if (erro) el.reportValidity();
      }}
    />
  );
}
