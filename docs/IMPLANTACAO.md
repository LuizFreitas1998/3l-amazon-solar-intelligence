# Implantação e hospedagem

## Requisitos
- Node.js 22 ou superior
- PostgreSQL 15+ (local, Supabase, Neon, RDS etc.)

## Variáveis de ambiente (`.env`)

| Variável | Obrigatória | Descrição |
|---|---|---|
| `DATABASE_URL` | sim | String de conexão PostgreSQL. No Supabase: *Project Settings → Database → Connection string* (modo **Session**, porta 5432). |
| `SESSION_SECRET` | sim | Segredo para assinar a sessão. Gere com `openssl rand -base64 32`. |
| `STORAGE_DIR` | não | Pasta dos documentos enviados (contas de energia). Padrão `./storage`. |
| `ANTHROPIC_API_KEY` | não | Habilita a leitura de contas por IA. Alternativa sem mexer no servidor: cadastrar a chave em Configurações → Integrações (fica cifrada no banco com `SESSION_SECRET`). A variável de ambiente tem prioridade. O servidor precisa de saída de rede para `api.anthropic.com`. |
| `SEED_SENHA` | não | Senha dos usuários demo criados pelo seed. |

## Passo a passo
```bash
npm ci
npm run db:migrate
npm run db:seed          # opcional: dados demo fictícios (use -- --forcar para recriar)
npm run build
npm start                # porta 3000 (PORT=xxxx para mudar)
```

Para produção, **não rode o seed**; crie o primeiro administrador com:
```bash
node -e "require('bcryptjs').hash(process.argv[1],12).then(console.log)" 'SENHA-FORTE'
psql "$DATABASE_URL" -c "insert into usuarios (nome,email,perfil,senha_hash) values ('Seu Nome','voce@3lamazon.com.br','administrador','<hash>')"
```

## Onde hospedar
- **Recomendado no MVP:** servidor com disco persistente (VPS, Railway, Render, Fly.io) + PostgreSQL gerenciado (Supabase). Os documentos ficam em `STORAGE_DIR` — faça backup dessa pasta junto com o banco.
- **Vercel:** funciona para a aplicação, mas o disco é efêmero; os anexos de contas de energia se perderiam. Antes de usar Vercel, mover o armazenamento para Supabase Storage/S3 (item do roadmap).
- Coloque atrás de HTTPS (o cookie de sessão é `secure` em produção).

## Backup
- Banco: backups automáticos do Supabase (ou `pg_dump` agendado).
- Documentos: copiar `STORAGE_DIR` diariamente.
