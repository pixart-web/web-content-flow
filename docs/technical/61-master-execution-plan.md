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
| 🔒 | Bloqueada por uma decisão ou recurso do dono (§7) |

## 2. Contagem

| | Concluídas (C) | Parciais ou em validação (V) | Planeadas ou por desenvolver (P) |
|---|---|---|---|
| Plano de 13/12 (histórico) | 0 (1 em curso) | 8 | 31 |
| **Verificado a 19/12** | **3** ✅ (01 e 02, PR #94; 05, D-2) | **19** 🟡 | **18** ⏳ |
| **Verificado a 20/12** | **5** ✅ (01, 02, 05, e 03 e 04 a 20/12) | **17** 🟡 | **18** ⏳ |

**Fases concluídas: 5/40.** **Percentagem por critérios verificáveis:** 37% em média (20/12); o valor de cada fase e o método estão no [relatório técnico](../audits/2026-12-15-relatorio-tecnico.md#2-percentagem-real-de-cada-uma-das-40-fases). A percentagem conta critérios provados, não esforço.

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
| 06 | Company Intelligence | 05 | Extrair o perfil de duas empresas e associar cada facto à fonte correta | V | 🟡 **Existe:** conhecimento por projeto com RAG (bge-m3, pgvector), PDF e DOCX, importação do WordPress, e Brand Profile gerado a partir do Brief. **Falta:** a ligação de cada facto à sua fonte no perfil extraído |
| 07 | Business & Marketing Strategy | 06 | Criar um plano por objetivo e bloquear a aprovação se faltar público ou indicador | P | 🟡 **Existe:** os tipos `CAMPAIGN_PLAN` e `AB_TEST` (`src/domain/ads/ads-schemas.ts`) e o painel de aprovação. **Falta:** a validação que bloqueia a aprovação |
| 08 | Naming & Brand Strategy | 07 | Comparar três nomes pelo briefing e assinalar as verificações de marca pendentes | P | ⏳ |
| 09 | Logo & Vector Studio | 08 | Reabrir o SVG exportado e verificar transparência e escala | P | ⏳ Hoje só há o carregamento de logótipos nos Assets |
| 10 | Brand Kit & Guidelines | 09 | Aplicar cores, fontes e logótipo a dois formatos e restaurar a versão anterior | V | 🟡 **Existe:** Brand Profile versionado com restauro, paleta, exportação das guidelines, e logótipos e fontes nos Assets. **Falta:** aplicar a marca a formatos visuais, porque não há gerador visual |

### III · Design e imagem

| Fase | Entrega | Depende de | Teste de aceitação | Hist. | Estado verificado e evidência |
|---|---|---|---|---|---|
| 11 | Graphic Design | 10 | Redimensionar uma composição quadrada para vertical sem cortar o título | P | ⏳ |
| 12 | AI Image Generation | 03 04 05 | Gerar localmente e reabrir o histórico com modelo, parâmetros e imagem | V | ⏳ 🔒 Ainda não há código de geração no WCF, só os packs de prompts de imagem. **20/12:** o runtime está pronto (D-3: ComfyUI com o FLUX.2 [klein] 4B, Apache 2.0, provado localmente) e o modelo está no catálogo com versão, licença e SHA-256 (fase 03) |
| 13 | Advanced Image Editor | 12 | Editar uma máscara e confirmar que desfazer repõe o original | P | ⏳ |
| 14 | Photography | 13 | Aplicar ajustes a um lote e comparar os originais por hash | P | ⏳ |
| 15 | Product Photography | 14 | Trocar o fundo e verificar a integridade da área protegida do produto | P | ⏳ |
| 16 | Fashion & Virtual Try-On | 13 | Testar duas peças com material autorizado e sinalizar deformações para revisão | P | ⏳ |
| 17 | Print & Publishing | 11 | Exportar uma prova A4 e verificar dimensões, sangria e fontes | P | ⏳ |

### IV · Vídeo e cinema

| Fase | Entrega | Depende de | Teste de aceitação | Hist. | Estado verificado e evidência |
|---|---|---|---|---|---|
| 18 | Storyboard & Script Studio | 06 CS-A1 | Converter um guião em três cenas e preservar as referências após reordenação | P | 🟡 **Existe:** guião, shot list e locução (`src/domain/video/`). **Novo a 15/12:** esquema CS-A1 com reordenação testada ([62](62-cinema-studio-architecture.md)). **Falta:** converter o guião em documento Cinema, e a persistência |
| 19 | AI Video Generation | 12 18 CS-A3 | Gerar um plano curto e repetir uma falha sem perder o storyboard | P | 🟡 **Existe:** render por cena com ComfyUI (local) ou MiniMax (pago, opcional), com cancelamento e resoluções validadas (doc [58](58-video-studio-rendering.md)). **Falta:** o adaptador comum (CS-A3), e a fase 12 |
| 20 | Cinema Studio | 19 CS-A2 CS-A4 CS-A5 | Montar e exportar três planos com áudio de teste sincronizado | P | 🟡 **Existe:** a montagem com ffmpeg (clips, áudio e legendas). **Existe também:** o modelo da timeline em fotogramas (CS-A2), sem persistência. **Falta:** a escrita atómica e a sincronização em amostras (CS-A2, CS-A4, CS-A5) |
| 21 | Visual Effects Studio | 20 | Aplicar uma máscara animada e comparar os fotogramas inicial e final | P | ⏳ |
| 22 | Motion Graphics & 3D | 20 | Renderizar um título com profundidade e validar posições em três instantes | P | ⏳ |
| 23 | Character & Avatar Studio | 19 | Reutilizar uma personagem original em três planos e rever a continuidade visual | P | ⏳ |
| 24 | Nulls Integration | 20 | Simular a indisponibilidade do Nulls e retomar uma única exportação | V | ⏳ Não há código no WCF. O Nulls (v0.5.1) é uma app à parte, e o contrato de integração está por definir |

### V · Áudio

| Fase | Entrega | Depende de | Teste de aceitação | Hist. | Estado verificado e evidência |
|---|---|---|---|---|---|
| 25 | Voice Studio | 03 04 | Sintetizar texto PT-PT com voz autorizada e testar a ausência de autorização | P | ⏳ 🔒 Falta escolher o TTS local e verificar a licença (D-4) |
| 26 | Music Studio | 03 04 | Gerar uma faixa de 15 segundos e verificar duração e proveniência | P | ⏳ |
| 27 | Sound Design Studio | 20 26 | Misturar efeitos e música e verificar a ausência de saturação | P | ⏳ A montagem só junta uma faixa de música dos Assets |
| 28 | Transcription & Dubbing | 25 27 | Exportar legendas e dobragem sem ultrapassar os limites dos planos | P | 🟡 **Existe:** legendas geradas a partir do guião, como faixa própria na montagem. **Falta:** a transcrição e a dobragem |

### VI · Websites e comércio

| Fase | Entrega | Depende de | Teste de aceitação | Hist. | Estado verificado e evidência |
|---|---|---|---|---|---|
| 29 | Website Intelligence | 06 10 WS-A1 | Gerar um mapa de páginas a partir do briefing e detetar ligações órfãs | P | 🟡 **Existe:** Website setup (páginas a partir do Brief) e a vista Sitemap. **Novo a 15/12:** esquema WS-A1 ([63](63-website-studio-architecture.md)). **Falta:** a deteção de órfãs. **Novo a 19/12:** o documento é persistido e versionado (D-2) |
| 30 | Visual Website Builder | 29 WS-A2 WS-A3 | Editar e reabrir uma página em três larguras sem perder alterações | P | 🟡 **Existe:** o modelo WS-A2 (tema com tokens e revisões, cores herdadas ou locais), sem persistência. **Falta:** o editor (é o antigo Experience Studio, D-1) |
| 31 | Premium Web Experiences | 30 | Testar animações originais com redução de movimento e navegação por teclado | P | ⏳ |
| 32 | Commerce Studio | 30 | Simular uma encomenda com desconto e validar totais e stock após cancelamento | P | ⏳ |
| 33 | Publishing, Hosting & SEO | 31 32 WS-A4 WS-A5 | Publicar em ambiente de teste, verificar metadados e repor a versão anterior | P | 🟡 **Existe:** publicação, agendamento, importação e sincronização WordPress, testadas num site real de teste a 08/12 (doc [60](60-wordpress-publishing.md)), e o SEO Studio. **Falta:** o alojamento (Servon), a ativação por revisão e a reversão |

### VII · Marketing e automação

| Fase | Entrega | Depende de | Teste de aceitação | Hist. | Estado verificado e evidência |
|---|---|---|---|---|---|
| 34 | Advertising Studio | 11 20 | Gerar uma campanha em dois formatos e impedir a exportação com texto cortado | P | 🟡 **Existe:** a copy de anúncios para Google, Meta e LinkedIn, o plano de campanha e o A/B. **Falta:** os formatos visuais (fase 11) |
| 35 | Social & Faceless Studio | 28 34 | Montar um vídeo vertical com voz e legendas e validar margens | P | 🟡 **Existe:** posts para seis redes com mockup, e guiões de Reels e Shorts. **Falta:** voz (fase 25) e margens seguras |
| 36 | Email Marketing & CRM | 06 | Simular um envio e excluir contactos sem consentimento ou com opt-out | P | 🟡 Só há a copy de email e de newsletter (25%). Não há contactos, consentimento nem envio simulado |
| 37 | Kiko Autopilot | 35 36 | Agendar uma campanha aprovada e repetir um evento sem duplicar a publicação simulada | V | 🟡 **Existe no WCF:** agendador, regras e agentes, e a publicação WordPress que atualiza o mesmo post em vez de o duplicar (`tests/worker/wordpress-publish.worker.test.ts`: "updates the same post when publishing…"). **Falta:** a integração com o Kiko (ADR-076, D-5) |
| 38 | Analytics & Business Intelligence | 37 | Reconciliar métricas com dados conhecidos e excluir eventos repetidos | P | 🟡 **Existe:** o Insights com dados internos e comparação de períodos (`src/domain/insights/periods.test.ts`). **Falta:** os dados externos |

### VIII · Autonomia e comercialização

| Fase | Entrega | Depende de | Teste de aceitação | Hist. | Estado verificado e evidência |
|---|---|---|---|---|---|
| 39 | Autonomous Creative Agents | 38 | Executar um plano com orçamento limitado e parar ao atingir o limite | P | 🟡 **Existe:** agentes por área que só propõem (`src/server/automation/agents.ts`), e quotas de geração. **Falta:** o orçamento por plano e a paragem ao atingi-lo |
| 40 | Enterprise, Security & Commercial Release | 01–39 | Testar instalação, atualização, isolamento de clientes, restauro e reversão de versão | P | 🟡 **Existe:** instaladores para macOS, Windows e Linux, snapshots antes das migrations, restauro, pacote de workspace e verificação de atualizações. **Falta:** a assinatura Apple, multiutilizador e roles, e a reversão de versão |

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
| D-1 | O plano novo levanta o "não implementar já o Experience Studio" para a etapa VI (WS-A3, fases 30 e 31)? | O editor visual é o antigo Experience Studio | Sim, mas só depois de WS-A1 e WS-A2 persistidos. Até lá, só esquemas |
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
