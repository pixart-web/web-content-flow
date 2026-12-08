# 57 — Análise de lacunas: lista global de funcionalidades vs. estado atual

**Data:** 2026-11-30 · **Base:** `main` em `dc61d9f`, mais o ramo `feat/production-suite` e os PRs #82–#84 · **Fonte:** a "Lista global de funcionalidades" e o roadmap de 8 fases enviados pelo dono.

Legenda: ✅ existe · 🟡 parcial · ⏳ por fazer · 🔒 depende de uma decisão ou de um recurso do dono · 🚫 fase futura (decisão já tomada).

**Resumo:** a base técnica das fases 01–03 está feita, e a fase 03 está quase completa. A app desktop, a base de dados local, a IA local com catálogo e avaliação, a RAG e os módulos de produção já funcionam. Esta ronda acrescentou quatro coisas: o fluxo de aprovação, o SEO Studio, o Insights (analytics, atividade e comparação de períodos) e a pesquisa global.

O que falta concentra-se em três grupos:

- Transformações de texto com IA: reescrever, traduzir, adaptar.
- Identidade visual da marca: logótipos, tipografia, biblioteca de recursos.
- Tudo o que depende de integrações externas: WordPress, redes sociais, Kiko e SearchAnvil.

Também falta tudo o que é multimédia gerada: imagem, voz e vídeo.

## 1. Dashboard e gestão de projetos

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Dashboard geral | ✅ | Studio home (`/app`), dashboard clássico |
| Múltiplos projetos | ✅ | `/app/projects` |
| Clientes e marcas | 🟡 | Cada projeto é uma marca (`brandName`). Falta a entidade "cliente" com vários projetos e websites |
| Websites por cliente | 🟡 | Um website por projeto. Falta agrupar por cliente |
| Gestão de tarefas | 🟡 | **Novo:** o quadro de produção funciona como gestão de tarefas por estado. Faltam responsáveis e prazos |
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
| Biblioteca de prompts | 🟡 | Registo versionado no código (`src/ai/prompts`). Falta a interface para ver e ajustar prompts |
| Skills próprias | ✅ | Manifesto de skills por módulo (LF-24, doc 53) |
| Agentes e agentes por área | ⏳ | Não há agentes autónomos. Pré-requisito: o fluxo de aprovação (já feito) e uma fila de tarefas encadeadas |
| Base de conhecimento por cliente e RAG | ✅ | Conhecimento por projeto, bge-m3, pgvector, isolamento por projeto (LF-25) |
| Memória contextual por projeto | 🟡 | O Brief, o Brand Profile e o conhecimento entram em cada geração. Falta memória de decisões e preferências aprendidas |
| Processamento de documentos | 🟡 | Texto e Markdown. Falta extrair texto de PDF e DOCX |
| Geração estruturada | ✅ | Todos os módulos, com validação zod e reparação |
| Tarefas em segundo plano e filas | ✅ | Worker com leases, tentativas e cancelamento |
| Monitorização de recursos | 🟡 | O estado do modelo e o uso da IA (**novo**, no Insights). Falta medir RAM e GPU em tempo real |
| Servidor privado de IA opcional | ✅ | `openai-compatible` e servidor privado (LF-26 e LF-27) |
| OpenAI, Claude, Gemini opcionais | 🟡 | Há OpenAI e qualquer servidor compatível. Claude e Gemini não têm adapter próprio: **custos por tokens, só ativar com decisão do dono** 🔒 |
| Sem custos obrigatórios | ✅ | O modo local e o mock funcionam sem nenhuma chave |
| **Modelo para Macs de 16 GB (LF-19)** | ⏳ | Ronda 7–8B a decorrer, com 3 de 4 já avaliados. `ministral-3:8b` (50 alegações), `qwen3:8b` (30) e `granite3.3:8b` (17) chumbam o critério Q3, que tolera no máximo 2. A referência `gemma4` teve 1. O `olmo-3:7b` está a correr |

## 3. Brand Management

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Perfil de marca, tom, público, posicionamento, produtos | ✅ | Brand Profile versionado, gerado a partir do Brief e editável |
| Paleta de cores | ✅ | `colorPalette` no Brand Profile |
| Logótipos, tipografia, biblioteca de recursos gráficos | ⏳ | Precisam de armazenamento de ficheiros local (ativos binários), que ainda não existe |
| Brand guidelines | 🟡 | O conteúdo está no Brand Profile. Falta exportar um documento de guidelines |
| Contexto de marca usado pela IA e consistência | ✅ | Todas as gerações usam o Brand Profile e registam a versão usada |

## 4. Content Studio

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Artigos, blog, descrições de produto e serviço, institucional, landing, comerciais, copywriting | ✅ | General Copy: email, newsletter, descrições, outline e artigo de blog, comunicado, anúncio, FAQ, case study, proposta, mais Website e Foundation copy |
| Notícias e storytelling | 🟡 | Coberto pelo comunicado e pelo artigo. Não há um tipo próprio |
| Reescrita, correção, tradução, adaptação a mercados | ✅ | Painel Transform em cada conteúdo, com versão nova e Restore (doc 59). Falta a avaliação própria na suite (ADR-077) |
| Títulos, subtítulos e CTA | 🟡 | Fazem parte de cada geração. Falta gerar variações à parte |
| Reutilização noutros formatos | 🟡 | O calendário liga conteúdos de vários módulos. Falta "converter este artigo em posts" |
| Editor, pré-visualização | ✅ | Editor por módulo, com validação |
| Aprovação | ✅ **Novo** | Painel de aprovação em cada conteúdo e quadro de produção |
| Histórico de revisões, exportação | ✅ | Versões e restauro. Exportação em txt, md, json e csv |

## 5. Website Studio

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Planeamento, estrutura de páginas, conteúdos, landing, institucional, comerciais | ✅ | Website setup (tipo de site, páginas, conversão) e páginas com secções e SEO |
| Sitemap e navegação | 🟡 | As páginas e os caminhos existem. Falta uma vista de sitemap e o menu |
| Secções por IA | ✅ | Secções tipadas: intro, benefícios, processo, FAQ, CTA… |
| Layouts, componentes reutilizáveis, pré-visualização responsiva, exportação de código | 🚫 | Pertencem ao **Experience Studio** (fase 05), por decisão |
| Vários websites, integração com sites existentes | ⏳ | Depende da entidade cliente e da integração WordPress |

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
| ALT text | ⏳ | Só faz sentido quando houver imagens (Creative Studio) |
| Pesquisa de palavras-chave, concorrentes, clusters, oportunidades | 🔒 | Precisam de dados de pesquisa externos (volumes, SERP). Fonte prevista: **SearchAnvil**, que não está ligado |

## 8. Social Media Studio

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Publicações, legendas, hashtags, carrosséis, stories | ✅ | Instagram, Facebook, LinkedIn, X. Regeneração por parte (corpo, legenda, hashtags) |
| TikTok, YouTube | 🟡 | No Video Studio (Reels, TikTok, Shorts). Não há posts de texto para eles |
| Campanhas e adaptação por plataforma | ✅ | Campanha e plataforma em cada pedido |
| Aprovação | ✅ **Novo** | Quadro de produção |
| Pré-visualização | 🟡 | Vista de edição. Falta o mockup de cada rede |
| Agendamento, publicação automática, histórico de publicações, desempenho | 🔒 | Precisam das APIs das redes (Meta, LinkedIn…), com conta e app aprovadas. Hoje "Agendado" e "Publicado" são estados manuais |

## 9. Creative Studio e 10. Video Studio

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Ideias, guiões, storyboards (shot list), cenas, Reels, Shorts, promocionais, legendas | ✅ | Video Studio: guião, shot list, locução, legendas, brief de produção |
| Prompts de imagem | ✅ | Image prompt pack (Ads) e prompt reutilizável no Brand Profile |
| Geração e edição de imagem, remoção de fundos, banners, mockups, redimensionamento | ⏳ 🔒 | Precisam de um modelo de imagem local, como SDXL ou FLUX via ComfyUI ou mflux. Exige escolher o modelo e verificar a licença, e não cabe num Mac de 16 GB junto do modelo de texto |
| Locução e texto em voz | ⏳ 🔒 | É possível localmente (Piper ou Kokoro TTS, licenças a confirmar). Precisa da aprovação do download |
| Geração de vídeo | 🟡 **Novo** | Render de clips por cena com ComfyUI local (workflow à escolha) ou MiniMax H3 (cloud, opcional, pago), ver [58](58-video-studio-rendering.md). Falta: juntar os clips num vídeo final, locução, legendas queimadas |

## 11. Advertising Studio

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Anúncios, copy, variações, públicos | ✅ | Google Search, Meta, LinkedIn, creative brief |
| Planeamento de campanhas Meta e Google | 🟡 | O Campaign plan está no Calendar. Falta orçamento e segmentação estruturada |
| Testes A/B | 🟡 | Há variações. Falta propor hipóteses de teste |
| Análise de resultados, otimização, integrações | 🔒 | Precisam de dados das plataformas de anúncios |

## 12. Editorial Calendar

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Planos editoriais por IA, campanhas, por cliente e por plataforma | ✅ | Editorial calendar, campaign plan, content schedule |
| Vista mensal, semanal e lista | ✅ | No calendário gerado |
| Estados de produção, pendentes, aprovados, publicados | ✅ **Novo** | Quadro de produção e Insights |
| Datas comemorativas e sazonalidade | 🟡 | O pedido aceita o contexto. Falta um calendário de datas por país |
| Agendamento real | 🔒 | Precisa das integrações das redes (§8) |

## 13. Kiko · 14. WordPress · 15. Workflow & Automation

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Kiko como módulo ativável | ⏳ 🔒 | É um produto à parte (repo Agent) e partilha o Ollama. Para o integrar é preciso definir o contrato (API local ou partilha de base de dados): uma decisão de arquitetura |
| WordPress: ligação, Application Passwords, REST, publicação, agendamento | ✅ | Doc 60. Sem plugin, pela REST API do core; a Application Password fica cifrada na base de dados, como as outras integrações |
| WordPress: importação, categorias, tags, imagens, sincronização, webhooks | ⏳ | Próxima fase da integração (doc 60, limitações) |
| Workflows, aprovação, publicação | 🟡 | **Novo:** fluxo de aprovação. Falta definir workflows à medida |
| Filas, histórico de execuções, registo de erros | ✅ | Jobs com passos, estado, erros normalizados e histórico. Os erros aparecem no Insights |
| Tarefas agendadas, encadeamento, lotes, notificações | ⏳ | Precisam de um agendador no worker |

## 16. Analytics & Reporting

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Dashboard de desempenho, por cliente | ✅ **Novo** | Insights, filtrável por projeto |
| Produtividade, uso da IA, comparação de períodos, exportação | ✅ **Novo** | 7, 30 ou 90 dias contra o período anterior. CSV |
| Relatórios SEO | ✅ **Novo** | SEO Studio |
| Relatórios de redes sociais, campanhas e website (tráfego) | 🔒 | Precisam de dados externos (Meta, Google Analytics, Search Console) |
| Recomendações por IA | ⏳ | Depois das transformações e dos agentes |

## 17. Clientes e equipas · 20. Segurança

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| Autenticação segura, sessões, isolamento de projetos, proteção de dados | ✅ | Contas, sessões, rate limit, verificação do dono em todas as rotas |
| Credenciais seguras | ✅ | Keychain no macOS, cofre do SO no Windows e no Linux |
| Logs de auditoria | 🟡 **Novo** | `ActivityEvent` regista as mudanças de estado. Falta registar o login e as alterações de definições |
| Backups automáticos e recuperação | ✅ | Snapshot antes de cada migration, restauro, pacote de workspace |
| Utilizadores, roles, permissões, colaboração, portal de cliente | ⏳ | Fase 08. A desktop tem um dono por instalação (LF-06). Precisa do servidor privado |
| Quotas, subscrições, licenciamento, faturação | 🟡 | Os planos (`PlanId`) e as quotas de geração existem. O licenciamento e a faturação são do **PIXART Core** (fase 08) |
| Privacidade dos dados usados pela IA | ✅ | Local por omissão. A cloud só com `--allow-cloud` e configuração explícita |

## 18. WCF Desktop

| Funcionalidade | Estado | Onde / o que falta |
|---|---|---|
| macOS instalável, base de dados e armazenamento locais, offline, IA local | ✅ | `.dmg` arm64, PostgreSQL embebido, Ollama |
| Windows e Linux | ✅ | `.zip` e instalador NSIS (#83), `.deb`, `.tar.gz` e AppImage (#84) |
| Importação e exportação, backups, restauro | ✅ | Pacote de workspace, snapshots |
| Atualizações | 🟡 | Verificação a pedido. A instalação automática precisa da assinatura Apple 🔒 |
| Configurações, servidor privado | ✅ | |
| Gestão de ficheiros | ⏳ | Ligada aos ativos de marca e multimédia |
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
