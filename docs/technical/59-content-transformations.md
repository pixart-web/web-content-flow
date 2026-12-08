# Transformações de conteúdo

**Estado:** implementado (2026-12-08). Fecha a linha "Reescrita, correção, tradução, adaptação a mercados" do doc 57.

## O que faz

Cada conteúdo (Website, Social, Ads, Vídeo, Copy, Calendário) tem um painel **Transform** com cinco ações:

| Ação | Efeito |
|---|---|
| Rewrite | Mesma mensagem e factos, outras palavras |
| Shorten | Cerca de um terço mais curto, mantendo a mensagem e o apelo à ação |
| Proofread | Corrige ortografia, gramática e pontuação |
| Translate | Traduz para en, pt-PT, pt-BR, es, fr, de ou it |
| Adapt to a market | Mesma língua, ajustada a um mercado (vocabulário, unidades, referências) |

Uma nota opcional (até 500 caracteres) ajusta o tom ou a ênfase.

- **Cada execução cria uma versão nova (`REGENERATED`).** A anterior fica disponível no histórico e o Restore desfaz a transformação.
- **A atividade fica registada em Insights**, como `content.transformed`.
- **O Foundation Copy fica de fora**, por ser a prova interna (ADR-018).

## Como funciona

- **Pedido:** `queueContentTransformation` (`src/server/services/content-transformation-service.ts`) valida o pedido e cria um `GenerationJob` com `kind: "CONTENT_TRANSFORM"` no módulo do conteúdo. Recusa o pedido se outra geração estiver a correr no mesmo conteúdo.
- **Worker:** `dispatchJob` encaminha estes jobs para `handleContentTransformJob` (`src/workers/handlers/transformation-handler.ts`).
- **Geração:** o handler usa o `generateProductionSnapshot` existente: o mesmo gateway, a mesma revisão de alegações com conhecimento do cliente e a mesma reparação estrutural.
- **Validação:** o resultado tem de passar no schema do tipo e manter o `contentType` e o `pageType`.
- **Prompts:** há um `*.transform` por tipo de conteúdo, na versão 1.2.0. As instruções da tarefa vêm da aplicação (`src/domain/transformations/transformations.ts`) e seguem num campo próprio (`transformationInstructions`), separado do contexto não confiável. A nota da pessoa vai entre aspas e é marcada como dado não confiável.
- **pt-PT:** a tradução para pt-PT pede explicitamente vocabulário europeu. A LF-19 rota 3 mostrou que o `gemma4` tende para formas do Brasil (doc 48, ronda 7).
- **Modo mock:** o texto não muda, porque uma regra determinística não traduz nem encurta. A versão nova e o registo continuam a ser criados, e o painel indica "mock mode: the text is unchanged".
- **Sem migrations.** Reaproveita `GenerationJob`, `ContentItemVersion` e `ActivityEvent`.

## Medição

- **Teste com o `gemma4:12b-it-qat` real** (num Mac M4, através do `OllamaProvider`): traduzir para pt-PT o anúncio LinkedIn da demo demorou 60 s.
  - O resultado passou no schema.
  - Manteve o canal, o objetivo e os ids das variantes.
  - O texto saiu em português europeu natural ("Conforto para o dia de trabalho moderno", "Saiba mais").
- **Ainda falta** uma avaliação própria na suite (ADR-077), com casos por tipo de transformação, antes de a recomendar como pronta em modo real.

## Testes

- **Unitários:** domínio (`transformations.test.ts`) e registo de prompts (`registry.test.ts`).
- **Worker:** nova versão com registo de atividade, e conflito de versão sem perda de conteúdo.
- **E2E (`tests/e2e/transformations.spec.ts`):** pôr uma tradução na fila e bloquear um segundo pedido; a adaptação a um mercado exige o mercado.
