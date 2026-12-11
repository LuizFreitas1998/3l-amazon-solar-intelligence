import { count } from "drizzle-orm";
import { db, schema } from "@/db";
import { FormLogin } from "./FormLogin";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const [{ n }] = await db.select({ n: count() }).from(schema.usuarios);
  return <FormLogin primeiroAcesso={n === 0} />;
}
