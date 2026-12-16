# Líder Varejo — aplicativo pronto para publicar

**Soluções em equipes para supermercados**

Aplicativo web completo e independente (fora do Muse): supermercados se
cadastram para procurar funcionários, trabalhadores se cadastram grátis por
setor, função e experiência, e os mercados pagam o plano por Pix dentro do
próprio app.

## O que o app faz

- **Cadastro de mercado** com **7 dias grátis** de acesso completo (um teste
  por mercado — recadastrar com o mesmo WhatsApp, e-mail ou CNPJ não renova).
- **Cadastro de trabalhador grátis**: setor, função, tem ou não experiência
  (e tempo de experiência), cidade e turno disponível.
- **12 setores do varejo** com suas funções: Caixa, Reposição/Mercearia,
  Açougue, Padaria, Hortifrúti, Frios e Laticínios, Estoque, Limpeza,
  Segurança/Prevenção de perdas, Gerência/Subgerência, Entregas e
  Administrativo.
- **Busca de funcionários com filtros** (setor, função, experiência, cidade,
  turno). O **telefone/WhatsApp do trabalhador só aparece** para mercado no
  teste grátis ou com plano ativo.
- **Vagas**: mercado publica vagas; trabalhador demonstra interesse.
- **Planos**: Mensal **R$ 49,90**, Trimestral **R$ 134,90**, Anual
  **R$ 479,90** (preços editáveis no painel).
- **Pagamento Pix dentro do app**: ao assinar, abre o QR Code e o Pix copia e
  cola já com o valor, na chave CNPJ **51.892.253/0001-58** (Banco Stone). O
  mercado toca em **"Já paguei"** e a assinatura fica **aguardando
  confirmação** no painel.
- **Painel do administrador** (protegido por senha): confirmar pagamentos e
  liberar acesso, ver mercados em teste (estender/encerrar), listar
  trabalhadores e editar chave Pix, preços e WhatsApp de avisos.

## Tecnologia (simples de hospedar — e de graça)

- Node.js 22.5+.
- **Banco de dados PostgreSQL externo gratuito** (Neon ou Supabase): é onde
  ficam cadastros, vagas e assinaturas. Como o banco fica fora da hospedagem,
  **nada se perde** quando o site gratuito reinicia ou "dorme".
- Sem a variável `DATABASE_URL`, o app usa o **SQLite embutido do Node**
  (arquivo `data/lider-varejo.db`) — só para testar no seu computador.
- Dependências: `qrcode` (QR Code do Pix) e `pg` (conexão com o PostgreSQL).
- Front-end em HTML/CSS/JS puro, servido pelo próprio servidor.
- As tabelas são criadas automaticamente na primeira vez que o app sobe.

## Testar no seu computador

Pré-requisito: [Node.js](https://nodejs.org) 22.5 ou mais novo instalado.

```bash
cd lider-varejo-app
npm install
ADMIN_PASSWORD=minha-senha-secreta npm start
```

Abra <http://localhost:3000> no navegador.

- Painel do administrador: botão **Administrador** no topo, senha = a que você
  colocou em `ADMIN_PASSWORD`.
- Para parar o servidor: `Ctrl+C`.

## Publicar na internet DE GRAÇA (passo a passo)

São duas contas gratuitas: uma para o **banco de dados** (Neon) e outra para
o **site** (Render). Nenhuma pede cartão no plano gratuito. Leva uns
15 minutos.

### Passo 1 — Criar o banco gratuito no Neon

1. Crie uma conta gratuita em <https://neon.tech> (dá para entrar com o
   Google ou GitHub).
2. Clique em **Create project**, dê um nome (ex.: `lider-varejo`) e confirme.
   Pode deixar a região que ele sugerir.
3. Na tela do projeto, procure **Connection string** (ou **Connect**) e
   **copie o endereço completo**. Ele é parecido com:
   `postgresql://usuario:senha@ep-alguma-coisa.aws.neon.tech/neondb?sslmode=require`
4. Guarde esse endereço: é a sua **DATABASE_URL**. Não compartilhe com
   ninguém — quem tem esse endereço acessa o banco.

> Alternativa: o **Supabase** (<https://supabase.com>) também tem banco
> PostgreSQL gratuito. Crie um projeto e copie a connection string em
> **Settings → Database → Connection string (URI)**. Funciona igual.

### Passo 2 — Criar a conta gratuita no Render e subir o projeto

1. Crie uma conta gratuita em <https://render.com> (dá para entrar com o
   GitHub).
2. Coloque este projeto em um repositório no **GitHub**
   (<https://github.com> → **New repository** → envie os arquivos do
   `lider-varejo-app.zip` descompactado).
3. No Render: **New → Blueprint**, conecte o repositório. O arquivo
   `render.yaml` que já vai no projeto configura tudo no **plano gratuito**
   (free), sem disco — os dados ficam no Neon, então não precisa de disco.
   - Se preferir manual: **New → Web Service**, conecte o repositório, ele
     detecta o `Dockerfile`; escolha o plano **Free**.
4. Antes de confirmar, em **Environment** (variáveis de ambiente), adicione:
   - `DATABASE_URL` = o endereço que você copiou do Neon no Passo 1.
   - `ADMIN_PASSWORD` = uma senha forte sua (é a senha do painel do
     administrador).
5. Clique em **Create** / **Deploy** e aguarde alguns minutos. Você recebe um
   endereço tipo `https://lider-varejo.onrender.com` — **é esse link que
   você divulga** para mercados e trabalhadores. Na primeira abertura, o app
   cria as tabelas no banco sozinho.

### Importante saber do plano gratuito

- O site gratuito **"dorme" quando ninguém usa** por um tempo. Na primeira
  visita depois disso, ele pode **demorar alguns segundos (até ~1 minuto)
  para acordar** e abrir. Depois disso, navega normal. Isso é normal do
  plano gratuito — não é defeito do app.
- Os **cadastros não se perdem**: ficam salvos no banco do Neon, separados
  do site. Pode atualizar o site à vontade.
- Se um dia o movimento crescer e a espera incomodar, dá para subir para um
  plano pago do Render sem mudar nada no projeto — só trocar o plano.

## Variáveis de ambiente

| Variável         | Para quê                                             | Padrão          |
| ---------------- | ---------------------------------------------------- | --------------- |
| `DATABASE_URL`   | Endereço do PostgreSQL gratuito (Neon/Supabase). **É o que faz os dados não se perderem na hospedagem gratuita.** Sem ela, usa SQLite local (teste) | — |
| `ADMIN_PASSWORD` | Senha do painel do administrador (**troque!**)       | `troque-esta-senha` |
| `PORT`           | Porta do servidor (a hospedagem define sozinha)      | `3000`          |
| `DATA_DIR`       | Pasta do SQLite (só no teste local, sem `DATABASE_URL`) | `./data`     |

Veja o arquivo `.env.example`.

## Domínio próprio depois

1. Compre o domínio (ex.: `lidervarejo.com.br`) em um registrador como
   Registro.br, Hostinger ou Cloudflare.
2. Na hospedagem (Render/Railway), abra **Custom Domain** e adicione o
   domínio — ela mostra o registro DNS (CNAME) para criar.
3. No painel do registrador, crie esse registro DNS. Em algumas horas o
   endereço passa a abrir com HTTPS (certificado automático).

## Como funciona a cobrança (resumo)

1. Mercado se cadastra → ganha **7 dias grátis** com acesso completo.
2. Teste acabou → o app mostra os planos. Ele toca em **Assinar e pagar**,
   paga o Pix (QR Code/copia e cola com o valor exato, direto na sua conta
   Stone) e toca em **Já paguei**.
3. Você abre o **Painel do administrador**, confere o recebimento no banco e
   toca em **Confirmar pagamento** — o acesso completo é liberado pelo
   período do plano.

## Backup dos dados

Na publicação gratuita, os dados ficam no banco do **Neon/Supabase**, que já
guarda cópias de segurança no plano gratuito. Se quiser uma cópia sua, no
painel do Neon dá para criar um **branch/backup** do banco com poucos
cliques, de tempos em tempos.

No teste local (SQLite), os dados ficam no arquivo `data/lider-varejo.db` —
copiar esse arquivo é o backup.

## Estrutura do projeto

```
lider-varejo-app/
├── server.js          # servidor + API + banco (Postgres/SQLite) + Pix
├── package.json
├── Dockerfile         # para Render/Railway/VPS
├── render.yaml        # configuração pronta do Render
├── .env.example       # variáveis de ambiente
├── public/
│   ├── index.html     # página do app
│   ├── styles.css     # visual azul-marinho e verde-limão
│   ├── app.js         # telas e fluxos
│   └── logo.png       # logo Líder Varejo
└── data/              # SQLite local de teste (criado ao rodar sem DATABASE_URL)
```
