# 61 — Plano de execução: 40 fases

**Data:** 2026-12-15 · **Fonte:** `WCF_MASTER_ROADMAP.md` (PIXART, 15/12/2026, versão 1.0) · **Base verificada:** ramo `feat/wordpress` em `d04104d` (PR #94, por integrar no `main`, que está em `ee712fe`) · **Auditoria:** [fase 01](../audits/2026-12-15-fase-01-auditoria.md) · **Arquiteturas:** [62 Cinema Studio](62-cinema-studio-architecture.md), [63 Website Studio](63-website-studio-architecture.md)

Este documento passa a ser o roadmap oficial do WCF. O [57](57-feature-gap-analysis.md) continua a ser a lista de funcionalidades por área, mas as fases, as dependências e o estado ficam aqui.

**Correspondência com o roadmap anterior de 8 fases:**

| Fase antiga | Fases novas |
|---|---|
| Fase 05 (Experience Studio) | Etapa VI (29–33) |
| Fase 07 (WordPress) | Fase 33 |
| Fase 08 (utilizadores, roles, sincronização) | Fase 40 |

## 1. Regras de acompanhamento

- **Concluída:** só quando o teste de aceitação da linha foi aprovado, as regressões foram verificadas e a documentação está atualizada. Cada linha leva a referência ao teste e ao commit.
- **Contagem:** conta fases concluídas sobre 40. Não se estima esforço por percentagem.
- **Dependências:** uma dependência indica o mínimo para validar a entrega.
- **Protótipos:** podem usar simulações, desde que estejam identificadas como tal.
- **Antecedentes:** S0–S6 (redesign Studio, doc [55](55-creative-ai-workspace-proposal.md)) são antecedentes. As 10 subfases técnicas (CS-A1…A5 e WS-A1…A5) ficam dentro das 40 fases.
- **Publicações, pagamentos e campanhas:** usam sempre ambientes de teste.

**Legenda do estado verificado:**

| Estado | Significado |
|---|---|
| ✅ | Aceitação aprovada |
| 🟡 | Parcial: existe código que serve a fase, mas o teste de aceitação ainda não passa |
| ⏳ | Por desenvolver |
| 🔵 | O teste de aceitação passa localmente; falta o commit e a revisão do dono |
| 🔒 | Bloqueada por uma decisão ou recurso do dono (§7) |

## 2. Contagem

| | Concluídas (C) | Parciais ou em validação (V) | Planeadas ou por desenvolver (P) |
|---|---|---|---|
| Plano de 13/12 (histórico) | 0 (1 em curso) | 8 | 31 |
| **Verificado a 19/12** | **3** ✅ (01 e 02, PR #94; 05, D-2) | **19** 🟡 | **18** ⏳ |
| **Verificado a 20/12** | **5** ✅ (01, 02, 05, e 03 e 04 a 20/12) | **17** 🟡 | **18** ⏳ |
| **Fim do dia 20/12** | **38** ✅ (01 a 29 e 32 a 40; no `main` a 21/12, PR #103) | **1** 🟡 (30) | **1** ⏳ (31), as duas paradas pela D-1 |
| **21/12 (D-1 aprovada)** | **40** ✅ (30 e 31 por integrar no `main`) | **0** | **0** |

**Fases concluídas: 40/40** a 21/12. As fases 01 a 29 e 32 a 40 estão no `main` desde 21/12 (PRs #101, #102 e #103). As fases 30 e 31, o editor visual (antigo Experience Studio), foram feitas a 21/12 depois de a D-1 ser aprovada, e ainda não estão no `main`. As fases 18 a 40 têm uma página cada no separador **Studios** do projeto. **Percentagem por critérios verificáveis:** 100% neste ramo; 96% no `main` até ao merge das fases 30 e 31. O método está no [relatório técnico](../audits/2026-12-15-relatorio-tecnico.md#2-percentagem-real-de-cada-uma-das-40-fases). A percentagem conta critérios provados, não esforço.

**Diferenças em relação ao histórico:**

- **12 (AI Image Generation) e 24 (Nulls Integration):** estavam em "V", mas não têm código no WCF. Passam a ⏳.
- **37 (Kiko Autopilot):** estava em "V". O WCF tem agendador e agentes próprios, mas não há integração com o Kiko. Passa a 🟡.
- **Fases "P" com código parcial:** 04, 07, 18, 19, 20, 28, 29, 33, 34, 35, 36, 38, 39 e 40 já têm código que serve parte da entrega. Passam a 🟡.

## 3. Contratos partilhados

O Core gere o cliente, a marca, o projeto, as permissões, a biblioteca e a fila. Cada Studio mantém o seu próprio documento versionado.

| Contrato | Proposta | Hoje no código | Preparado a 15/12 |
|---|---|---|---|
| `AssetRef(tenantId, assetId, revision, sha256)` | Imutável. Acesso verificado em cada leitura. Versões fixas nas exportações | `Asset` tem `sha256` e está isolado por projeto (o dono é verificado em todas as rotas). **Não há revisões** | Esquema, manifesto e bloqueio de exportação em `src/domain/studio-contracts/` |
| `Job(tenantId, projectId, kind, inputRevision, idempotencyKey, status, outputs)` | Chaves isoladas por cliente. Fila → execução → sucesso, erro ou cancelamento. Só se publicam resultados completos | `GenerationJob` (texto: leases, tentativas, cancelamento, `@@unique([projectId, idempotencyKey])`) e `VideoRender` (vídeo, com idempotência desde 19/12), unidos pelo motor comum `src/server/jobs/job-engine.ts` (20/12) | Contrato, transições e `publishableOutputs` |
| Modelos locais por omissão | Licença comercial, memória e integridade verificadas. Serviços pagos sempre opcionais. Nenhum envio externo automático | Catálogo com licenças Apache-2.0 e MIT, digest fixo, aceitação da licença antes do download, perfis de hardware (`src/desktop/ai/`). Desde 20/12 os modelos de imagem e vídeo do ComfyUI também estão no catálogo, e cada ficheiro é verificado por SHA-256 antes da ativação | Aceitação da fase 02 (`pnpm ai:acceptance`) |
| WCF ↔ Kiko | O WCF guarda conteúdos e aprovações. O Kiko executa por uma interface autenticada e versionada. A aprovação é revalidada antes de publicar | ADR-076 (API `/api/v1/`) está *Proposed* e adiado. A publicação WordPress já verifica o estado no momento do envio | — |

**Tenant:** hoje o isolamento faz-se pela conta dona (`User`). O `Client` é um agrupamento de projetos dentro da conta. A decisão D-2 (§7) fixa o que é `tenantId` antes de qualquer migração.

## 4. Primeira sessão (15/12): o que foi feito

1. **Repositório:** ramo `feat/wordpress`, commit `d04104d`. A única alteração local era o `AGENTS.md` (gerado pelo `next dev`, fica fora dos commits). Os comandos reais vêm do `package.json` e de `.github/workflows/ci.yml`.
2. **Fase 01:** cada fase foi mapeada para código, testes e lacunas (§5). A base S0–S6 foi reproduzida: a réplica local da CI passou toda ([auditoria §3](../audits/2026-12-15-fase-01-auditoria.md#3-resultados-por-módulo)).
3. **Falhas da base:** não há nenhuma falha reproduzível de código. As falhas encontradas eram do ambiente local: faltavam as variáveis que a CI define. Com a base verde, a fase 02 foi validada no Mac mini M4 de 32 GB, sem nenhuma transferência de modelos.
4. **Esquemas CS-A1 e WS-A1:** preparados com os exemplos mínimos e testados. Os contratos comuns foram revistos antes de qualquer persistência: nenhuma migration nova. Os editores ficam para as etapas IV e VI.
5. **Resumo:** na auditoria (§6) e no fim deste documento (§8).

## 5. Fases, estado verificado e evidência

### I · Fundação

| Fase | Entrega | Depende de | Teste de aceitação | Hist. | Estado verificado e evidência |
|---|---|---|---|---|---|
| 01 | Auditoria e consolidação | — | Repetir a compilação e os testes num ambiente limpo e registar falhas por módulo | C | ✅ **Aceitação aprovada a 15/12:** réplica local de todos os passos da CI (format, lint, typecheck, tokens, 398 unitários, 34 de integração, 25 do worker, desktop, email, export, segurança, licenças, segredos, `pnpm audit`, build). Resultados por módulo na [auditoria](../audits/2026-12-15-fase-01-auditoria.md). **Commit:** PR #94 |
| 02 | Local AI Runtime | 01 | Executar inferência sem rede e recuperar de um modelo em falta | V | ✅ **Aceitação aprovada a 15/12:** `pnpm ai:acceptance` (`scripts/check-local-runtime-acceptance.ts`). Usou o `gemma4:12b-it-qat` no Mac mini M4 de 32 GB, com todos os pedidos confinados ao loopback e zero bloqueados. Inferência a frio 14,6 s, a quente cerca de 6 s, pico de memória do Ollama 7,8 GB, disco livre 105 GB antes e depois. Um modelo em falta dá `model_missing` e um erro limpo, e a inferência seguinte recupera. Nenhum modelo descarregado. **Commit:** PR #94 |
| 03 | Model Hub | 02 | Verificar versão, licença e hash antes de ativar um modelo e rejeitar um ficheiro alterado | V | ✅ **Aceitação aprovada a 20/12:** `pnpm models:verify --tamper-proof` (`scripts/check-model-integrity.ts`) verifica no disco, por SHA-256, todos os modelos do catálogo instalados nesta máquina (FLUX.2 klein e Wan 2.2 no ComfyUI, e seis modelos de texto no Ollama) e rejeita um clone real com um byte alterado: um ficheiro do FLUX.2 e os pesos do `granite4:3b`. A ativação exige a licença aceite, a versão mínima do runtime e os ficheiros íntegros (`src/desktop/ai/comfyui-models.ts`; no desktop, `wcf:ai-activate` verifica os blobs do Ollama). O catálogo de imagem e vídeo está em `src/desktop/ai/comfyui-catalog.ts`. A voz entra na fase 25 (D-4) |
| 04 | Creative Processing Engine | 02 | Cancelar uma tarefa e reiniciar a fila sem duplicar resultados | P | ✅ **Aceitação aprovada a 20/12:** o critério passa para texto e vídeo. **Texto (novo):** cancelar uma tarefa em espera pára-a logo; uma tarefa em curso aborta a chamada ao modelo e não grava nenhum resultado; um cancelamento que chega depois de gravar mantém o resultado; um reinício da fila nunca volta a correr uma tarefa cancelada nem duplica uma que não foi (`tests/worker/job-cancellation.worker.test.ts`, 10 testes). **Vídeo:** `tests/integration/video-render-jobs.integration.test.ts` (19/12). **Motor comum:** `src/server/jobs/job-engine.ts`, com um só vocabulário de estados (contrato `Job`), um só cancelamento e uma lista por projeto para as duas tabelas (D-8 revista) |
| 05 | Creative Library | 01 | Importar, versionar e restaurar um recurso sem o expor a outro cliente | V | ✅ **Feito a 19/12 (D-2):** revisões imutáveis (`AssetRevision`), restauro como revisão nova e isolamento por conta, provados em `studio-persistence.integration.test.ts`. A interface das revisões ainda não existe |

### II · Inteligência e marca

| Fase | Entrega | Depende de | Teste de aceitação | Hist. | Estado verificado e evidência |
|---|---|---|---|---|---|
| 06 | Company Intelligence | 05 | Extrair o perfil de duas empresas e associar cada facto à fonte correta | V | ✅ **Aceitação aprovada a 20/12:** `tests/integration/company-intelligence.integration.test.ts` (4): perfil de duas empresas a partir dos documentos de conhecimento; cada facto cita o excerto e o documento certos, um facto que cita o documento errado é corrigido e uma citação inexistente é rejeitada (`quote_not_found`). Código: `src/domain/company-intelligence/company-profile.ts`, secção na página Knowledge. **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 07 | Business & Marketing Strategy | 06 | Criar um plano por objetivo e bloquear a aprovação se faltar público ou indicador | P | ✅ **Aceitação aprovada a 20/12:** `tests/integration/strategy-plan.integration.test.ts` (4): plano por objetivo (`STRATEGY_PLAN`), e a aprovação fica bloqueada (código `BLOCKED`, botão desativado com a razão) sem público ou sem indicador. Página Strategy. **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 08 | Naming & Brand Strategy | 07 | Comparar três nomes pelo briefing e assinalar as verificações de marca pendentes | P | ✅ **Aceitação aprovada a 20/12:** `src/domain/naming/name-comparison.test.ts` (3): três nomes comparados com o briefing, e marca registada, domínio, redes e língua ficam sempre como verificações pendentes (não se consultam serviços externos). Página Naming. **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 09 | Logo & Vector Studio | 08 | Reabrir o SVG exportado e verificar transparência e escala | P | ✅ **Aceitação aprovada a 20/12:** `src/server/logo/logo-check.test.ts` (3): o SVG exportado é reaberto do disco e renderizado a 32, 256 e 1024 px com fundo transparente, proporção mantida e sem deriva. Página Logo. **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 10 | Brand Kit & Guidelines | 09 | Aplicar cores, fontes e logótipo a dois formatos e restaurar a versão anterior | V | ✅ **Aceitação aprovada a 20/12:** `tests/integration/brand-kit.integration.test.ts` (2): cores, fontes e logótipo aplicados a dois formatos, e restaurar a versão anterior do perfil repõe o render da v1. Página Brand kit. **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |

### III · Design e imagem

| Fase | Entrega | Depende de | Teste de aceitação | Hist. | Estado verificado e evidência |
|---|---|---|---|---|---|
| 11 | Graphic Design | 10 | Redimensionar uma composição quadrada para vertical sem cortar o título | P | ✅ **Aceitação aprovada a 20/12:** `src/server/graphic/composition.test.ts` (5): a composição quadrada é refeita em vertical, o título nunca é cortado (teste por píxeis da caixa do título) e um título que não cabe é reportado. **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 12 | AI Image Generation | 03 04 05 | Gerar localmente e reabrir o histórico com modelo, parâmetros e imagem | V | ✅ **Aceitação aprovada a 20/12:** `tests/integration/image-generation.integration.test.ts`: geração local no ComfyUI (FLUX.2 klein 4B, D-3), guardada como recurso com modelo, parâmetros e seed, e histórico reaberto com "Usar outra vez". Corrida real com `WCF_REAL_COMFYUI=1` (2 testes, 40 s). Página Images. **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 13 | Advanced Image Editor | 12 | Editar uma máscara e confirmar que desfazer repõe o original | P | ✅ **Aceitação aprovada a 20/12:** `src/server/image/image-ops.test.ts` e `tests/integration/image-studio.integration.test.ts`: edição por máscara e desfazer que repõe o original (revisão anterior, hash igual). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 14 | Photography | 13 | Aplicar ajustes a um lote e comparar os originais por hash | P | ✅ **Aceitação aprovada a 20/12:** Ajustes num lote; os originais são comparados por hash no disco e ficam intactos (`adjustImageBatch`). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 15 | Product Photography | 14 | Trocar o fundo e verificar a integridade da área protegida do produto | P | ✅ **Aceitação aprovada a 20/12:** Troca de fundo com a área protegida do produto verificada por hash da região depois do PNG. **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 16 | Fashion & Virtual Try-On | 13 | Testar duas peças com material autorizado e sinalizar deformações para revisão | P | ✅ **Aceitação aprovada a 20/12:** Duas peças com material autorizado (papéis `model-release` e `garment`); sem autorização é recusado, e uma deformação acima de 12% fica marcada `needs-review`. **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 17 | Print & Publishing | 11 | Exportar uma prova A4 e verificar dimensões, sangria e fontes | P | ✅ **Aceitação aprovada a 20/12:** `src/server/print/print-proof.test.ts` (3): prova A4 com 3 mm de sangria (MediaBox, BleedBox e TrimBox), imagem a 300 dpi e sem fontes por embutir, verificada por `preflightPdf`. Link na página Brand kit. **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |

### IV · Vídeo e cinema

| Fase | Entrega | Depende de | Teste de aceitação | Hist. | Estado verificado e evidência |
|---|---|---|---|---|---|
| 18 | Storyboard & Script Studio | 06 CS-A1 | Converter um guião em três cenas e preservar as referências após reordenação | P | ✅ **Aceitação aprovada a 20/12:** `src/domain/storyboard/storyboard.test.ts` (3): guião em três cenas com ids estáveis; reordenar mantém as referências (sem referências partidas). **Página:** Studios › Storyboard (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 19 | AI Video Generation | 12 18 CS-A3 | Gerar um plano curto e repetir uma falha sem perder o storyboard | P | ✅ **Aceitação aprovada a 20/12:** Plano curto por um adaptador (`src/server/video/comfy-shot-adapter.ts`, Wan 2.2); uma falha repetível é repetida e o storyboard fica igual se falhar (`generateShot`). **Página:** Studios › Storyboard (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 20 | Cinema Studio | 19 CS-A2 CS-A4 CS-A5 | Montar e exportar três planos com áudio de teste sincronizado | P | ✅ **Aceitação aprovada a 20/12:** `src/server/cinema/cinema-render.test.ts`: três planos montados com ffmpeg e uma faixa de cliques; cada clique cai no primeiro fotograma do seu plano (menos de 1 fotograma de erro) e a imagem muda nesse fotograma. **Página:** Studios › Cinema (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 21 | Visual Effects Studio | 20 | Aplicar uma máscara animada e comparar os fotogramas inicial e final | P | ✅ **Aceitação aprovada a 20/12:** Máscara animada: o centro da máscara está a 20% no fotograma inicial e a 80% no final, com a mesma área. **Página:** Studios › Cinema (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 22 | Motion Graphics & 3D | 20 | Renderizar um título com profundidade e validar posições em três instantes | P | ✅ **Aceitação aprovada a 20/12:** Título com profundidade (camadas de extrusão) por keyframes; a posição é validada no vídeo em três instantes e a extrusão fica abaixo e à direita da face. **Página:** Studios › Cinema (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 23 | Character & Avatar Studio | 19 | Reutilizar uma personagem original em três planos e rever a continuidade visual | P | ✅ **Aceitação aprovada a 20/12:** `src/server/image/character-continuity.test.ts` (3): personagem original com os mesmos traços e seed em três planos; a revisão de continuidade compara as cores com a ficha e marca o plano em que o casaco mudou; os tons próximos de cada cor somam-se, para um detalhe pequeno e sombreado contar. **Página:** Studios › Characters (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 24 | Nulls Integration | 20 | Simular a indisponibilidade do Nulls e retomar uma única exportação | V | ✅ **Aceitação aprovada a 20/12:** `src/server/nulls/nulls-export.test.ts`: com o Nulls em baixo a exportação espera e repete com atraso crescente, e retoma uma só vez (chave idempotente por documento e revisão). Testado a 20/12 contra o Nulls 0.6.0 real (`POST /api/assets` em `127.0.0.1:4420`): envio, recusa de repetir a mesma versão, e Nulls fechado com a exportação em espera e enviada quando voltou. **Página:** Studios › Nulls (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |

### V · Áudio

| Fase | Entrega | Depende de | Teste de aceitação | Hist. | Estado verificado e evidência |
|---|---|---|---|---|---|
| 25 | Voice Studio | 03 04 | Sintetizar texto PT-PT com voz autorizada e testar a ausência de autorização | P | ✅ **Aceitação aprovada a 20/12:** `src/server/audio/audio-studio.test.ts`: síntese PT-PT local com a voz Joana do macOS e registo de autorização; sem autorização é recusada. Transcrição de verificação com whisper.cpp se `WHISPER_MODEL_PATH` estiver definido. 🔒 Usar vozes do sistema em trabalho de clientes é decisão do dono (D-4). **Página:** Studios › Audio (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 26 | Music Studio | 03 04 | Gerar uma faixa de 15 segundos e verificar duração e proveniência | P | ✅ **Aceitação aprovada a 20/12:** Faixa procedimental de 15 s, determinística pela seed, com proveniência completa (gerador, seed, tempo, progressão, SHA-256). Não é um modelo de IA. **Página:** Studios › Audio (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 27 | Sound Design Studio | 20 26 | Misturar efeitos e música e verificar a ausência de saturação | P | ✅ **Aceitação aprovada a 20/12:** Efeitos e música misturados com limitador a −1 dBFS; zero amostras saturadas mesmo com ganhos excessivos. **Página:** Studios › Audio (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 28 | Transcription & Dubbing | 25 27 | Exportar legendas e dobragem sem ultrapassar os limites dos planos | P | ✅ **Aceitação aprovada a 20/12:** Legendas SRT dentro dos limites de cada plano, e dobragem que acelera até 1,3× para caber; a fala que não cabe é marcada e fica de fora. **Página:** Studios › Audio (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |

### VI · Websites e comércio

| Fase | Entrega | Depende de | Teste de aceitação | Hist. | Estado verificado e evidência |
|---|---|---|---|---|---|
| 29 | Website Intelligence | 06 10 WS-A1 | Gerar um mapa de páginas a partir do briefing e detetar ligações órfãs | P | ✅ **Aceitação aprovada a 20/12:** `src/domain/site-plan/site-plan.test.ts` (2): mapa de páginas a partir do briefing, e deteção de páginas órfãs e de ligações para páginas que não existem. **Página:** Studios › Site plan (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 30 | Visual Website Builder | 29 WS-A2 WS-A3 | Editar e reabrir uma página em três larguras sem perder alterações | P | ✅ **Aceitação aprovada a 21/12 (D-1):** `tests/e2e/website-editor.spec.ts` edita uma página no editor visual, move uma secção com Alt+↓, desfaz e refaz, guarda, recarrega e encontra tudo igual a 360, 768 e 1440 px, sem scroll horizontal. `tests/integration/website-editor.integration.test.ts` (4) prova na base de dados o reabrir sem perdas (página, imagem fixada no manifesto, cor local e movimento), a recusa de uma gravação desatualizada sem escrever nada e o restauro como revisão nova. Operações reversíveis em `src/domain/website-studio/editor.ts`, um só renderizador em `render.ts`. **Página:** Studios › Website editor (testada no browser a 21/12) |
| 31 | Premium Web Experiences | 30 | Testar animações originais com redução de movimento e navegação por teclado | P | ✅ **Aceitação aprovada a 21/12 (D-1):** entradas originais por secção (fade, rise e reveal), só em CSS e ligadas ao scroll onde o browser suporta `animation-timeline`. Ficam desligadas com `prefers-reduced-motion: reduce`: o E2E confirma `animation-name: none` em todas as secções. O mesmo E2E percorre com Tab todas as ligações da página publicada, a começar pelo link para saltar ao conteúdo, com anel de foco visível em cada uma, e confirma que Enter no salto foca o `main`. As cores com contraste abaixo de 4,5:1 são substituídas (`render.test.ts`). **Página:** Studios › Website editor |
| 32 | Commerce Studio | 30 | Simular uma encomenda com desconto e validar totais e stock após cancelamento | P | ✅ **Aceitação aprovada a 20/12:** `src/domain/commerce/commerce.test.ts` (2): encomenda simulada com desconto (em cêntimos, repartido pelas linhas, IVA por linha) e stock reposto uma só vez ao cancelar. Nada é cobrado. **Página:** Studios › Commerce (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 33 | Publishing, Hosting & SEO | 31 32 WS-A4 WS-A5 | Publicar em ambiente de teste, verificar metadados e repor a versão anterior | P | ✅ **Aceitação aprovada a 20/12:** `tests/worker/wordpress-verify.worker.test.ts`: publicação num site de teste (simulado), leitura dos metadados publicados (título, estado e excerto) e reposição da versão anterior no mesmo post. Falta o alojamento (Servon). **Página:** Studios › Publishing (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |

### VII · Marketing e automação

| Fase | Entrega | Depende de | Teste de aceitação | Hist. | Estado verificado e evidência |
|---|---|---|---|---|---|
| 34 | Advertising Studio | 11 20 | Gerar uma campanha em dois formatos e impedir a exportação com texto cortado | P | ✅ **Aceitação aprovada a 20/12:** `src/domain/ads/ad-campaign.test.ts` (2): campanha em dois formatos; a exportação é bloqueada se o texto for cortado, não couber, passar os limites de caracteres ou ficar abaixo de 10 px. **Página:** Studios › Ads (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 35 | Social & Faceless Studio | 28 34 | Montar um vídeo vertical com voz e legendas e validar margens | P | ✅ **Aceitação aprovada a 20/12:** `src/server/video/vertical-video.test.ts` (2): vídeo 9:16 com voz e legendas; as legendas são verificadas por píxeis dentro da zona segura (14% em cima, 20% em baixo, 6% à esquerda e 14% à direita). **Página:** Studios › Vertical video (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 36 | Email Marketing & CRM | 06 | Simular um envio e excluir contactos sem consentimento ou com opt-out | P | ✅ **Aceitação aprovada a 20/12:** `src/domain/email-crm/email-crm.test.ts`: envio simulado a partir de CSV que exclui, com a razão, contactos sem consentimento, com opt-out, suprimidos, inválidos ou repetidos. Sem tabela nova. **Página:** Studios › Email (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 37 | Kiko Autopilot | 35 36 | Agendar uma campanha aprovada e repetir um evento sem duplicar a publicação simulada | V | ✅ **Aceitação aprovada a 20/12:** `src/domain/autopilot/autopilot.test.ts` (2): só uma campanha aprovada é agendada, e o mesmo evento repetido ou em simultâneo publica uma só vez; uma falha liberta a chave para nova tentativa. Lado WCF apenas; a ligação ao Kiko continua em D-5. **Página:** Studios › Autopilot (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 38 | Analytics & Business Intelligence | 37 | Reconciliar métricas com dados conhecidos e excluir eventos repetidos | P | ✅ **Aceitação aprovada a 20/12:** `src/domain/analytics/reconcile.test.ts`: eventos repetidos excluídos (mesmo id, ou a mesma ação dentro de 2 s) e métricas reconciliadas com números conhecidos. **Página:** Studios › Analytics (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |

### VIII · Autonomia e comercialização

| Fase | Entrega | Depende de | Teste de aceitação | Hist. | Estado verificado e evidência |
|---|---|---|---|---|---|
| 39 | Autonomous Creative Agents | 38 | Executar um plano com orçamento limitado e parar ao atingir o limite | P | ✅ **Aceitação aprovada a 20/12:** `src/domain/agents/budget.test.ts` (2): o plano reserva a estimativa antes de cada passo e pára antes de passar o orçamento ou quando o custo real o atinge. **Página:** Studios › Agents (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |
| 40 | Enterprise, Security & Commercial Release | 01–39 | Testar instalação, atualização, isolamento de clientes, restauro e reversão de versão | P | ✅ **Aceitação aprovada a 20/12:** `src/desktop/release-history.test.ts` (3): instalação, atualização com snapshot antes das migrations, reversão de versão que repõe esse snapshot (os dados mais novos ficam de lado) e duas instalações isoladas. Uma reversão sem snapshot é recusada. Falta a assinatura Apple. **Página:** Studios › Releases (testada no browser a 20/12). **Commit:** PR #103, no `main` a 21/12 (`6cb6bd0`) |

## 6. Validação final (fase 40)

1. Percorrer dois projetos de clientes distintos, desde o briefing até à campanha simulada.
2. Confirmar que a imagem, o vídeo e o site usam a revisão aprovada da marca.
3. Revogar uma aprovação e repetir. Verificar que o envio fica bloqueado e que o outro cliente continua operacional.
4. Antes de fechar, guardar:
   - os relatórios de testes;
   - a matriz de licenças;
   - as limitações de hardware;
   - o procedimento de recuperação.

## 7. Decisões pedidas ao dono

| # | Decisão | Porque bloqueia | Proposta |
|---|---|---|---|
| D-1 | O plano novo levanta o "não implementar já o Experience Studio" para a etapa VI (WS-A3, fases 30 e 31)? | O editor visual é o antigo Experience Studio | Sim, mas só depois de WS-A1 e WS-A2 persistidos. Até lá, só esquemas ✅ **Aprovada a 21/12.** A condição já estava cumprida: o WS-A1 e o WS-A2 são guardados como documentos Studio (`WEBSITE`, `WEBSITE_THEME` e `WEBSITE_PRESENTATION`) desde a D-2 (PR #99). O editor visual (WS-A3) e as experiências da fase 31 avançam |
| D-2 | Persistência dos contratos: tabela aditiva de revisões de ativos (`AssetRevision`) e documentos Studio versionados. O `tenantId` é a conta dona (`User`) | Fases 05, 18, 29 e o teste entre Studios | Migration aditiva, sem tocar nos dados existentes. `tenantId` = conta, e o `Client` continua a ser um agrupamento ✅ **Aprovada a 19/12** e feita (migration `20261219100000_studio_persistence`) |
| D-3 | Modelo de imagem local (FLUX.2 klein, SDXL ou outro) e verificação da licença | Fases 12 a 17 | Verificar a licença do `x/flux2-klein` que já está no Ollama partilhado antes de qualquer download novo **19/12:** a licença está verificada: o `x/flux2-klein` instalado é o 4B, com Apache 2.0 e uso comercial permitido; o 9B é não comercial e fica excluído. O Ollama desta máquina não corre modelos de imagem. ✅ **Aprovada a 20/12:** o runtime é o ComfyUI (opção A), com o FLUX.2 [klein] 4B FP8 e só ficheiros de repositórios Apache 2.0 ([relatório §14](../audits/2026-12-15-relatorio-tecnico.md#14-d-3-licença-do-modelo-de-imagem-1912)) **20/12:** os ficheiros foram descarregados e verificados, e foi gerada uma imagem de prova no ComfyUI local (66 s com os modelos já carregados) |
| D-4 | TTS local (Piper, Kokoro ou outro) e licença das vozes | Fases 25, 28 e 35 | Escolher um modelo com licença comercial e vozes autorizadas |
| D-5 | Contrato WCF ↔ Kiko (ADR-076) | Fase 37 | API `/api/v1/` versionada e revalidação da aprovação antes de publicar |
| D-6 | Contrato de alojamento Servon | Fase 33 (WS-A5) | Adaptador separado do WordPress, com prévia, ativação e reversão sem DNS real |
| D-7 | Fazer o merge do PR #94 antes de novas fases | A ronda 2 e esta auditoria estão nesse ramo | Merge com o CI verde, e depois as fases novas a partir do `main` |
| D-8 | Juntar `GenerationJob` e `VideoRender` numa só tabela `Job` (motor comum da fase 04) | Fase 04 e os renders das etapas III a V | **Revista a 20/12:** o motor comum fica em `src/server/jobs/job-engine.ts`, sobre as duas tabelas, sem migration. Juntar as tabelas era uma refatoração estrutural (o `GenerationJob` é usado em cerca de 25 ficheiros e tem nove estados, passos e tarefas-mãe) que não acrescenta nada ao critério. As tarefas de imagem da fase 12 entram no motor como um terceiro tipo |

## 8. Ordem de execução (decidida pelo dono a 15/12)

| Prioridade | Trabalho | Estado |
|---|---|---|
| 1 | Auditoria técnica completa | ✅ [relatório técnico](../audits/2026-12-15-relatorio-tecnico.md) |
| 2 | Estabilização das funcionalidades existentes | Concluída a 19/12: I-4, I-7, I-8 e I-9 corrigidos, e a app desktop instalada e a arrancar ([relatório §11](../audits/2026-12-15-relatorio-tecnico.md#11-estabilização-feita-a-1812)) |
| 3 | Arquitetura paralela dos dois Studios | ✅ 19/12: CS-A1, CS-A2, WS-A1 e WS-A2, com persistência (D-2) e o teste entre Studios provado na base de dados |
| 4 | Conclusão da Etapa I (03, 04, 05) | ✅ 20/12: 05 a 19/12, 03 e 04 a 20/12 ([relatório §15](../audits/2026-12-15-relatorio-tecnico.md#15-fases-03-e-04-concluídas-2012)) |
| 5 | Desenvolvimento sequencial das restantes etapas | Depende das decisões D-1 a D-6 |
| 6 | Testes integrados e comercialização | Fase 40 e validação final (§6) |
