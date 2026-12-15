# 57 — Análise de lacunas: lista global de funcionalidades vs. estado atual

**Data:** 2026-11-30, atualizado a 2026-12-08 (ronda 2) · **Base:** `main` em `dc61d9f`, mais o ramo `feat/production-suite` e os PRs #82–#84 · **Fonte:** a "Lista global de funcionalidades" e o roadmap de 8 fases enviados pelo dono.

> **Roadmap atual:** a partir de 2026-12-15, as fases, as dependências e o estado verificado estão no [61 — Plano de execução (40 fases)](61-master-execution-plan.md). Este documento continua a ser a lista de funcionalidades por área. As referências a "fase 05", "fase 07" e "fase 08" abaixo são do roadmap anterior de 8 fases e correspondem, no 61, à etapa VI (29–33), à fase 33 e à fase 40.

Legenda: ✅ existe · 🟡 parcial · ⏳ por fazer · 🔒 depende de uma decisão ou de um recurso do dono · 🚫 fase futura (decisão já tomada).

**Resumo:** a base técnica das fases 01–03 está feita, e a fase 03 está quase completa. A app desktop, a base de dados local, a IA local com catálogo e avaliação, a RAG e os módulos de produção já funcionam. Esta ronda acrescentou quatro coisas: o fluxo de aprovação, o SEO Studio, o Insights (analytics, atividade e comparação de períodos) e a pesquisa global.

**Ronda 2 (2026-12-08, ramo `feat/wordpress`):** fechou tudo o que dependia só da equipa técnica:

- clientes, tarefas com responsável e prazo, memória do projeto, ativos (incluindo áudio) e guidelines;
- biblioteca de prompts, auditoria e monitorização de recursos;
- novos tipos de conteúdo: notícia, história da marca, títulos/CTA, plano de campanha e plano de testes A/B;
- repurpose, datas por país e auditoria de ALT text;
- WordPress parte 2: importação, categorias e tags, imagem destacada e sincronização;
- workflows, agendador, agentes por área, notificações e recomendações;
- extração de PDF e DOCX;
- montagem do vídeo final com ffmpeg;
- backup do workspace com ficheiros e memória.

O que falta depende do dono (🔒) ou de uma fase futura:

- modelos de imagem e de voz locais (licenças e downloads);
- LF-19 num Mac real de 16 GB;
- Claude e Gemini como fornecedores pagos opcionais;
- webhooks WordPress (exigem um plugin);
- contratos com o Kiko, o SearchAnvil, o Nodera e o PIXART Core;
- utilizadores, roles e sincronização (fase 08);
- assinatura Apple;
- relatórios com dados externos;
- o Experience Studio (fase 05).

## 1. Dashboard e gestão de projetos

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Dashboard geral | ✅ | Studio home (`/app`), dashboard clássico |
| Múltiplos projetos | ✅ | `/app/projects` |
| Clientes e marcas | ✅ **Ronda 2** | Entidade `Client` (`/app/clients`): vários projetos por cliente, website e notas |
| Websites por cliente | ✅ **Ronda 2** | Cada projeto guarda o seu website (`websiteUrl`) e os projetos agrupam-se por cliente |
| Gestão de tarefas | ✅ **Ronda 2** | Quadro de produção com responsável, prazo, marcador de atraso e ações em massa (estado, prazo, responsável) |
| Histórico de atividades | ✅ **Novo** | Insights → Atividade: gerações, edições, restauros, aprovações, Brand Profile, conhecimento e falhas |
| Indicadores de desempenho | ✅ **Novo** | Insights: criados, aprovados, publicados, pipeline, uso da IA |
| Onboarding de projetos | ✅ | Assistente de projeto, Brief e onboarding de conta |
| Perfis e configurações por projeto | ✅ | Brief, Brand Profile, módulos ativos |
| Gestão centralizada de conteúdos | ✅ | Library por projeto, com filtros |
| Histórico de versões | ✅ | Versões por conteúdo e por Brand Profile, com restauro |
| Pesquisa global | ✅ **Novo** | `/app/search` e ⌘K: projetos, texto de todos os conteúdos, conhecimento |

## 2. WCF Private AI

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Motor integrado e modelos locais | ✅ | Ollama local, adapter com JSON Schema (docs 46 e 48) |
| Modelos open-source, gestão e instalação | ✅ | Catálogo só com Apache-2.0 e MIT, digest, download com progresso, perfis por hardware (LF-14 a LF-17) |
| Escolha automática do modelo e AI Model Router | ✅ | `gateway/router.ts` e `task-policy.ts`: política por tarefa, com fallback |
| Biblioteca de prompts | ✅ **Ronda 2** | Settings → Prompts: ver os prompts versionados e guardar ajustes próprios, com registo de auditoria |
| Skills próprias | ✅ | Manifesto de skills por módulo (LF-24, doc 53) |
| Agentes e agentes por área | ✅ **Ronda 2** | Agentes de Produção, SEO, Social e Copy (`src/server/automation/agents.ts`), corridos por tarefas agendadas. Propõem; o conteúdo novo chega ao quadro para aprovação |
| Base de conhecimento por cliente e RAG | ✅ | Conhecimento por projeto, bge-m3, pgvector, isolamento por projeto (LF-25) |
| Memória contextual por projeto | ✅ **Ronda 2** | Separador Memory: decisões e preferências (fixáveis) que entram em cada geração |
| Processamento de documentos | ✅ **Ronda 2** | Texto, Markdown, **PDF** (FlateDecode, ToUnicode, WinAnsi/MacRoman) e **DOCX**, sem dependências novas (`src/server/knowledge/extract`). PDFs digitalizados e cifrados dão um erro claro (não há OCR) |
| Geração estruturada | ✅ | Todos os módulos, com validação zod e reparação |
| Tarefas em segundo plano e filas | ✅ | Worker com leases, tentativas e cancelamento |
| Monitorização de recursos | ✅ **Ronda 2** | Settings → Resources: memória, carga do processador, disco livre e modelos carregados (com VRAM) |
| Servidor privado de IA opcional | ✅ | `openai-compatible` e servidor privado (LF-26 e LF-27) |
| OpenAI, Claude, Gemini opcionais | 🟡 | Há OpenAI e qualquer servidor compatível. Claude e Gemini não têm adapter próprio: **custos por tokens, só ativar com decisão do dono** 🔒 |
| Sem custos obrigatórios | ✅ | O modo local e o mock funcionam sem nenhuma chave |
| **Modelo para Macs de 16 GB (LF-19)** | ⏳ 🔒 | Rota 2 fechada: os quatro modelos de 7–8B chumbaram na qualidade (doc 48, ronda 6; o `olmo-3:7b` nunca respondeu em 180 s). Rota 3 (`gemma4` com 16k) não passa como está em pt-PT. Próximo passo: corrigir o prompt pt-PT e medir num Mac real de 16 GB (doc 56, 4.1) |

## 3. Brand Management

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Perfil de marca, tom, público, posicionamento, produtos | ✅ | Brand Profile versionado, gerado a partir do Brief e editável |
| Paleta de cores | ✅ | `colorPalette` no Brand Profile |
| Logótipos, tipografia, biblioteca de recursos gráficos | ✅ **Ronda 2** | Separador Assets: imagens, logótipos, fontes, documentos, vídeo e **áudio**, com deteção do tipo real, ALT text e etiquetas, em armazenamento local |
| Brand guidelines | ✅ **Ronda 2** | Exportação das guidelines a partir do Brand Profile |
| Contexto de marca usado pela IA e consistência | ✅ | Todas as gerações usam o Brand Profile e registam a versão usada |

## 4. Content Studio

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Artigos, blog, descrições de produto e serviço, institucional, landing, comerciais, copywriting | ✅ | General Copy: email, newsletter, descrições, outline e artigo de blog, comunicado, anúncio, FAQ, case study, proposta, mais Website e Foundation copy |
| Notícias e storytelling | ✅ **Ronda 2** | Tipos próprios: notícia e história da marca |
| Reescrita, correção, tradução, adaptação a mercados | ✅ | Painel Transform em cada conteúdo, com versão nova e Restore (doc 59). Falta a avaliação própria na suite (ADR-077) |
| Títulos, subtítulos e CTA | ✅ **Ronda 2** | Tipo "conjunto de títulos" com variações de título, subtítulo e CTA |
| Reutilização noutros formatos | ✅ **Ronda 2** | Repurpose: converter um conteúdo noutros formatos (por exemplo, artigo em posts), manualmente, por regra de workflow ou pelo agente Social |
| Editor, pré-visualização | ✅ | Editor por módulo, com validação |
| Aprovação | ✅ **Novo** | Painel de aprovação em cada conteúdo e quadro de produção |
| Histórico de revisões, exportação | ✅ | Versões e restauro. Exportação em txt, md, json e csv |

## 5. Website Studio

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Planeamento, estrutura de páginas, conteúdos, landing, institucional, comerciais | ✅ | Website setup (tipo de site, páginas, conversão) e páginas com secções e SEO |
| Sitemap e navegação | ✅ **Ronda 2** | Vista Sitemap com a árvore de páginas e o menu |
| Secções por IA | ✅ | Secções tipadas: intro, benefícios, processo, FAQ, CTA… |
| Layouts, componentes reutilizáveis, pré-visualização responsiva, exportação de código | 🚫 | Pertencem ao **Experience Studio** (fase 05), por decisão |
| Vários websites, integração com sites existentes | ✅ **Ronda 2** | Um website por projeto, vários por cliente. Integração com WordPress existente (importar, publicar, sincronizar) |

## 6. Experience Studio — 🚫 fase 05

Não iniciado, por decisão ("Não implementar já o Experience Studio"). Os quatro ecrãs de referência enviados (Dogstudio, Bento Cards, Spixor, Blackroom) servem de direção visual para esta fase: editor por camadas e propriedades (Spixor), secções em grelha bento, tipografia editorial grande, motion. Nada disto foi copiado: são referências de capacidade, não de conteúdo.

## 7. SEO Studio

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Análise de conteúdos e SEO on-page | ✅ **Novo** | `/app/projects/:id/seo`: pontuação por página e global |
| Meta titles e meta descriptions | ✅ | Gerados com cada página. **Novo:** verificação do tamanho e duplicados |
| Headings | ✅ **Novo** | H1, número de subtítulos, subtítulos repetidos |
| Links internos | ✅ **Novo** | Sugestões a partir da palavra-chave e do nome das outras páginas |
| Dados estruturados Schema | ✅ **Novo** | JSON-LD WebPage ou Article, FAQPage e Organization, com botão de copiar |
| Legibilidade | ✅ **Novo** | Flesch em inglês e a adaptação portuguesa, mais a percentagem de frases longas |
| Relatórios SEO | ✅ **Novo** | Download em Markdown |
| Canibalização de palavras-chave | ✅ **Novo** | Páginas com a mesma palavra-chave principal |
| ALT text | ✅ **Ronda 2** | Auditoria no SEO Studio: imagens sem ALT, com nome de ficheiro, genérico, com mais de 125 caracteres ou repetido, com ligação aos Assets |
| Pesquisa de palavras-chave, concorrentes, clusters, oportunidades | 🔒 | Precisam de dados de pesquisa externos (volumes, SERP). Fonte prevista: **SearchAnvil**, que não está ligado |

## 8. Social Media Studio

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Publicações, legendas, hashtags, carrosséis, stories | ✅ | Instagram, Facebook, LinkedIn, X. Regeneração por parte (corpo, legenda, hashtags) |
| TikTok, YouTube | ✅ **Ronda 2** | Posts de texto para TikTok e YouTube, além do Video Studio |
| Campanhas e adaptação por plataforma | ✅ | Campanha e plataforma em cada pedido |
| Aprovação | ✅ **Novo** | Quadro de produção |
| Pré-visualização | ✅ **Ronda 2** | Mockup de cada rede no editor social |
| Agendamento, publicação automática, histórico de publicações, desempenho | 🔒 | Precisam das APIs das redes (Meta, LinkedIn…), com conta e app aprovadas. Hoje "Agendado" e "Publicado" são estados manuais |

## 9. Creative Studio e 10. Video Studio

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Ideias, guiões, storyboards (shot list), cenas, Reels, Shorts, promocionais, legendas | ✅ | Video Studio: guião, shot list, locução, legendas, brief de produção |
| Prompts de imagem | ✅ | Image prompt pack (Ads) e prompt reutilizável no Brand Profile |
| Geração e edição de imagem, remoção de fundos, banners, mockups, redimensionamento | ⏳ 🔒 | Precisam de um modelo de imagem local, como SDXL ou FLUX via ComfyUI ou mflux. Exige escolher o modelo e verificar a licença, e não cabe num Mac de 16 GB junto do modelo de texto |
| Locução e texto em voz | ⏳ 🔒 | É possível localmente (Piper ou Kokoro TTS, licenças a confirmar). Precisa da aprovação do download |
| Geração de vídeo | 🟡 **Ronda 2** | Render de clips por cena com ComfyUI local ou MiniMax H3 (opcional, pago), ver [58](58-video-studio-rendering.md). **Novo:** montagem do vídeo final com ffmpeg local (clips por ordem, áudio dos Assets como locução ou música, legendas a partir do guião). As legendas ficam como faixa própria; só são queimadas na imagem se o ffmpeg tiver libass. Falta a locução gerada (TTS 🔒) |

## 11. Advertising Studio

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Anúncios, copy, variações, públicos | ✅ | Google Search, Meta, LinkedIn, creative brief |
| Planeamento de campanhas Meta e Google | ✅ **Ronda 2** | Tipo "plano de campanha" em Ads: orçamento e repartição por canal (soma 100%), públicos, calendário, licitação, KPIs e pressupostos a confirmar |
| Testes A/B | ✅ **Ronda 2** | Tipo "plano de testes A/B": hipótese, variável, controlo e variante, métrica principal, duração mínima e regra de decisão |
| Análise de resultados, otimização, integrações | 🔒 | Precisam de dados das plataformas de anúncios |

## 12. Editorial Calendar

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Planos editoriais por IA, campanhas, por cliente e por plataforma | ✅ | Editorial calendar, campaign plan, content schedule |
| Vista mensal, semanal e lista | ✅ | No calendário gerado |
| Estados de produção, pendentes, aprovados, publicados | ✅ **Novo** | Quadro de produção e Insights |
| Datas comemorativas e sazonalidade | ✅ **Ronda 2** | Datas por país (PT, BR, ES, FR, DE, IT, GB, US, com Páscoa e feriados móveis) no calendário e no contexto da IA |
| Agendamento real | 🔒 | Precisa das integrações das redes (§8) |

## 13. Kiko · 14. WordPress · 15. Workflow & Automation

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Kiko como módulo ativável | ⏳ 🔒 | É um produto à parte (repo Agent) e partilha o Ollama. Para o integrar é preciso definir o contrato (API local ou partilha de base de dados): uma decisão de arquitetura |
| WordPress: ligação, Application Passwords, REST, publicação, agendamento | ✅ | Doc 60. Sem plugin, pela REST API do core; a Application Password fica cifrada na base de dados, como as outras integrações |
| WordPress: importação, categorias, tags, imagens, sincronização, webhooks | 🟡 **Ronda 2** | Feito: importar posts e páginas para o conhecimento, categorias e tags (criadas se faltarem), imagem destacada a partir dos Assets (sem duplicar), sincronizar estados. Os **webhooks** precisam de um plugin no WordPress, fora do âmbito "sem plugin" 🔒 |
| Workflows, aprovação, publicação | ✅ **Ronda 2** | Regras por projeto (separador Workflow): quando um conteúdo muda de estado → notificar, definir prazo, criar rascunho WordPress ou fazer repurpose. Nunca aprovam nem publicam sozinhas |
| Filas, histórico de execuções, registo de erros | ✅ | Jobs com passos, estado, erros normalizados e histórico. Os erros aparecem no Insights |
| Tarefas agendadas, encadeamento, lotes, notificações | ✅ **Ronda 2** | Agendador no worker: resumo de prazos, sincronização WordPress, lotes de conteúdo e agentes, de hora a hora até mensal, com encadeamento ("correr depois de"). Notificações na app com contador |

## 16. Analytics & Reporting

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Dashboard de desempenho, por cliente | ✅ **Novo** | Insights, filtrável por projeto |
| Produtividade, uso da IA, comparação de períodos, exportação | ✅ **Novo** | 7, 30 ou 90 dias contra o período anterior. CSV |
| Relatórios SEO | ✅ **Novo** | SEO Studio |
| Relatórios de redes sociais, campanhas e website (tráfego) | 🔒 | Precisam de dados externos (Meta, Google Analytics, Search Console) |
| Recomendações por IA | ✅ **Ronda 2** | "Recomendado a seguir" no projeto e em Automation, a partir dos dados do próprio projeto (determinístico, sem custos) |

## 17. Clientes e equipas · 20. Segurança

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Autenticação segura, sessões, isolamento de projetos, proteção de dados | ✅ | Contas, sessões, rate limit, verificação do dono em todas as rotas |
| Credenciais seguras | ✅ | Keychain no macOS, cofre do SO no Windows e no Linux |
| Logs de auditoria | ✅ **Ronda 2** | Settings → Audit: login, alterações de definições, clientes, prompts e WordPress, além do `ActivityEvent` |
| Backups automáticos e recuperação | ✅ | Snapshot antes de cada migration, restauro, pacote de workspace |
| Utilizadores, roles, permissões, colaboração, portal de cliente | ⏳ | Fase 08. A desktop tem um dono por instalação (LF-06). Precisa do servidor privado |
| Quotas, subscrições, licenciamento, faturação | 🟡 | Os planos (`PlanId`) e as quotas de geração existem. O licenciamento e a faturação são do **PIXART Core** (fase 08) |
| Privacidade dos dados usados pela IA | ✅ | Local por omissão. A cloud só com `--allow-cloud` e configuração explícita |

## 18. WCF Desktop

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| macOS instalável, base de dados e armazenamento locais, offline, IA local | ✅ | `.dmg` arm64, PostgreSQL embebido, Ollama |
| Windows e Linux | ✅ | `.zip` e instalador NSIS (#83), `.deb`, `.tar.gz` e AppImage (#84) |
| Importação e exportação, backups, restauro | ✅ | Pacote de workspace (agora com ficheiros e memória), snapshots |
| Atualizações | 🟡 | Verificação a pedido. A instalação automática precisa da assinatura Apple 🔒 |
| Configurações, servidor privado | ✅ | |
| Gestão de ficheiros | ✅ **Ronda 2** | Assets por projeto. O pacote de workspace leva os ficheiros e a memória do projeto |
| Sincronização, versão web | 🟡 | O modo servidor e o Docker Compose existem. A sincronização entre instalações não |

## 19. Ecossistema PIXART

Nenhuma integração existe ainda: Nodera, PIXART Core, SearchAnvil e Kiko. Todas precisam de um contrato de API definido com o dono antes de qualquer código.

## Direção visual (referências enviadas)

| Referência | O que a app tem hoje | Ação |
|---|---|---|
| Bento Cards: grelha de cartões grandes, números fortes | Tema Studio escuro, cartões simples | **Feito nesta ronda:** Insights em grelha bento (números grandes, gradiente discreto, uma cor de destaque) |
| Dogstudio e Blackroom: tipografia editorial enorme, contraste, imagem | Títulos médios, sem imagem | Aplicar à Studio home e ao site de marketing. Precisa de imagens próprias, não de stock nem das referências |
| Spixor: editor com camadas, canvas e painel de propriedades | Editores de formulário por módulo | Experience Studio (fase 05) |

## Proposta para as próximas rondas

1. **Transformações de conteúdo (Content Studio):** reescrever, encurtar, corrigir, traduzir e adaptar ao mercado, como uma ação em cada conteúdo. Cria uma versão nova e passa pela aprovação. Precisa de um prompt e de uma avaliação próprios.
2. **WordPress (fase 07, a primeira integração):** ligar um site por Application Password guardada no Keychain, importar artigos, publicar e agendar a partir do quadro de produção. Precisa de um site de teste do dono.
3. **Ativos da marca:** logótipos, tipografia e biblioteca de recursos em armazenamento local, e exportação das brand guidelines.
4. **Cliente como entidade:** vários projetos e websites por cliente.
5. **Decisões do dono 🔒:**
   - modelo de imagem e TTS local (licenças, downloads);
   - Claude e Gemini como fornecedores pagos opcionais;
   - contrato com o SearchAnvil e o Kiko;
   - assinatura Apple.
