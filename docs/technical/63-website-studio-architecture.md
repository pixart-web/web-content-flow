# 63 — Website Studio: arquitetura

**Data:** 2026-12-15 · **Estado:** proposta da PIXART integrada; esquemas WS-A1 e WS-A2 preparados em código (sem base de dados nem interface) · **Fonte:** `WCF_WEBSITE_STUDIO_ARCHITECTURE.md` (PIXART, 15/12/2026), versão 1.0 · **Plano principal:** [61](61-master-execution-plan.md)

O Website Studio é um módulo interno do WCF, desenvolvido de forma independente. Usa os contratos partilhados `AssetRef` e `Job` do Core ([61 §3](61-master-execution-plan.md#3-contratos-partilhados)). As alterações específicas ficam dentro do módulo, e as interfaces comuns integram-se primeiro.

As etapas são três:

- **I:** esquema e testes com adaptadores simulados.
- **II:** ligação aos modelos e à marca.
- **III:** validação da biblioteca partilhada.

**Relação com o Experience Studio:** o editor visual (WS-A3) e as experiências premium (fase 31) ocupam o lugar do antigo "Experience Studio", que estava adiado por decisão ([49](49-local-first-architecture-proposal.md), [57 §6](57-feature-gap-analysis.md)). O plano novo marca-os para a etapa VI. Até o dono confirmar a decisão D-1 do [61](61-master-execution-plan.md#7-decisões-pedidas-ao-dono), só se prepara o esquema, sem editor nem interface.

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

- [ ] A fazer. Adiado para a etapa VI e para a decisão D-1. É o antigo Experience Studio.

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
