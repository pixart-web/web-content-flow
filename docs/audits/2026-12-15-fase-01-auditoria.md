# Fase 01 — Auditoria e consolidação

**Data:** 2026-12-15 · **Máquina:** Mac mini M4 (Mac16,10), 32 GB, macOS 27.2.1, Node 26.9, pnpm 11.9, PostgreSQL 16 (brew) · **Plano:** [61](../technical/61-master-execution-plan.md)

**Teste de aceitação:** repetir a compilação e os testes num ambiente limpo e registar as falhas por módulo.

**Resultado:** aprovado. Todos os passos da CI passam localmente no commit auditado. Não há falhas de código. As duas falhas encontradas pelo caminho eram do ambiente local e estão descritas em §4.

## 1. Estado do repositório

| | |
|---|---|
| Ramo | `feat/wordpress` (PR #94, aberto e por integrar) |
| Commit | `d04104d` — "feat: roadmap round 2 — automation, WordPress part 2, documents, video assembly" |
| `main` | `ee712fe` (#93). O PR #94 leva a parte 1 do WordPress e toda a ronda 2 |
| Alterações locais antes da auditoria | Só o `AGENTS.md`: bloco gerado pelo `next dev`, que fica fora dos commits por decisão |
| Cópias de trabalho | `web-content-flow` (`main`, porta 4395) e `wcf-wordpress` (`feat/wordpress`, porta 4399). As cópias antigas foram removidas a 11/12, e o código delas está no `main` |
| Migrations | 20, todas aditivas (`pnpm migrate:check`) |

## 2. Comandos

Os comandos são os de `.github/workflows/ci.yml` (job `validate`), corridos pela mesma ordem e com as mesmas variáveis de ambiente.

- **Base de dados:** a base local de teste `wcf_transform_test` (as suites limpam as tabelas que usam).
- **Build:** o `pnpm build` corre com as variáveis do passo de build da CI.

```bash
pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
pnpm migrate:check && pnpm security:secrets && pnpm licenses:check && pnpm format:check
pnpm lint && pnpm typecheck && pnpm tokens:check && pnpm test && pnpm build:desktop
pnpm test:provider && pnpm test:prompts && pnpm test:usage && pnpm test:quota
pnpm test:integration && pnpm test:worker && pnpm test:desktop
pnpm test:email && pnpm test:export && pnpm test:security && pnpm audit --prod
pnpm build && pnpm security:client-bundle
pnpm ai:acceptance   # fase 02, fora da CI: precisa do Ollama local
```

## 3. Resultados por módulo

| Módulo / passo | Resultado |
|---|---|
| Schema vs. migrations (`migrate diff`) | Sem diferenças |
| Segurança das migrations | 20 verificadas, nenhuma destrutiva |
| Segredos no repositório | Passou (701 ficheiros) |
| Licenças de produção | Passou. O único `UNLICENSED` é o próprio pacote (privado) |
| Formatação, lint, tipos, design tokens | Passaram |
| Unitários (`pnpm test`) | 398/398. Inclui os 19 testes novos dos contratos, do CS-A1 e do WS-A1 |
| Provider, prompts, uso, quota | 28, 5, 4 e 1 testes. Todos passam |
| Integração (PostgreSQL real) | 34/34 |
| Worker | 25/25 |
| Desktop | 9 passam e 3 são ignorados: são do Windows Hello e do polkit do Linux, que só correm nesses sistemas |
| Email, export, segurança | 18, 3 e 11 testes. Todos passam |
| `pnpm audit --prod` | Sem vulnerabilidades conhecidas |
| Build de produção e bundle do cliente | Passaram |
| Build desktop | Passou |
| E2E (Playwright) | Não corrido nesta sessão. Última corrida a 08/12 sobre o mesmo código: 67 passam e 0 falham (doc [60](../technical/60-wordpress-publishing.md)) |
| Fase 02, `pnpm ai:acceptance` | 8/8 verificações (ver [61, fase 02](../technical/61-master-execution-plan.md#i--fundação)) |

## 4. Falhas encontradas e causa

| # | O que falhou | Causa | Tratamento |
|---|---|---|---|
| A-1 | 12 testes do worker e 3 de integração, na primeira corrida local | O script local não definia `NEXT_PUBLIC_APP_URL`, `AUTH_SECRET`, `AUTH_URL` nem `APP_ENV=test`, que a CI define globalmente. O `getServerEnv()` rejeita a configuração e a falha propaga-se em cascata | Ambiental. Com o ambiente da CI passam 25/25 e 34/34. Não é preciso alterar código |
| A-2 | `next build` na réplica | Faltavam o `AI_FAKE_OPENAI_ENABLED=false` e o `SUPPORT_EMAIL`, que o passo de build da CI define | Ambiental. Passa com as variáveis certas |
| A-3 | `prisma migrate reset` recusado | O Prisma 7 bloqueia o reset quando é pedido por um agente sem consentimento explícito do dono | Não foi contornado. As suites de integração e do worker limpam as tabelas que usam, por isso a base existente serve como ambiente limpo |

**Observação:** correr `pnpm test:worker` localmente sem as variáveis da CI dá um erro do zod sem contexto. Fica como possível melhoria: um `tests/support` que carregue valores de teste por omissão. Não é uma regressão.

## 5. Mapa das fases para o código

O estado e a evidência de cada uma das 40 fases estão em [61 §5](../technical/61-master-execution-plan.md#5-fases-estado-verificado-e-evidência).

| Estado | Fases |
|---|---|
| ✅ Aceitação aprovada | 01, 02 (PR #94), 05 (D-2, 19/12) |
| 🟡 Parcial | 03, 04, 06, 07, 10, 18, 19, 20, 28, 29, 30, 33, 34, 35, 36, 37, 38, 39, 40 |
| ⏳ Por desenvolver | 08, 09, 11, 12, 13, 14, 15, 16, 17, 21, 22, 23, 24, 25, 26, 27, 31, 32 |

**Funcionalidades preservadas:** esta sessão não alterou nem removeu nenhuma funcionalidade existente. Os ficheiros novos são:

- `src/domain/studio-contracts/`, `src/domain/cinema/` e `src/domain/website-studio/`: só tipos e funções puras, sem importações pela app;
- `scripts/check-local-runtime-acceptance.ts`, com o script `ai:acceptance` no `package.json`;
- os documentos 61, 62 e 63 e esta auditoria.

## 6. Riscos

- **PR #94 grande e por integrar:** o código auditado vive num ramo. Cada nova fase sobre ele aumenta o risco de conflito com o `main` (decisão D-7).
- **Duas filas:** `GenerationJob` (texto) e `VideoRender` (vídeo) têm ciclos de estado diferentes. O contrato `Job` unifica-as no papel, e a convergência precisa de uma migração aprovada.
- **Ativos sem revisões:** é a lacuna que mais fases bloqueia (05, 10, 18, 20, 29, 33 e o teste entre Studios).
- **Memória:** o modelo de texto ocupa 7,8 GB a correr. Os modelos de imagem e de vídeo locais não cabem ao mesmo tempo num Mac de 16 GB. O LF-19 continua por medir num Mac real de 16 GB.
- **Ollama partilhado com o Kiko:** há modelos instalados que não vêm do catálogo do WCF (por exemplo, `x/flux2-klein`). Nenhum entra em uso sem passar pelo catálogo, com a licença verificada.
