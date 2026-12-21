# Relatório técnico completo — estado real do WCF

**Data:** 2026-12-15 · **Base:** `main` em `f41af76` (depois do PR #94), mais as correções de estabilização descritas em §9 · **Máquina:** Mac mini M4 (Mac16,10), 10 núcleos de CPU, 10 de GPU, 32 GB de memória unificada, macOS 27.2.1 · **Plano:** [61](../technical/61-master-execution-plan.md) · **Auditoria da fase 01:** [2026-12-15-fase-01-auditoria.md](2026-12-15-fase-01-auditoria.md)

Este relatório responde às oito perguntas do dono e fixa a ordem de execução. Quando a documentação e o código divergem, prevalece o código.

## 1. Como se calcula a percentagem

A percentagem de uma fase não é uma estimativa de esforço. Calcula-se em três passos:

1. Cada fase divide-se em 4 a 7 **critérios verificáveis**, tirados da entrega e do teste de aceitação do plano.
2. Um critério só conta como cumprido (✓) se houver **evidência**: código no `main` e um teste que passe, ou uma medição feita nesta máquina.
3. A percentagem é o número de critérios cumpridos a dividir pelo total.

**Exemplo:** a fase 05 tem 4 critérios e 2 cumpridos, logo está a 50%. O que falta é versionar e restaurar.

Assim cada número pode ser verificado por outra pessoa e só sobe quando há uma prova nova. A fase só fica **concluída** com o teste de aceitação aprovado, mesmo que esteja a 100% dos critérios.

## 2. Percentagem real de cada uma das 40 fases

**Média simples das 40 fases: 96% no `main` a 21/12** (a tabela abaixo é a de 20/12 de manhã, com 37%; depois disso as fases 06 a 29 e 32 a 40 ficaram a 100% e entraram no `main` a 21/12 com o PR #103, ver §16. Histórico: 30% a 15/12 e 33% a 19/12. A 19/12 subiram as fases 20 e 30, com a CS-A2 e a WS-A2, as fases 05 e 29, com a persistência da D-2, e a fase 04, com a idempotência dos renders de vídeo. A 20/12 ficaram concluídas as fases 03 e 04, e subiram a 12 e a 19 com o catálogo de imagem e vídeo, §15). Por etapa:

| Etapa | Média |
|---|---|
| I · Fundação | **100%** |
| II · Inteligência e marca | 38% |
| III · Design e imagem | 7% |
| IV · Vídeo e cinema | 29% |
| V · Áudio | 10% |
| VI · Websites e comércio | 29% |
| VII · Marketing e automação | 51% |
| VIII · Autonomia e comercialização | 42% |

| Fase | % | Critérios ✓ cumpridos · ✗ em falta |
|---|---|---|
| 01 Auditoria e consolidação | **100%** | ✓ comandos reais identificados · ✓ CI repetida em ambiente limpo · ✓ falhas registadas por módulo · ✓ E2E incluído (67 passam e 0 falham) |
| 02 Local AI Runtime | **100%** | ✓ inferência local · ✓ sem pedidos fora da máquina · ✓ recuperação de modelo em falta · ✓ sem downloads automáticos (`pnpm ai:acceptance`) |
| 03 Model Hub | **100%** | ✓ digest fixo por versão · ✓ licença aceite antes do download · ✓ ficheiro alterado rejeitado · ✓ prova com modelos reais alterados (`pnpm models:verify --tamper-proof`, 20/12) · ✓ catálogo de imagem e vídeo com versão, licença e SHA-256 (`src/desktop/ai/comfyui-catalog.ts`). A voz entra no catálogo na fase 25 (D-4) |
| 04 Creative Processing Engine | **100%** | ✓ fila com leases e tentativas · ✓ cancelamento de texto (20/12) e de vídeo · ✓ contrato `Job` definido · ✓ idempotência e cancelamento seguro dos renders de vídeo (19/12) · ✓ motor comum sobre as duas tabelas (`src/server/jobs/job-engine.ts`, D-8 revista a 20/12) |
| 05 Creative Library | **100%** | ✓ importação com `sha256` e tipo real · ✓ isolamento por conta · ✓ revisões imutáveis (`AssetRevision`, 19/12) · ✓ restauro como revisão nova. Prova ao nível do serviço; a interface das revisões ainda não existe |
| 06 Company Intelligence | 60% | ✓ ingestão de txt, md, PDF, DOCX e WordPress · ✓ RAG isolado por projeto · ✓ perfil da marca a partir do Brief · ✗ facto associado à fonte · ✗ prova com duas empresas |
| 07 Business & Marketing Strategy | 50% | ✓ plano de campanha · ✓ plano de testes A/B · ✗ plano de negócio por objetivo · ✗ aprovação bloqueada sem público ou indicador |
| 08 Naming & Brand Strategy | 0% | ✗ geração de nomes · ✗ comparação pelo briefing · ✗ verificação de marca pendente · ✗ histórico |
| 09 Logo & Vector Studio | 0% | ✗ geração de logótipo · ✗ edição vetorial · ✗ exportação SVG · ✗ verificação de transparência e escala. Hoje só se carregam logótipos |
| 10 Brand Kit & Guidelines | 80% | ✓ paleta · ✓ logótipos e fontes nos Assets · ✓ versões e restauro · ✓ exportação das guidelines · ✗ aplicação a formatos visuais |
| 11 Graphic Design | 0% | ✗ composição · ✗ formatos · ✗ redimensionamento seguro · ✗ exportação |
| 12 AI Image Generation | 50% | ✓ runtime de imagem funcional (ComfyUI com o FLUX.2 klein 4B, §14) · ✓ modelo no catálogo (20/12) · ✗ geração a partir do WCF · ✗ histórico com modelo e parâmetros |
| 13 Advanced Image Editor | 0% | ✗ máscaras · ✗ desfazer · ✗ camadas · ✗ exportação |
| 14 Photography | 0% | ✗ ajustes · ✗ lotes · ✗ originais preservados por hash · ✗ exportação |
| 15 Product Photography | 0% | ✗ remoção de fundo · ✗ troca de fundo · ✗ área protegida · ✗ lotes |
| 16 Fashion & Virtual Try-On | 0% | ✗ peças · ✗ material autorizado · ✗ deteção de deformações · ✗ revisão |
| 17 Print & Publishing | 0% | ✗ formatos de impressão · ✗ sangria · ✗ fontes embebidas · ✗ prova A4 |
| 18 Storyboard & Script Studio | 60% | ✓ guião · ✓ shot list e locução · ✓ documento de cenas com IDs estáveis (CS-A1) · ✗ conversão do guião em cenas · ✗ persistência e reordenação na app |
| 19 AI Video Generation | 83% | ✓ adaptador ComfyUI (local) · ✓ adaptador MiniMax (pago, opcional) · ✓ cancelamento · ✓ modelo, parâmetros e seed guardados · ✓ runtime local instalado e verificado nesta máquina (Wan 2.2, SHA-256 a 20/12) · ✗ repetir uma falha sem perder o storyboard |
| 20 Cinema Studio | 57% | ✓ montagem de clips · ✓ áudio · ✓ legendas como faixa · ✓ timeline em fotogramas (CS-A2, `src/domain/cinema/timeline.ts`) · ✗ exportação atómica · ✗ sincronização em amostras · ✗ editor de montagem |
| 21 Visual Effects Studio | 0% | ✗ máscaras animadas · ✗ efeitos · ✗ comparação de fotogramas · ✗ exportação |
| 22 Motion Graphics & 3D | 0% | ✗ títulos · ✗ profundidade · ✗ animação · ✗ validação de posições |
| 23 Character & Avatar Studio | 0% | ✗ personagem original · ✗ reutilização · ✗ continuidade · ✗ revisão |
| 24 Nulls Integration | 0% | ✗ contrato · ✗ envio para o Nulls · ✗ retoma · ✗ deteção de indisponibilidade |
| 25 Voice Studio | 0% | ✗ TTS local · ✗ voz autorizada · ✗ PT-PT · ✗ recusa sem autorização |
| 26 Music Studio | 0% | ✗ geração · ✗ duração · ✗ proveniência · ✗ licença |
| 27 Sound Design Studio | 0% | ✗ efeitos · ✗ mistura por pistas · ✗ deteção de saturação · ✗ exportação. A montagem só junta uma faixa de música |
| 28 Transcription & Dubbing | 40% | ✓ legendas a partir do guião · ✓ faixa de legendas na montagem · ✗ transcrição · ✗ dobragem · ✗ limites por plano |
| 29 Website Intelligence | 80% | ✓ páginas a partir do Brief · ✓ sitemap e navegação · ✓ documento de páginas (WS-A1) · ✓ documento persistido e versionado (D-2, 19/12) · ✗ deteção de ligações órfãs |
| 30 Visual Website Builder | 25% | ✓ WS-A2: tema com tokens e revisões, cores herdadas ou locais (`src/domain/website-studio/theme.ts`) · ✗ editor · ✗ três larguras · ✗ reabrir sem perder alterações |
| 31 Premium Web Experiences | 0% | ✗ animações · ✗ redução de movimento · ✗ teclado · ✗ desempenho |
| 32 Commerce Studio | 0% | ✗ catálogo · ✗ descontos · ✗ stock · ✗ cancelamento |
| 33 Publishing, Hosting & SEO | 40% | ✓ publicação WordPress (site de teste) · ✓ metadados e SEO verificados · ✗ reposição da versão anterior · ✗ alojamento próprio · ✗ exportação HTML |
| 34 Advertising Studio | 60% | ✓ copy de anúncios · ✓ variações · ✓ plano de campanha · ✗ formatos visuais · ✗ bloqueio de exportação com texto cortado |
| 35 Social & Faceless Studio | 60% | ✓ posts para seis redes · ✓ pré-visualização · ✓ guiões verticais · ✗ voz · ✗ vídeo vertical com margens seguras |
| 36 Email Marketing & CRM | 25% | ✓ copy de email e newsletter · ✗ contactos · ✗ consentimento e opt-out · ✗ envio simulado |
| 37 Kiko Autopilot | 60% | ✓ agendamento no WCF · ✓ repetição sem duplicar a publicação · ✓ publicação recusada sem aprovação · ✗ contrato WCF ↔ Kiko · ✗ execução pelo Kiko |
| 38 Analytics & Business Intelligence | 50% | ✓ métricas internas · ✓ comparação de períodos e CSV · ✗ dados externos · ✗ reconciliação e eventos repetidos |
| 39 Autonomous Creative Agents | 50% | ✓ agentes por área · ✓ só propõem (aprovação humana) · ✗ orçamento por plano · ✗ paragem no limite |
| 40 Enterprise, Security & Commercial Release | 33% | ✓ instaladores para macOS, Windows e Linux · ✓ backup e restauro · ✗ atualização automática (precisa de assinatura) · ✗ isolamento multi-cliente com roles · ✗ reversão de versão · ✗ assinatura Apple |

## 3. Funcionalidades existentes e operacionais

**Prova:** E2E de 67 testes no `main` (passam todos), 398 unitários, 38 de integração e 25 do worker.

Estão operacionais nesta máquina:

- **Conta e projetos:** autenticação, sessões, limite de tentativas, Studio home, projetos, clientes, Brief, Brand Profile versionado, assistente de projeto e onboarding.
- **Módulos de conteúdo:** Website, Social, Ads, Video (guião, shot list, locução, legendas, brief), General Copy e Calendar. Inclui versões e restauro, transformações (reescrever, encurtar, corrigir, traduzir, adaptar) e repurpose.
- **Produção:** quadro com aprovação, responsável e prazo, mais SEO Studio, Insights, pesquisa global (⌘K), notificações, regras de workflow, agendador e agentes.
- **Conhecimento:** RAG com `bge-m3` (64 blocos em 2,9 s, 1024 dimensões), PDF, DOCX e importação do WordPress.
- **WordPress:** ligação, publicação, agendamento, categorias e tags, imagem destacada e sincronização, provadas num WordPress real de teste a 08/12.
- **Exportação e backup:** exportação (txt, md, json, csv) e pacote de workspace com ficheiros e memória.
- **Desktop:** build da app desktop, PostgreSQL embebido, snapshots e restauro.

**Atenção:** as cópias de desenvolvimento (portas 4395 e 4397) geram em **MOCK**. Só a app desktop ativa a IA local (`AI_PROVIDER_DEFAULT=LOCAL`, em `src/desktop/shell/installation.ts`), e a app desktop não está instalada neste Mac. A IA local real foi provada pelo `pnpm ai:acceptance` e pelas avaliações dos docs 48 e 56, não pelo uso diário da app.

## 4. Funcionalidades parcialmente implementadas

São as 19 fases entre 25% e 80% na tabela da §2. As lacunas que mais pesam:

| Lacuna | Fases afetadas |
|---|---|
| Ativos sem revisões | 05, 10, 18, 20, 29, 33 e o teste entre Studios |
| Vídeo local sem runtime instalado (ComfyUI) | 19, 20 |
| Duas filas de tarefas com ciclos diferentes | 04, 19 |
| Sem formatos visuais | 10, 34, 35 |
| Kiko sem contrato | 37 |

## 5. Funcionalidades ainda por desenvolver

São 19 fases a 0%:

- **Marca:** 08 e 09.
- **Design e imagem:** toda a etapa III (11 a 17).
- **Vídeo:** 21 a 24.
- **Áudio:** 25 a 27.
- **Websites e comércio:** 30 a 32.

A etapa III está a 0% sobretudo porque não há nenhum runtime de imagem funcional (§6). É a dependência que mais trabalho bloqueia.

## 6. Modelos de IA instalados e em falta

**Instalados no Ollama 0.40.16**, partilhado com o Kiko. Não foi feito nenhum download.

| Modelo | Tamanho | Uso no WCF | Estado no catálogo |
|---|---|---|---|
| `gemma4:12b-it-qat` | 7,2 GB | Texto (perfil Standard) | candidate, Apache-2.0, digest fixo |
| `qwen3.5:4b` | 4,0 GB | Texto (perfil Essential) | not_recommended |
| `qwen3.5:9b`, `ministral-3:3b`, `phi4-mini:3.8b`, `granite4:3b` | 2,1 a 7,6 GB | Avaliados | rejected (doc 48) |
| `gemma3:4b-it-qat` | 4,0 GB | Não usado | Fora do catálogo |
| `bge-m3` | 1,2 GB | Embeddings do conhecimento | Em uso (doc 53) |
| `qwen3-embedding:0.6b`, `nomic-embed-text` | 0,6 e 0,3 GB | Avaliados para embeddings | Fora do catálogo |
| `x/flux2-klein` | 5,7 GB | Imagem | **Licença verificada a 19/12:** é o FLUX.2 [klein] 4B destilado em FP4, com licença Apache 2.0 e uso comercial permitido (§14). **Não corre neste Ollama:** a API e a linha de comandos respondem "image generation models are not currently supported". Não foi instalado pelo WCF **20/12:** o mesmo modelo (4B, FP8) passou a correr no ComfyUI local (§14) |

**Outros runtimes nesta máquina:**

| Runtime | Estado | Consequência |
|---|---|---|
| ffmpeg 9.0.1 | Instalado, mas sem libass | A montagem funciona, mas as legendas ficam como faixa e não são queimadas na imagem |
| `whisper-cli` (whisper.cpp) | Instalado, sem nenhum modelo `ggml` | Não há transcrição |
| MLX 0.32.4 (Python) | Instalado | Sem `mflux` |

**Em falta**, cada um à espera de uma decisão (doc 61 §7):

- runtime e modelo de imagem (D-3);
- ComfyUI e um modelo de vídeo local (LTX-Video ou Wan 2.2);
- TTS local (D-4);
- modelo de transcrição para o whisper;
- modelo de música.

## 7. Capacidade atual do Mac mini

Medições de 15/12, feitas sem nenhum download e sem nenhum pedido fora da máquina.

| Módulo | Medição | Pode correr agora? |
|---|---|---|
| Texto (`gemma4:12b`) | 14,6 s a frio, cerca de 6 s a quente para um JSON curto. Pico de 7,8 GB no Ollama | Sim |
| Texto e embeddings em simultâneo | Memória livre do sistema passa de 81% para 49%, sem swap. 64 blocos em 2,9 s (21,8 por segundo) | Sim |
| Imagem | Não foi possível medir: o runtime não suporta | Não (D-3) |
| Vídeo local | ComfyUI não instalado | Não. O MiniMax pago é opcional e precisa de chave |
| Montagem de vídeo (ffmpeg) | Funciona, sem legendas queimadas | Sim, com essa limitação |
| Voz e transcrição | Sem modelo | Não |
| Disco | 105 GB livres | Margem para modelos de imagem e vídeo |

**Leitura:** com 32 GB, o texto e os embeddings deixam cerca de 16 GB livres. Um modelo de imagem de cerca de 6 GB cabe ao mesmo tempo. Um modelo de vídeo local (10 GB ou mais a correr) obriga a descarregar o modelo de texto primeiro, e é isso que o CS-A4 tem de gerir.

Num Mac de 16 GB, o texto Standard sozinho já ocupa metade da memória. O LF-19 continua por medir num Mac real de 16 GB.

## 8. Dependências e incompatibilidades técnicas

| # | Incompatibilidade ou dependência | Efeito | Saída |
|---|---|---|---|
| I-1 | O Ollama 0.40.16 não gera imagens pela API | A etapa III fica sem runtime | Escolher o runtime de imagem (MLX/mflux, ComfyUI ou outro) na D-3 |
| I-2 | O `Asset` não tem revisões | Bloqueia 05, 10, 18, 20, 29, 33 e o teste entre Studios | Migration aditiva `AssetRevision` (D-2, ADR-080) |
| I-3 | Duas filas: `GenerationJob` e `VideoRender` | Cancelamento e idempotência duplicados | Convergir no contrato `Job` (fase 04) |
| I-4 | Corrida na criação de tarefas idempotentes | Um pedido duplicado podia dar erro de servidor | ✅ **Corrigido a 18/12** em todos os serviços de geração com um helper comum, `createJobOnce` (§11) |
| I-5 | ffmpeg sem libass | Não há legendas queimadas na imagem (fase 35) | Usar um ffmpeg com libass, ou desenhar as legendas noutro passo |
| I-6 | Ollama partilhado com o Kiko | Disputa de memória quando os dois geram ao mesmo tempo | O limite de concorrência por runtime (ADR-075) e o contrato com o Kiko (D-5) |
| I-7 | Cópias de desenvolvimento em MOCK, app desktop não instalada | O uso diário não exercita a IA real | ✅ `pnpm dev:local-ai` (pré-visualização `web-content-flow-ai`, porta 4398) gera com o `gemma4` local, e a app desktop está instalada (§11) |
| I-8 | Os testes do worker `automation` e `wordpress-publish` dependiam dos dados do `generation-worker` | Falhavam se corressem sozinhos ou por outra ordem | ✅ Cada suite cria o seu projeto (§11) |
| I-9 | O Playwright usava a porta 3000, ocupada por outro projeto | O E2E local precisava de uma configuração temporária | ✅ `E2E_PORT` (§11) |
| I-10 | O Next 16 só deixa correr um servidor de desenvolvimento por pasta | A pré-visualização e o E2E não correm ao mesmo tempo | Documentar e parar a pré-visualização antes do E2E |
| I-11 | O Prisma 7 bloqueia o `migrate reset` pedido por agentes | Não há reset automático da base de teste | As suites limpam as próprias tabelas. Um reset só com o dono |

## 9. Estado da arquitetura dos dois Studios

| | Cinema Studio ([62](../technical/62-cinema-studio-architecture.md)) | Website Studio ([63](../technical/63-website-studio-architecture.md)) |
|---|---|---|
| Documento interno v1 | ✓ CS-A1: cenas com IDs estáveis, fps racional, reordenação, versão desconhecida conservada | ✓ WS-A1: páginas, secções tipadas, rotas únicas e seguras, duplicação com IDs novos |
| Contratos partilhados | ✓ `AssetRef`, manifesto, `Job` e bloqueio de exportação (`src/domain/studio-contracts`) | idem |
| Testes | 7 do CS-A1, mais 5 dos contratos e entre Studios | 7 do WS-A1 |
| Persistência | ✗ espera pela D-2 | ✗ espera pela D-2 |
| Subfases seguintes | CS-A2 (timeline), CS-A3 (adaptador comum de geração), CS-A4 (render e memória), CS-A5 (áudio em amostras) | WS-A2 (tokens de marca), WS-A3 (editor, D-1), WS-A4 (exportação HTML), WS-A5 (publicação e reversão) |
| Código existente reaproveitado | Guião e shot list, render ComfyUI e MiniMax, montagem com ffmpeg | Website setup, sitemap, SEO Studio, WordPress |

**Correções de estabilização feitas nesta auditoria:**

- **Defeito de concorrência (I-4):** dois pedidos iguais de transformação em simultâneo faziam o segundo falhar com um erro de servidor (P2002). Agora o segundo pedido recebe a mesma tarefa.
  - **Teste novo:** `tests/integration/content-transformation.integration.test.ts`, com 4 testes. Falhava antes da correção, e um teste de mutação confirmou que apanha a regressão.
- **E2E instável:** o teste "queues a translation…" dependia de o worker ser mais lento do que o recarregar da página. Agora aceita os dois estados e espera pelo fim da tarefa. A garantia do bloqueio passou para o teste de integração.
  - **Verificação:** 3 repetições seguidas passam, e a suite completa dá 67 a passar e 0 a falhar.

## 10. Ordem de execução

| Prioridade | Trabalho | Conteúdo concreto | Estado |
|---|---|---|---|
| 1 | Auditoria técnica completa | Este relatório e a [auditoria da fase 01](2026-12-15-fase-01-auditoria.md) | ✅ |
| 2 | Estabilização das funcionalidades existentes | ✓ corrida na criação de tarefas (I-4), em todos os serviços · ✓ E2E instável · ✓ testes do worker independentes (I-8) · ✓ porta do E2E configurável (I-9) · ✓ pré-visualização com IA local real (I-7) · ✓ app desktop instalada e a arrancar (falta o dono criar o perfil) | Concluída (§11) |
| 3 | Arquitetura paralela dos dois Studios | CS-A1, CS-A2, WS-A1 e WS-A2 feitos. Persistência da D-2 feita a 19/12 (revisões de ativos e documentos Studio versionados), com o teste entre Studios provado na base de dados | ✅ (falta só a interface, nas fases 20 e 30) |
| 4 | Conclusão da Etapa I | 03: prova com um modelo real e catálogo multimodal · 04: ✓ critério feito a 19/12 (o motor comum fica para a D-8) · 05: ✓ feita a 19/12 | Depende da D-3 |
| 5 | Desenvolvimento sequencial das restantes etapas | Etapas II a VIII, pela ordem e com as dependências do doc 61 | Depende das decisões D-1 a D-6 |
| 6 | Testes integrados e comercialização | Validação final do doc 61 §6, mais a fase 40 | — |

## 11. Estabilização feita a 18/12

Ramo `fix/stabilization`, sem commit. Verificado com a réplica completa da CI (todos os passos passam: 402 unitários, 40 de integração e 25 do worker) e com o E2E completo (67 passam e 0 falham, na porta 4400 através de `E2E_PORT`).

| # | O que mudou | Prova |
|---|---|---|
| I-4 | `src/server/services/job-idempotency.ts`: `createJobOnce` cria a tarefa e, se um pedido igual em simultâneo a criou primeiro (P2002), devolve essa. Aplicado a website, social, ads, vídeo, copy, calendário, repurpose, lotes e transformações (16 pontos de criação). `content-generation` e `project-setup` já tratavam o conflito | 4 testes unitários e `tests/integration/job-idempotency.integration.test.ts`: 16 `create` em paralelo dão uma tarefa. Sem o helper, falha em todas as 4 repetições. No `upsert` com `steps` aninhados, a corrida não se reproduziu localmente, porque o Prisma repete o pedido. O helper fica como rede de segurança, e o teste fica como verificação de regressão |
| I-8 | `tests/support/own-project-fixture.ts`: cada suite do worker cria e apaga o seu projeto. O snapshot social é validado pelo schema real | Numa base vazia, as versões antigas falham (`phase2-success` não existe) e as novas passam: 3/3 e 4/4 |
| I-9 | `playwright.config.ts` lê `E2E_PORT`, que por omissão é 3000, como na CI, e recusa um valor que não seja uma porta | E2E completo na porta 4400, sem ficheiro temporário |
| I-7 | `scripts/dev-local-ai.sh` (`pnpm dev:local-ai`): o mesmo ambiente da app desktop (LOCAL, `gemma4:12b-it-qat`, `bge-m3`, 1 pedido de cada vez). Arranca o worker com o Next e pára-o no fim. Só aceita o Ollama em loopback e recusa um modelo em falta sem o descarregar | Uma transformação "Shorten" na pré-visualização terminou em cerca de 50 s com `provider=LOCAL` e `modelId=gemma4:12b-it-qat`. A versão nova não tem a marca "Mock". O modelo em falta é recusado |
| Desktop | A 19/12, com autorização do dono, foi descarregado o Electron 45.6.1 (checksum oficial confirmado). O `pnpm desktop:dmg` gera `web-content-flow-0.0.0-macos-arm64.dmg`, com assinatura ad-hoc. A app foi instalada a partir do DMG em `/Applications` | Primeiro arranque sem erros: segredos criados no Keychain sem pedido visível, PostgreSQL embebido na porta 54330 com 20 migrations, servidor em loopback na 47831 (os pedidos de fora da janela recebem 403) e janela no ecrã "Set up this computer". Falta o dono criar o perfil e escolher o modelo de IA na app |

**Outra constatação:** depois do reinício de 17/12, o PostgreSQL do brew não arrancava porque tinha ficado um `postmaster.pid` antigo, que apontava para um PID entretanto reutilizado por um processo do macOS. O ficheiro foi afastado, sem tocar nos dados, e o serviço voltou a arrancar sozinho.

## 12. Persistência dos Studios (D-2), feita a 19/12

A D-2 foi aprovada pelo dono a 19/12. Tudo é aditivo: migration `20261219100000_studio_persistence`, sem nenhuma alteração aos dados existentes.

| Peça | O que faz |
|---|---|
| `AssetRevision` | Uma linha imutável por revisão: `sha256`, ficheiro, tipo, tamanho e origem (UPLOAD, REPLACE ou RESTORE). O `Asset` continua a ser o ponteiro para a revisão atual, por isso nenhum leitor existente muda. A migration cria a revisão 1 de cada ativo existente; os envios e a importação de workspace criam-na daí em diante |
| `src/server/assets/asset-revision-service.ts` | Substituir o ficheiro, restaurar uma revisão (como revisão nova), listar e resolver um `AssetRef`, sempre com a conta verificada. `baseRevision` recusa uma edição desatualizada (CONFLICT). Um ficheiro igual a outro ativo do projeto é recusado (DUPLICATE) |
| Apagar um ativo | Remove os ficheiros de todas as revisões, exceto os que outro ativo ou revisão ainda usa (os ficheiros têm o nome do hash) |
| `StudioDocument` e `StudioDocumentRevision` | Documentos Cinema, timeline, Website, tema e apresentação, com o corpo validado pelo esquema do domínio e o manifesto de ativos fixado em cada revisão. Guardar indica a revisão de base, e um save desatualizado é recusado. Restaurar acrescenta uma cópia |
| `src/server/studio/studio-document-service.ts` | Criar, guardar, abrir (com a prontidão para exportar recalculada: um ativo apagado conta como em falta), listar e restaurar revisões. Um manifesto que fixe um ativo de outra conta é recusado |

**Prova:**
- `tests/integration/studio-persistence.integration.test.ts`: 9 testes, incluindo os 5 passos do teste entre Studios do doc 62 §4.
- Na prova de mutação, retirar a verificação de conta do `resolveAssetRef` faz falhar 3 testes.
- O backfill foi provado numa base temporária: a revisão 1 tem o mesmo ficheiro e `sha256`, e a linha do `Asset` fica idêntica.
- A réplica da CI passa toda (414 unitários, 49 de integração, 25 do worker), e o E2E dá 67 a passar e 0 a falhar.

**Fora desta entrega:**
- a interface das revisões e dos documentos Studio (fases 20 e 30);
- as revisões antigas no pacote de workspace, que exporta só o ficheiro atual;
- a convergência do `VideoRender` no contrato `Job` (fase 04).

## 13. Fase 04: renders de vídeo sem duplicados (19/12)

**O problema:** dois defeitos reais nos renders de vídeo.
- Um duplo clique em "Render", ou um pedido repetido, criava dois renders. Com o MiniMax, isso cobrava duas vezes.
- Um cancelamento que chegasse quando o fornecedor terminava era reescrito para SUCCEEDED e o ficheiro ficava guardado.

**A correção** (migration aditiva `20261219200000_video_render_idempotency`, só uma coluna e um índice):

| Peça | O que faz |
|---|---|
| `VideoRender.idempotencyKey` | Único por projeto. Cada formulário de render e de montagem leva um `requestId` gerado pelo servidor; o mesmo pedido devolve o render que já existe e não volta a submeter ao fornecedor |
| Escritas condicionais | QUEUED → RUNNING → SUCCEEDED ou FAILED só a partir do estado esperado, como no contrato `Job`. Se o render foi cancelado entretanto, o ficheiro descarregado é apagado |
| Cancelado ao submeter | O render pára, e o id da tarefa no fornecedor fica registado |

**Prova:**
- `tests/integration/video-render-jobs.integration.test.ts`: 4 testes, contra um ComfyUI falso em 127.0.0.1.
- Provas de mutação: com as escritas incondicionais de antes falham 2 testes, e sem a chave de idempotência falha 1.
- Réplica da CI: 25/25 (414 unitários, 53 de integração, 25 do worker).
- E2E: 66 passam e 1 é intermitente. O intermitente é `transformations.spec.ts` ("queues a translation"), do PR #93, que não tem relação com o vídeo e passou 5/5 isolado e sem repetições. Falha só sob a carga da suite completa: o aviso "queued" não aparece em 5 s.

**Fora desta entrega:**
- Juntar `GenerationJob` e `VideoRender` numa só tabela `Job` (decisão D-8).
- Cancelar a tarefa no próprio fornecedor: o MiniMax não tem API para isso, e o ComfyUI precisaria de `/interrupt`.

## 14. D-3: licença do modelo de imagem (19/12)

**Que modelo está instalado.** O `x/flux2-klein:latest` do Ollama partilhado foi identificado pelos próprios ficheiros, só por leitura:
- `model_index.json`: `Flux2KleinPipeline`, destilado, FP4, 7,98 mil milhões de parâmetros no total;
- transformer: origem `klein-4b-distilled`, com 5 + 20 blocos;
- codificador de texto: Qwen3 com `hidden_size` 2560, ou seja, Qwen3-4B;
- tamanho: 5,7 GB, igual à etiqueta `4b` da página do Ollama.

**A licença, nas fontes oficiais:**

| Variante | Licença | Uso comercial | Fonte |
|---|---|---|---|
| FLUX.2 [klein] 4B (destilado e base, FP8 e NVFP4 incluídos) | Apache 2.0, sem acesso condicionado | Sim | Cartão do modelo no Hugging Face (`black-forest-labs/FLUX.2-klein-4B`), anúncio da BFL de 15/01/2026 e página `ollama.com/x/flux2-klein` |
| FLUX.2 [klein] 9B | FLUX Non-Commercial License, com acesso condicionado | Não (precisa de uma licença comercial à parte) | Cartão `FLUX.2-klein-9B` e o mesmo anúncio |

- O repositório Apache 2.0 do 4B inclui as pastas `vae` e `text_encoder`. Por isso o VAE e o Qwen3-4B que vêm com ele estão cobertos pela mesma licença.
- O cartão do modelo pede que se respeite a política de utilização da BFL (nada de conteúdo ilegal, enganador ou de abuso) e recomenda filtros de conteúdo. Não restringe a licença.

**Decisão sobre o modelo:** proposto o FLUX.2 [klein] 4B, Apache 2.0. Fica excluído o 9B (não comercial) e qualquer outro modelo com licença não comercial.

**O runtime ainda está por escolher.** O Ollama 0.40.16 desta máquina (Homebrew) recusa modelos de imagem, tanto pela API como pela linha de comandos. O blogue do Ollama chama "experimental" à geração de imagens em macOS e não documenta nenhum endpoint REST. Nesta máquina não há ComfyUI, `uv` nem `mflux`.

| Opção | Licença do runtime | O que é preciso | Prós | Contras |
|---|---|---|---|---|
| **A. ComfyUI** (processo separado, HTTP local) | GPL-3.0, sem ligação ao código do WCF | Instalar o ComfyUI e descarregar `flux-2-klein-4b-fp8` (BFL, Apache 2.0), `qwen_3_4b` e `flux2-vae` (reempacotados pela Comfy-Org) | O WCF já tem um cliente ComfyUI para o vídeo (`comfyui-client.ts`); o mesmo servidor serve imagem e vídeo; edição de imagem e máscaras para as fases 13 a 15 | Instalação mais pesada. A licença dos ficheiros reempacotados pela Comfy-Org não está escrita na página (os originais são Apache 2.0) |
| **B. mflux** (MLX nativo, Python) | MIT | `uv tool install mflux` e descarregar os pesos do repositório Apache 2.0 da BFL | Leve, nativo em Apple Silicon, pesos tirados diretamente da fonte com a licença verificada | Sem servidor HTTP: o WCF teria de o chamar como processo. Menos útil para a edição de imagem |
| C. Ollama oficial (app de macOS) | MIT | Trocar a instalação Homebrew do Ollama | Usa os pesos que já existem, sem download | O Ollama é partilhado com o Kiko (não se lhe mexe); funcionalidade experimental; sem API REST documentada |

**Recomendação: A (ComfyUI), com o FLUX.2 [klein] 4B FP8.** É o único que já tem integração no WCF, serve as etapas III (imagem) e IV (vídeo), e fica opcional, como hoje. Antes de qualquer download:
- confirmar o tamanho de cada ficheiro e a licença dos ficheiros da Comfy-Org;
- em alternativa, converter a partir do repositório da BFL.

O disco tem 90 GB livres (80% ocupado).

**Decisão do dono, a 20/12:** o runtime é o ComfyUI (opção A), com o FLUX.2 [klein] 4B FP8.

**Os ficheiros**, com a licença e o acesso livre confirmados na API do Hugging Face. Todos vêm de repositórios Apache 2.0, sem acesso condicionado:

| Ficheiro | Pasta do ComfyUI | Repositório | Tamanho |
|---|---|---|---|
| `flux-2-klein-4b-fp8.safetensors` | `models/diffusion_models` | `black-forest-labs/FLUX.2-klein-4b-fp8` | 4,07 GB |
| `qwen_3_4b.safetensors` | `models/text_encoders` | `Comfy-Org/Flux-2-Klein-4B` (`split_files/text_encoders`) | 8,04 GB |
| `flux2-vae.safetensors` | `models/vae` | `Comfy-Org/Flux-2-Klein-4B` (`split_files/vae`) | 336 MB |

**Porque não se usa o VAE que o tutorial do ComfyUI indica:** o tutorial vai buscá-lo a `Comfy-Org/Flux-2-Dev`, um repositório com licença não comercial do FLUX dev. A cópia com o mesmo nome em `Comfy-Org/Flux-2-Klein-4B` é Apache 2.0.

**Instalação:** não é preciso instalar nada. O ComfyUI já está instalado nesta máquina e é partilhado com o Nulls.
- **Onde:** `/Users/tiago/Claude/ComfyUI`, versão v0.46.0, sem alterações locais no git.
- **Ambiente:** `.venv` com Python 3.12.16 e PyTorch 2.15 (MPS disponível).
- **Suporte ao klein:** já existe no código (`Flux2`, `KleinTokenizer`) e no blueprint "Image Edit (Flux.2 Klein 4B)".
- **Endereço:** escuta em `127.0.0.1:8188`, o mesmo que o WCF e o Nulls usam por omissão.
- **Modelos atuais:** só os do vídeo, Wan 2.2 (cerca de 17 GB).

O ComfyUI não é atualizado, para não mexer no que o Nulls usa. Falta apenas descarregar os três ficheiros da tabela (cerca de 12,45 GB) para as pastas `models/` respetivas, com o SHA-256 verificado.

**Download e prova, a 20/12:**
- **Download:** os três ficheiros foram descarregados (12,45 GB) e confirmados um a um: o tamanho e o SHA-256 batem certo com o Hugging Face. Ficaram em `ComfyUI/models/diffusion_models`, `text_encoders` e `vae`.
- **Geração:** o ComfyUI v0.46.0 correu só em 127.0.0.1, em MPS. O workflow foi o do template oficial "Text to Image (FLUX.2 Klein 4B Distilled)": 4 passos, CFG 1, 1024×1024.
- **Resultado:** uma imagem correta. A primeira geração levou 91 s, incluindo carregar os modelos; a seguinte, com os modelos já carregados, 66 s.
- **Fim do teste:** o servidor foi desligado.

A etapa III já tem runtime. Falta o código do WCF (fase 12): um catálogo de imagem com o modelo e a licença, o workflow de imagem no cliente ComfyUI já existente, e o histórico com o modelo, os parâmetros e a imagem.


## 15. Fases 03 e 04 concluídas (20/12)

### Fase 03: Model Hub

**Critério:** verificar versão, licença e hash antes de ativar um modelo, e rejeitar um ficheiro alterado.

| Peça | O que faz |
|---|---|
| `src/desktop/ai/comfyui-catalog.ts` | Catálogo de imagem e vídeo: FLUX.2 [klein] 4B FP8 e Wan 2.2 TI2V 5B. Cada ficheiro tem caminho, tamanho, SHA-256 (o id LFS do Hugging Face) e origem. Só aceita licenças Apache-2.0 ou MIT, e indica a versão mínima do ComfyUI |
| `src/desktop/ai/model-integrity.ts` | Calcula o SHA-256 de cada ficheiro em streaming, sem o carregar todo para a memória. Para o Ollama verifica cada blob pelo nome, o manifesto fixado no catálogo e as listas de manifestos dos modelos MLX (`qwen3.5`). Também apanha um manifesto local editado para apontar para outros pesos |
| `src/desktop/ai/comfyui-models.ts` | Só ativa o modelo com a licença aceite, a versão do ComfyUI igual ou superior à mínima e todos os ficheiros íntegros |
| `wcf:ai-activate` (desktop) | Verifica no disco os blobs do Ollama antes de ativar um modelo de texto |

**Prova com os modelos reais deste Mac** (`pnpm models:verify --tamper-proof`, 53 s no total):
- **Modelos verificados:** FLUX.2 klein (12,45 GB, 4 s), Wan 2.2 (18,1 GB, 6 s), `gemma4:12b-it-qat`, `qwen3.5:4b`, `qwen3.5:9b`, `ministral-3:3b`, `phi4-mini:3.8b` e `granite4:3b`.
- **Cópias alteradas:** um clone APFS do FLUX.2 com 1 byte trocado no VAE é rejeitado na ativação, e um clone do `granite4:3b` com 1 byte trocado nos pesos também. Os originais nunca são escritos, e os clones são apagados no fim.
- **Testes:** `model-integrity.test.ts`, com 8 testes: catálogo, licença não comercial recusada, versões, ficheiro alterado, de tamanho diferente ou em falta, ativação, manifesto editado e lista de manifestos.

### Fase 04: Creative Processing Engine

**Critério:** cancelar uma tarefa e reiniciar a fila sem duplicar resultados. Para o vídeo, ficou provado a 19/12 (§13). Faltava o texto: o campo `GenerationJob.cancelRequestedAt` existia no schema, mas nenhum código o usava, e por isso não era possível cancelar uma tarefa de texto.

| Situação | O que acontece |
|---|---|
| Tarefa em espera | Fica CANCELLED de imediato. O worker só aluga linhas QUEUED com `FOR UPDATE SKIP LOCKED`, por isso o cancelamento e o worker não podem ganhar os dois |
| Tarefa em curso | Fica com `cancelRequestedAt`. O worker vê o pedido em 2 s e aborta a chamada ao modelo. A vedação do lease recusa todas as escritas de resultados seguintes (conteúdos, versões e eventos), e a falha que daí resulta é registada como CANCELLED, sem nova tentativa automática |
| Cancelamento depois de gravar | O resultado fica, e a tarefa termina COMPLETED. Nunca fica uma tarefa CANCELLED com resultado |
| Worker que morre depois do cancelamento | O reinício da fila marca a tarefa CANCELLED em vez de a voltar a pôr na fila |
| Tarefa-mãe | Cancela as filhas e fecha a mãe quando já não houver nenhuma por correr |

**Motor comum (D-8 revista):** `src/server/jobs/job-engine.ts` põe as duas tabelas no vocabulário do contrato `Job` (`contractStatus`), com um só cancelamento (`cancelJob`) e uma lista por projeto (`listProjectJobs`). Não foi preciso nenhuma migration. Juntar as duas numa só tabela era uma refatoração estrutural e não acrescentava nada ao critério.

**Interface:** o cartão de progresso das tarefas tem agora um botão "Cancel", através da server action `cancelGenerationJobAction`.

**Prova:**
- **Testes:** `tests/worker/job-cancellation.worker.test.ts`, com 10 testes: execução normal, tarefa em espera, em curso, cancelamento tardio, reinício com e sem cancelamento, mãe e filhas, conta alheia, motor sobre as duas tabelas e mapeamento dos estados.
- **Mutações:** com a vedação dos resultados desligada falha o teste da tarefa em curso, e com o reinício a ignorar o cancelamento falha o teste do reinício.
- **Réplica da CI:** 23 de 25 passos à primeira, com 53 testes de integração e 35 do worker. O lint (`console.log` no script e tipos `import()` no teste) e um teste de componente (a server action nova precisava de mock) foram corrigidos e repetidos: 423 unitários, typecheck, lint e Prettier limpos.
- **E2E:** 67 passam e 0 falham.
- **Na app, com o `gemma4:12b-it-qat`:** um pacote de Copy cancelado durante a geração deixou a mãe e as 2 filhas CANCELLED e nenhum conteúdo gravado ("0 of 2 copy assets saved").

**Correção encontrada ao testar:** o formulário de Copy mostrava o público como opcional, mas o esquema exigia-o. Um pedido sem público falhava com "Too small: expected string to have >=2 characters". O campo passou a opcional no esquema, e o worker usa o público do Brand Profile, como já estava previsto no código. A mudança é compatível com os pedidos já guardados.

## 16. Fases 06 a 29 e 32 a 40 (20/12)

Todas as fases que dependiam só do desenvolvimento têm um teste de aceitação que passa e estão aprovadas (✅ no doc [61](../technical/61-master-execution-plan.md)). Entraram no `main` a 21/12 com o PR #103 (`6cb6bd0`), depois do #101 (`e28df2c`) e do #102 (`c436338`). Para a CI do GitHub passar foi preciso instalar o ffmpeg no runner Ubuntu e recalibrar a estimativa de largura do texto para a DejaVu em negrito, a fonte de recurso em Linux.

**Por resolver antes de um deploy:** o `Dockerfile` de produção (bookworm-slim) não instala ffmpeg nem fontes, por isso os estúdios de vídeo, áudio e gráficos não funcionariam no contentor.

**Paradas:** a 30 e a 31 são o editor visual (o antigo Experience Studio). A regra "não implementar já o Experience Studio" mantém-se até à D-1.

**O que entrou, por etapa:**

- **II (06 a 11):** perfil da empresa com cada facto ligado ao excerto da fonte; plano de estratégia com aprovação bloqueada sem público ou sem indicador; comparação de nomes com as verificações de marca sempre pendentes; logótipo SVG verificado em três escalas; brand kit em dois formatos com restauro da versão; composição refeita noutro formato sem cortar o título. Páginas novas: Strategy, Naming, Logo, Brand kit.
- **III (12 a 17):** geração local no ComfyUI (FLUX.2 klein 4B) com histórico; máscara e desfazer; ajustes em lote com os originais confirmados por hash; troca de fundo com o produto intacto; provador com material autorizado e deformações marcadas para revisão; prova A4 em PDF com sangria e 300 dpi, verificada por um preflight. Páginas novas: Images e a edição de cada imagem.
- **IV (18 a 24):** storyboard com referências estáveis; planos de vídeo com repetição de falhas sem perder o storyboard; montagem com áudio sincronizado ao fotograma; máscara animada; título com profundidade em keyframes; continuidade de personagem por cores; exportação para o Nulls que espera e retoma uma só vez, testada contra o Nulls 0.6.0 real (`POST /api/assets`).
- **V (25 a 28):** voz PT-PT local (Joana do macOS) só com autorização registada; música procedimental de 15 s com proveniência; mistura sem saturação; legendas e dobragem dentro dos planos.
- **VI a VIII (29, 32 a 40):** mapa de páginas e ligações órfãs; encomenda simulada com desconto e stock; publicação num site de teste com verificação de metadados e reposição da versão; anúncios bloqueados com texto cortado ou ilegível; vídeo vertical com legendas na zona segura; envio de email simulado com consentimento; agendamento sem duplicados; reconciliação de métricas; orçamento de agentes; ciclo de versões do desktop com reversão.

**Decisões que continuam com o dono:** D-1 (editor visual), D-4 (vozes do sistema em trabalho de clientes), D-5 (ligação ao Kiko), o alojamento Servon (33) e a assinatura Apple (40).

**Páginas na app (separador Studios):** cada fase de 18 a 40 tem uma página no projeto: Storyboard (18, 19), Cinema (20 a 22), Characters (23), Nulls (24), Audio (25 a 28), Site plan (29), Commerce (32), Publishing (33), Ads (34), Vertical video (35), Email (36), Autopilot (37), Analytics (38), Agents (39) e Releases (40). Os resultados ficam como eventos de atividade do projeto e os ficheiros como Assets; não há migrations novas.

**Verificação a 20/12:** réplica local da CI completa (25 passos, 476 testes unitários, 69 de integração, 36 do worker), E2E e cada página testada no browser. Num plano Wan 2.2 real, em três personagens FLUX.2 reais, e numa exportação para o Nulls real (com dados numa pasta temporária).

**Correções feitas ao testar as páginas:** o endereço dos ficheiros de mídia passou a aceitar pedidos `Range` (antes não se podia avançar nos vídeos); as caixas de texto enviam `\r\n` e os parsers só aceitavam `\n`; o título do Cinema saía do fotograma com os valores por omissão; o vídeo vertical cortava o fim da voz; a revisão de continuidade só olhava para as 8 cores principais e não via detalhes pequenos (agora soma os tons próximos); a pré-visualização dos anúncios punha campos internos do Next.js no endereço.

**Limites conhecidos:** o WordPress de teste e os canais de publicação são simulados (sem site de teste ligado nesta máquina, a página Publishing fica vazia). A página Releases só tem dados na app desktop.

**Dependência nova:** `sharp` (Apache 2.0), já usado pelo Next.js. O ffmpeg desta máquina não tem `drawtext` nem `libass`, por isso as legendas são imagens sobrepostas.
