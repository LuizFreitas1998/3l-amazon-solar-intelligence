import Link from "next/link";

export default function NaoEncontrado() {
  return (
    <div className="mx-auto max-w-xl space-y-4 py-10">
      <h1 className="text-xl font-bold">Registro não encontrado</h1>
      <p className="text-sm text-suave">O endereço não existe ou o registro foi removido.</p>
      <Link href="/" className="btn-secundario inline-flex">Voltar ao painel</Link>
    </div>
  );
}
