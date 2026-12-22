# 63 — Website Studio: arquitetura

**Data:** 2026-12-15 · **Estado:** proposta da PIXART integrada; esquemas WS-A1 e WS-A2 preparados em código (sem base de dados nem interface) · **Fonte:** `WCF_WEBSITE_STUDIO_ARCHITECTURE.md` (PIXART, 15/12/2026), versão 1.0 · **Plano principal:** [61](61-master-execution-plan.md)

O Website Studio é um módulo interno do WCF, desenvolvido de forma independente. Usa os contratos partilhados `AssetRef` e `Job` do Core ([61 §3](61-master-execution-plan.md#3-contratos-partilhados)). As alterações específicas ficam dentro do módulo, e as interfaces comuns integram-se primeiro.

As etapas são três:

- **I:** esquema e testes com adaptadores simulados.
- **II:** ligação aos modelos e à marca.
- **III:** validação da biblioteca partilhada.

**Relação com o Experience Studio:** o editor visual (WS-A3) e as experiências premium (fase 31) ocupam o lugar do antigo "Experience Studio", que estava adiado por decisão ([49](49-local-first-architecture-proposal.md), [57 §6](57-feature-gap-analysis.md)). O plano novo marca-os para a etapa VI. A decisão D-1 do [61](61-master-execution-plan.md#7-decisões-pedidas-ao-dono) foi aprovada a 21/12, e o editor está feito (§3, WS-A3).

## 1. Ponto de partida no código atual

| Peça existente | Onde | Serve a | Limite atual |
|---|---|---|---|
| Website setup: tipo de site, páginas, conversão | `src/domain/website/website-schemas.ts`, módulo Website | WS-A1, fase 29 | As páginas são conteúdos gerados (texto e SEO), não uma árvore de componentes. Não há rotas nem IDs de secção estáveis entre versões |
| Sitemap e navegação | `src/domain/website/sitemap.ts`, `/app/projects/:id/sitemap` | fase 29 | Não deteta páginas órfãs |
| SEO Studio: metas, headings, links internos, JSON-LD, legibilidade | `src/domain/seo/`, `/app/projects/:id/seo` | fase 33 | Analisa o texto. Não há HTML exportado para verificar |
| Brand Profile versionado (paleta) e Assets (logótipos, fontes) | `BrandProfileVersion`, `Asset` | WS-A2 | As cores e as fontes não são tokens referenciáveis por componentes |
| Publicação WordPress pela REST API do core: rascunho, agendamento, importação, sincronização | `src/server/wordpress/`, doc [60](60-wordpress-publishing.md) | WS-A5 | Publica conteúdo, não um site. Não há prévia nem reversão de revisão do lado do WordPress |
| Exportação de conteúdos em txt, md, json e csv | `src/server/export/` | WS-A4 | Não há HTML, CSS nem manifesto com hashes |

## 2. Documento interno

O exemplo mínimo é este:

```json
{"schemaVersion":1,"pages":[{"id":"home","path":"/","sections":[{"id":"hero","type":"banner","image":"a1"}]}]}
```

- **Contexto externo:** o cliente, o projeto e a revisão ficam fora do documento (`StudioContext`).
- **Referências a ativos:** o `a1` remete para uma entrada `AssetRef` no manifesto.
- **Versão desconhecida:** o documento é conservado e a incompatibilidade é indicada.
- **Referência em falta:** se faltar o `a1`, a exportação fica bloqueada (`websiteExportReadiness`).

**Preparado em código (etapa I):**

- **Ficheiro:** `src/domain/website-studio/website-document.ts`. Fica numa pasta à parte de `src/domain/website/`, para não tocar no módulo Website atual.
- **Árvore tipada:** `banner`, `text`, `gallery` e `cta`, com propriedades validadas por tipo.
- **Unicidade:** IDs de página e de secção únicos em todo o documento, e rotas únicas.
- **Rotas seguras:** minúsculas, sem `..` e sem barra final.
- **Ligações dos CTA:** só aceitam rota interna ou `https:` (bloqueia `javascript:`).
- **Testes:** `website-document.test.ts`.

## 3. Subfases

### WS-A1 · Páginas, secções e componentes

Depende de 01. Validar na fase 29.

Árvore tipada com IDs estáveis, propriedades validadas e rotas únicas. Os dados ficam separados da apresentação: as secções têm só dados, e a apresentação é referenciada pelo WS-A2.

**Teste de aceitação:** duplicar uma página com IDs novos e rejeitar uma colisão de rota. Reabrir um documento antigo depois de uma migração feita numa cópia.

- [x] **Esquema e duplicação:** `src/domain/website-studio/website-document.ts`.
  - **Testes:** `duplicates a page with new page and section ids`, `rejects a duplicate onto a route that is already used` e `rejects colliding routes, page ids and section ids`.
  - **Comando:** `pnpm exec vitest run src/domain/website-studio src/domain/studio-contracts`.
  - **Resultado em 2026-12-15:** passa. **Commit:** PR #94.
- [ ] **Migração em cópia:** só há a v1. O caminho está preparado (`openVersioned` conserva o original e devolve `unsupported_version`), mas o teste só faz sentido quando existir uma v2.
- [ ] **Persistência:** só depois da decisão D-2.

### WS-A2 · Templates e identidade

Depende de WS-A1 e 10. Validar na fase 30.

Guarda versões de componentes originais e referências a cores, fontes e recursos, e distingue valores herdados de valores locais.

**Teste de aceitação:** trocar a paleta em duas páginas e preservar uma cor personalizada. Repor a versão anterior.

- [x] Modelo feito a 19/12: `src/domain/website-studio/theme.ts`. O tema tem tokens de cor e de fonte, com revisão, gerados a partir da paleta do Brand Profile. Um documento de apresentação separado liga cada propriedade de página a um token (herdada) ou a um valor próprio (local). Trocar a paleta cria uma revisão, e repor acrescenta uma cópia da anterior, sem reescrever o histórico. O teste de aceitação passa (`theme.test.ts`). Falta a persistência (D-2) e as versões de componentes, que chegam com o editor (WS-A3).

### WS-A3 · Editor visual

Depende de WS-A2. Validar na fase 30.

Arrastar, mover por teclado e redimensionar são operações reversíveis sobre a árvore. A prévia usa o mesmo renderizador.

**Teste de aceitação:** mover uma secção por teclado, desfazer e comparar o documento. Verificar as larguras de 360, 768 e 1440 px.

- [x] **Feito a 21/12, depois de a D-1 ser aprovada.**
  - **Operações:** `src/domain/website-studio/editor.ts`. Mover, editar, acrescentar e retirar secções, e mudar o título da página, são funções puras de um documento válido para outro, e o original nunca é alterado. O histórico guarda documentos inteiros, por isso desfazer repõe exatamente o documento anterior. Alt+↑ e Alt+↓ movem a secção com foco. Escrever num campo conta como um só passo.
  - **Renderizador:** `src/domain/website-studio/render.ts`. É o mesmo para a prévia ao vivo, para a página guardada (`…/website-editor/preview`) e, mais tarde, para a exportação do WS-A4. O texto é escapado e as ligações só aceitam rotas internas ou `https:`. As cores vêm do WS-A2, e uma cor com contraste abaixo de 4,5:1 é substituída. Não há scripts nem ficheiros externos.
  - **Armazenamento:** `src/server/studios/website-editor-studio.ts`. Usa os três documentos da D-2 (`WEBSITE`, `WEBSITE_THEME` e `WEBSITE_PRESENTATION`) e o mais recente de cada tipo no projeto. O site começa a partir do Site plan (fase 29) e do brand kit. Cada gravação fixa as imagens no manifesto, na revisão atual do ativo. Uma gravação feita a partir de uma revisão desatualizada é recusada sem escrever nenhum dos dois documentos.
  - **Movimento (fase 31):** campo opcional `motion` no `PresentationV1Schema`. É apresentação e não dados, e os documentos anteriores continuam válidos.
  - **Testes:** `editor.test.ts`, `render.test.ts`, `tests/integration/website-editor.integration.test.ts` e `tests/e2e/website-editor.spec.ts`.
  - **Limites:**
    - um site por projeto;
    - as galerias mostram-se mas não se criam no editor;
    - não há versões de componentes nem arrastar com o rato.

### WS-A4 · Geração e exportação

Depende de WS-A1 e WS-A2. Validar na fase 33.

Gera HTML, CSS e recursos locais a partir de uma revisão fixa. Escapa o texto, valida os caminhos e emite um manifesto com hashes.

**Teste de aceitação:** exportar duas vezes e comparar os hashes. Abrir sem rede e verificar ligações, imagens e ausência de credenciais.

- [ ] A fazer. O WS-A1 já valida as rotas (sem `..`) e as ligações (sem `javascript:`), que são a base do escape e da validação de caminhos.

### WS-A5 · Publicação e alojamento

Depende de WS-A4 e 04. Validar na fase 33.

- **Adaptadores:** WordPress e Servon ficam separados.
- **Sequência:** preparar a prévia, validar o domínio e as permissões, ativar a revisão e conservar a anterior.
- **Segredos:** guardam-se fora do projeto.

**Teste de aceitação:** simular uma falha antes da ativação e confirmar que o site anterior continua disponível. Repetir e testar a reversão sem alterar DNS real.

- [ ] **Parcial:** o adaptador WordPress existe para conteúdos, e a Application Password está cifrada na base de dados (doc 60).
- [ ] **Falta:**
  - o adaptador Servon, que é um contrato por definir;
  - a ativação por revisão e a reversão.

## 4. Teste de integração entre Studios

É o mesmo teste do [62 §4](62-cinema-studio-architecture.md#4-teste-de-integração-entre-studios): a imagem `a1` no banner e na primeira cena, revisões fixas por documento e a recusa a outro cliente. Está provado ao nível dos contratos em `studio-contracts.test.ts`. A prova completa espera pela persistência das revisões (decisão D-2).

## 5. Riscos

- **Segurança da exportação:** o HTML gerado é conteúdo de cliente publicado na web. Escape, CSP e ausência de credenciais são critérios de aceitação, não melhorias.
- **Âmbito:** o editor visual é a peça mais cara do plano. Mantê-lo fora até haver WS-A1 e WS-A2 persistidos evita refazer o modelo.
- **Servon:** a publicação em alojamento próprio depende de um contrato que ainda não existe. A reversão tem de funcionar sem tocar em DNS real.
