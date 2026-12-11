# Implantação e hospedagem

## Render (recomendado)
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/LuizFreitas1998/3l-amazon-solar-intelligence)

O arquivo `render.yaml` cria o site (Docker, região Virginia) e o banco PostgreSQL; `SESSION_SECRET` é gerado automaticamente e as migrações rodam a cada início. Custo de referência: site US$ 7/mês + banco US$ 6/mês + disco do banco (US$ 0,30/GB/mês).
1. Crie conta em render.com entrando com o GitHub e autorize o app do Render no repositório (é privado).
2. Clique no botão acima, confirme os nomes e o plano e clique **Deploy Blueprint**.
3. Ao terminar, abra o endereço `https://….onrender.com`: a primeira tela pede para criar o administrador principal.
4. Em Configurações, cadastre custos de instalação, premissas, usuários e (opcional) a chave da Anthropic.
Domínio próprio (ex.: solar.3lamazon.com.br): Render → serviço → Settings → Custom Domains.

## Requisitos
- Node.js 22 ou superior
- PostgreSQL 15+ (local, Supabase, Neon, RDS etc.)

## Variáveis de ambiente (`.env`)

| Variável | Obrigatória | Descrição |
|---|---|---|
| `DATABASE_URL` | sim | String de conexão PostgreSQL. No Supabase: *Project Settings → Database → Connection string* (modo **Session**, porta 5432). |
| `SESSION_SECRET` | sim | Segredo para assinar a sessão. Gere com `openssl rand -base64 32`. |
| `STORAGE_DIR` | não | Só para anexos antigos gravados em disco. Novos anexos ficam no banco (tabela `arquivos`). |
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

Para produção, **não rode o seed**. Com o banco vazio, a tela de login mostra **Primeiro acesso** para criar o administrador principal. Alternativa por linha de comando:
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
- Documentos: ficam no próprio banco; o backup do banco já os inclui.
