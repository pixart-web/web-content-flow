# Web Content Flow — Estado real do projeto

**Data:** 2026-11-28 · **Base:** `main` em `30711e0` (depois do PR #76)
**Método:** verificações corridas localmente neste commit (macOS 27.2.1, Apple M4, 32 GB, Node 24, pnpm 11.9), resultados do GitHub Actions e leitura do código. Quando a documentação e o código divergem, prevalece o código.

> **Atualização de 2026-12-15:** o estado verificado das 40 fases do plano novo está no [61](../technical/61-master-execution-plan.md), e a auditoria da fase 01 em [2026-12-15-fase-01-auditoria.md](2026-12-15-fase-01-auditoria.md). Este documento fica como retrato de 2026-11-28.

A auditoria de passagem de responsabilidade de 2026-11-13, anterior à decisão local-first, está arquivada em [2026-11-13-handover-audit.md](2026-11-13-handover-audit.md).

Documentos relacionados: [arquitetura local-first e estado do backlog LF](../technical/49-local-first-architecture-proposal.md#12-estado-de-execução-2026-11-28) · [desktop runtime](../technical/52-desktop-runtime.md) · [avaliação de modelos](../technical/48-local-model-evaluation-macos.md) · [Creative AI Workspace](../technical/55-creative-ai-workspace-proposal.md) · [prontidão da v0.1.0](../operations/21-release-v0.1.0-readiness.md)

## 1. Resumo executivo

| Pergunta | Resposta curta |
|---|---|
| O que é o produto hoje? | Uma app **local-first**: desktop Electron (macOS, Windows, Linux) com PostgreSQL embebido, worker local e IA local via Ollama. Também corre como servidor privado (Docker Compose), ao qual a app desktop se pode ligar. Nenhum serviço pago ou cloud é obrigatório. |
| O `main` está verde? | **Sim.** Os workflows CI, Server e Desktop passaram em `30711e0`. Localmente também passaram lint, typecheck, tokens, 273 testes unitários, testes desktop, `migrate:check`, build desktop, `.dmg`, smoke e E2E desktop sem rede (§3). |
| Há uma versão instalável? | **Há pacotes sem assinatura**, gerados em cada push ao `main`: `.dmg` arm64 com assinatura ad-hoc, `.zip` Windows, `.deb` e `.tar.gz` Linux. **Nenhuma release foi publicada.** A v0.1.0 interna existe como **rascunho** desde 2026-11-29 (tag `v0.1.0` em `a9d72e0`) e é distribuída a partir dele, depois da checklist ([ops/21](../operations/21-release-v0.1.0-readiness.md)). |
| A IA local funciona? | **Sim, no perfil Standard (32 GB):** `gemma4:12b-it-qat` passa todos os casos da suite 1.6.0 com 0 alegações inventadas. **O perfil Essential (16 GB) não tem modelo aprovado** (LF-19); nesses computadores a geração fica em mock ou usa um servidor privado. A revisão humana continua obrigatória (ADR-077). |
| A interface está fechada? | **Sim, com uma exceção.** O redesign Studio (S0–S6) foi integrado, com axe WCAG 2.2 AA sem violações e zoom a 200% verificado. Falta o teste com VoiceOver, que tem de ser feito por uma pessoa. |
| O que falta para distribuir sem avisos? | Assinatura Apple (Developer ID + notarização) e certificado Windows. São decisões e custos do dono do produto. Sem eles não há atualizações automáticas. |

## 2. Repositório e controlo de versões

| Item | Estado | Evidência |
|---|---|---|
| Visibilidade | **Público.** Uma release publicada fica visível para qualquer pessoa (ver D-7) | `gh repo view` |
| `main` | `30711e0`, sem alterações por integrar. Nenhum PR aberto | `git status`, `gh pr list` |
| Proteção do `main` | **Nenhuma.** Os merges só acontecem com autorização explícita do dono e com o CI verde | API `branches/main/protection` → 404 |
| Ramos | `main`. `exp/lf19-product-grounding` guarda uma experiência e não é para integrar. `spike/l0` é histórico. Há dois ramos remotos do Dependabot sem PR | `git branch -a` |
| Tags e releases | Tag `v0.1.0` (`a9d72e0`). Release v0.1.0 em **rascunho**, não publicada (2026-11-29) | `gh release list` |
| Workflows | `ci.yml` (validação, testes, E2E web), `server.yml` (imagem do servidor privado), `desktop.yml` (build, testes, smoke, E2E e pacotes nos 3 SO), `desktop-release.yml` (tag `vX.Y.Z` → release em rascunho; correu pela 1.ª vez com a `v0.1.0`, com sucesso) | `.github/workflows/` |
| PRs integrados desde a auditoria de 13/11 | #1–#76 (exceto os fechados #7–#14, #27–#30, #45). Os últimos são #69–#72 (Studio S3–S6), #73–#74 (LF-19), #75 (zoom 200%) e #76 (aviso de atualizações) | `gh pr list --state merged` |

## 3. Verificações executadas (2026-11-28, `30711e0`)

| Verificação | Resultado |
|---|---|
| Prettier nos ficheiros do Git | PASS. `pnpm format:check` falha nesta máquina por causa de `.impeccable/hook.cache.json`, uma cache local que não está no Git e que só é ignorada em `.git/info/exclude`. Não afeta o CI. O PR desta revisão acrescenta `.impeccable` ao `.prettierignore` |
| `lint` · `typecheck` · `tokens:check` | PASS · PASS · PASS |
| `test` (unitários) | PASS: 273 |
| `test:desktop` (PostgreSQL embebido real) | PASS: 9. Ignorados 3, porque são os testes de Windows Hello e polkit, que só correm nesses SO (no CI correm) |
| `migrate:check` | PASS: 16 migrations, nenhuma destrutiva |
| `build:desktop` + `package-macos.mjs` | PASS. `.dmg` com 241 MB e checksum `hdiutil` válido. App com 464 MB, arm64, macOS ≥ 13, Electron 45.4.1, assinatura **ad-hoc** (`codesign --verify --deep --strict` OK, sem TeamIdentifier) |
| Gatekeeper com quarentena simulada | `spctl --assess` responde **rejected**, como esperado sem Developer ID. Ver o procedimento de instalação em [ops/21](../operations/21-release-v0.1.0-readiness.md) |
| `desktop-smoke.mjs` | PASS em darwin-arm64: 1.º e 2.º arranque, encerramento limpo |
| `test:desktop:e2e` (com guarda sem rede) | PASS: 1/1, o percurso do dono em dois arranques |
| CI do `main` | CI, Server e Desktop **success** em `30711e0` (CI: run 46076667775) |
| Não verificado nesta revisão | A app empacotada instalada a partir do `.dmg`, com o Porta-chaves real. A IA local dentro da app empacotada. A atualização de uma versão para outra. Esses passos estão na [checklist de aceitação](../operations/20-desktop-macos-acceptance-checklist.md) e têm de ser feitos por uma pessoa |

## 4. Estado por área

| Área | Estado | Notas |
|---|---|---|
| Módulos de conteúdo (Brand Profile, Website, Social, Ads, Video, Copy, Calendar) | Completo | Versões imutáveis, regeneração por secção, provenance, exportações |
| Modo local (`APP_MODE=local`) | Completo | Um dono por instalação, sem email, sem páginas de marketing, segredos no Porta-chaves |
| Base de dados local | Completo | PostgreSQL 16 embebido, migrations no arranque com snapshot prévio, restauro reversível, pacote de workspace |
| Worker e manutenção | Completo | Processos supervisionados pelo Electron. Drain no encerramento (até 90 s) |
| IA local (Ollama) | Completo no Standard; Essential em aberto | Catálogo com licenças e digest, download verificado, avaliação no próprio computador antes de ativar |
| Conhecimento por cliente (bge-m3 + pgvector) | Completo | Isolamento por projeto. Revisão de alegações (B5) ligada por omissão |
| Skills | Completo | Formato de pacote e módulos como skills |
| Servidor privado | Completo | Docker Compose. A app desktop liga-se por `https://`. Não há tokens de dispositivo nem sincronização |
| App desktop macOS | Parcial | Falta assinatura, notarização e atualizações automáticas. Há aviso de atualizações a pedido |
| Windows / Linux | Parcial | Pacotes sem assinatura verificados no CI. Falta instalador NSIS, AppImage e testes em hardware real (GPU, Ollama) |
| Interface (Studio) | Completo | Tema Studio e claro, Command Bar, axe AA, zoom 200%. Falta o VoiceOver |
| Modo `server` (web) | Mantido verde no CI | Sem deployment. O Render está suspenso desde a decisão local-first |

## 5. IA local

| Perfil | Hardware | Modelo | Estado |
|---|---|---|---|
| Essential | 16 GB | — | **Sem modelo aprovado.** `qwen3.5:4b` é `not_recommended`; `ministral-3:3b`, `phi4-mini:3.8b` e `granite4:3b` são `rejected` (inventam atributos do produto). `gemma3:4b` não entra no catálogo por causa da licença |
| Standard | 32 GB | `gemma4:12b-it-qat` | `candidate`, passa a suite 1.6.0 com 0 alegações inventadas. p50 entre 19 e 108 s por caso num M4 |
| Advanced | 64 GB | o mesmo do Standard | Sem modelo próprio avaliado |
| Conhecimento | qualquer | `bge-m3` (MIT) | Ativo quando descarregado |

O plano para o Essential com modelos de 7–8B está em [56](../technical/56-lf19-7-8b-evaluation-plan.md). Os modelos instalados neste Mac, partilhados com o KIKO, estão inventariados em [ops/21 §5](../operations/21-release-v0.1.0-readiness.md#5-inventário-de-modelos-ollama-neste-mac).

## 6. Bloqueios e riscos para a v0.1.0 interna

| ID | Item | Tipo | Bloqueia a v0.1.0 interna? |
|---|---|---|---|
| R-01 | O repositório é público, por isso uma release publicada é pública | Decisão D-7 | **Resolvido (2026-11-28):** a v0.1.0 é distribuída a partir do rascunho, sem publicar (ops/21 §2.4) |
| R-02 | A app empacotada instalada nunca foi testada de ponta a ponta por uma pessoa (Porta-chaves real, primeiro arranque, IA local) | Validação | **Sim.** É a [checklist de aceitação](../operations/20-desktop-macos-acceptance-checklist.md) |
| R-03 | O workflow `desktop-release.yml` nunca tinha corrido | Técnico | **Resolvido (2026-11-29):** correu com a `v0.1.0` e criou o rascunho. Os checksums conferem |
| R-04 | Sem assinatura Apple: Gatekeeper bloqueia, e o macOS 15+ exige "Abrir mesmo assim" em Definições do Sistema | Custo / decisão | Não, para uso interno com instruções |
| R-05 | Com assinatura ad-hoc, cada versão nova tem outra identidade; o Porta-chaves pode pedir autorização ao abrir depois de atualizar | Técnico | Não, mas está por verificar (checklist §J) |
| R-06 | Essential (16 GB) sem modelo aprovado | Produto | Não: a app explica e fica em mock |
| R-07 | Só arm64: Macs Intel não suportados | Âmbito | Não, se for declarado nas notas |
| R-08 | VoiceOver por testar | Acessibilidade | Não, para uso interno |

## 7. Decisões pendentes do dono do produto

| ID | Decisão | Estado |
|---|---|---|
| D-1…D-3 | Render, DNS, SMTP | Substituídas pela decisão local-first (doc 49). O modo `server` e o SMTP ficam opcionais |
| D-4 | IA pelo Nodera ou gateway próprio | O caminho principal é o gateway próprio com Ollama. O Nodera fica como integração opcional |
| D-5 | Edições e máquinas de teste | macOS: Mac M4 32 GB. **Faltam** um Mac com 16 GB (LF-19) e uma máquina Windows |
| D-6 | Kiko | Projeto à parte. Partilha o serviço Ollama e `~/.ollama` neste Mac |
| D-7 | O repositório deve ser público? | **Em aberto.** Já não bloqueia a v0.1.0, que é distribuída a partir do rascunho (decisão de 2026-11-28) |
| D-8 | Apple Developer Program e certificado Windows | Em aberto. Bloqueia a distribuição sem avisos e as atualizações automáticas |

## 8. Próximos passos recomendados

1. ~~Decidir como distribuir a v0.1.0~~: a partir do rascunho (decidido a 2026-11-28).
2. ~~Criar a tag `v0.1.0`~~: feito a 2026-11-29. O rascunho tem os 4 pacotes e o `SHA256SUMS.txt`.
3. Executar a [checklist de aceitação macOS](../operations/20-desktop-macos-acceptance-checklist.md) com o `.dmg` do rascunho. Se passar, distribuir a partir do rascunho, sem publicar.
4. LF-19: decidir se se descarregam os candidatos de 7–8B e se se arranja um Mac com 16 GB ([56](../technical/56-lf19-7-8b-evaluation-plan.md)).
5. Fazer o teste com VoiceOver.
