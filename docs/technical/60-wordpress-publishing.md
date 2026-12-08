# Publicação no WordPress

**Estado:** implementado (2026-12-08), em duas partes:

- **Parte 1:** ligação, publicação e agendamento.
- **Parte 2 (ronda 2 do doc 57):** importação, categorias, tags, imagem destacada e sincronização.

Os webhooks ficam de fora, porque exigem um plugin no site (ver Limitações).

## O que faz

- **Settings → WordPress** liga um site com o endereço, o utilizador e uma **Application Password** (Users → Profile → Application Passwords). Não se instala nada no site.
  - Ao ligar, a aplicação descobre a REST API, confirma a palavra-passe com `GET /wp/v2/users/me` e exige o papel Administrator, Editor ou Author.
- **Cada conteúdo tem um painel WordPress**, a seguir ao painel Transform, com três modos:

| Modo | Estado no WordPress | Exige aprovação | Quadro de produção |
|---|---|---|---|
| Draft | `draft` | Não | Não muda |
| Publish now | `publish` | Sim | Passa a Published, se a transição for permitida |
| Schedule | `future`, com `date_gmt` | Sim | Passa a Scheduled, se a transição for permitida |

- **Pode publicar como Post ou como Page.**
- **Enviar de novo atualiza o mesmo post.** A aplicação guarda o id remoto por conteúdo, site e tipo. Se o post tiver sido apagado no site, cria um novo.
- **Categorias e tags (só em posts):** listas separadas por vírgulas, até 10 de cada, com 60 caracteres no máximo cada. As que não existem no site são criadas (`ensureTerms`).
- **Imagem destacada:** escolhida entre as imagens dos Assets do projeto. É enviada para a biblioteca de media uma só vez: o slug `wcf-` + 16 caracteres do sha256 evita duplicados. O ALT text dos Assets segue para o WordPress.
- **Sincronizar (Sync):** lê de volta o estado de cada post enviado.
  - Um post apagado ou no lixo aparece como tal.
  - Um post agendado que entretanto saiu passa o conteúdo a Published no quadro.
  - Regista `wordpress.synced`.
  - Também pode correr como tarefa agendada (doc 57, Automation).
- **Importar do WordPress** (separador Knowledge): traz posts ou páginas publicados como documentos de conhecimento, em texto simples, e regista `wordpress.imported`.
- **Regra de workflow "criar rascunho WordPress":** quando um conteúdo chega a um estado escolhido, envia-o como rascunho. Nunca publica sozinha.
- **Cada envio fica em Insights**, como `wordpress.published` ("Sent as a WordPress draft", "Published on WordPress" ou "Scheduled on WordPress").

## Como funciona

- **Cliente** (`src/server/wordpress/wordpress-client.ts`): usa a REST API do core (`wp/v2`) com autenticação Basic e a Application Password.
  - A base da API é descoberta pelo cabeçalho `Link: rel="https://api.w.org/"`, por isso funciona com permalinks simples (`?rest_route=`) e com `/wp-json/`.
  - A base descoberta tem de ficar na mesma origem do site configurado.
  - Os pedidos têm um timeout de 20 s. As mensagens de erro do WordPress perdem as tags HTML e ficam limitadas a 200 caracteres.
- **Transporte:** só aceita `https`. A exceção é um site neste computador (`localhost`, `127.0.0.1`, `::1`, `*.localhost`, `*.test`), para testes. A verificação acontece antes de qualquer pedido sair.
- **Credenciais** (`src/server/wordpress/wordpress-settings.ts`): ficam em `UserIntegration` (provider `wordpress`). A Application Password vai cifrada com o mesmo secret-box das outras integrações (AES-256-GCM, chave derivada do `AUTH_SECRET`) e nunca volta ao browser.
- **Publicação** (`src/server/wordpress/wordpress-publish-service.ts`):
  - O título vem do `titleFromSnapshot` do tipo.
  - O corpo vem do `copyFormatter`, convertido em parágrafos HTML com o texto escapado (`textToHtml`).
  - O excerto vem da meta description, quando existe.
- **Migration aditiva** `20261208100000_wordpress_publications`: cria a tabela `WordPressPublication` com a chave única (conteúdo, site, tipo). Não altera nem apaga dados existentes.

## Limitações conhecidas

- **O corpo é texto simples.** O `copyFormatter` também inclui linhas de enum (por exemplo "CONVERSIONS", "LINKEDIN" num anúncio). Serve para o MVP. Um formatador HTML por tipo (blocos Gutenberg para páginas Website) fica para a fase seguinte.
- **Só um site por utilizador.** Vários sites dependem da entidade cliente (doc 57, "Vários websites").
- **A sincronização é a pedido ou agendada, não imediata.** Notificações instantâneas do site precisavam de webhooks, e o WordPress core não os tem: exigem um plugin. Isso contraria a decisão "sem plugin" e fica para o dono decidir 🔒.
- **A importação traz texto, não blocos.** As imagens do post não são importadas para os Assets.
- **O horário do agendamento** é introduzido na hora local do browser e enviado em UTC (`date_gmt`).

## Verificação

- **Testes unitários:**
  - `src/domain/wordpress/wordpress.test.ts`: transporte, URLs, HTML, regras de aprovação e de estado.
  - `src/server/wordpress/wordpress-client.test.ts`: descoberta, erros, atualizar ou recriar um post.
- **Teste de worker** (`tests/worker/wordpress-publish.worker.test.ts`, com um WordPress simulado):
  - recusa publicar sem aprovação, mas envia o rascunho;
  - atualiza o mesmo post e avança o quadro;
  - agenda uma página com a data em GMT;
  - recria um post apagado;
  - **parte 2:** sincroniza estados (publicado, lixo, apagado) e avança o quadro.
- **Testes do cliente (parte 2):** criação de termos e de media sem duplicados, `getPost` e `listPosts`.
- **E2E** (`tests/e2e/wordpress.spec.ts`): a página de definições, a recusa de `http` para um site remoto e a ligação do painel às definições. O CI não tem um site WordPress.
- **Teste real** contra um WordPress 7.1.5 local (PHP embutido com SQLite, só para testes):
  - uma palavra-passe errada dá "WordPress rejected the username or the Application Password.";
  - o rascunho criou o post 5;
  - depois da aprovação, Publish now atualizou o mesmo post 5 para `publish`, sem duplicados, e o conteúdo passou a Published;
  - o agendamento como página criou a página 7 com o estado `future`;
  - os três envios apareceram em Insights.
- **Teste real da parte 2** (2026-12-08, mesmo WordPress local), com o cliente diretamente:
  - `ensureTerms` criou as categorias 2 e 3 e a tag 4. Uma segunda chamada devolveu os mesmos ids, sem duplicados.
  - `ensureMedia` carregou a imagem uma vez (media 8). A segunda chamada reutilizou-a pelo slug.
  - O rascunho 9 ficou com as categorias, a tag e a imagem destacada. `getPost` e `listPosts` leram-no de volta.
- **Teste real da sincronização e da importação** (2026-12-08, mesmo WordPress local), com os serviços da app (`syncPublications`, `importFromWordPress`):
  - Um rascunho publicado diretamente no WordPress passou a `publish` no Sync, e o conteúdo passou a Published no quadro.
  - Enviado para o lixo no site, ficou `trash`. Apagado de vez, ficou `deleted`. Cada mudança ficou registada como `wordpress.synced`.
  - Importar trouxe 2 posts e 3 páginas para o conhecimento e saltou os posts com menos de 40 caracteres de texto. Uma segunda importação deu 2 duplicados e nenhum documento novo.
