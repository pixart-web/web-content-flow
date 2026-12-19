# 62 — Cinema Studio: arquitetura

**Data:** 2026-12-15 · **Estado:** proposta da PIXART integrada; esquemas CS-A1 e CS-A2 preparados em código (sem base de dados nem interface) · **Fonte:** `WCF_CINEMA_STUDIO_ARCHITECTURE.md` (PIXART, 15/12/2026), versão 1.0 · **Plano principal:** [61](61-master-execution-plan.md)

O Cinema Studio é um módulo interno do WCF, desenvolvido de forma independente. Usa os contratos partilhados `AssetRef` e `Job` do Core ([61 §3](61-master-execution-plan.md#3-contratos-partilhados)).

As alterações específicas ficam dentro do módulo, e as interfaces comuns integram-se primeiro. As etapas são três:

- **I:** esquema e testes com adaptadores simulados.
- **II:** ligação aos modelos e à marca.
- **III:** validação da biblioteca partilhada.

As dependências de cada subfase indicam o mínimo para a fechar.

## 1. Ponto de partida no código atual

O WCF já tem parte do que o Cinema Studio precisa. A tabela diz o que se reaproveita e o que falta, para que nada se perca nem se duplique.

| Peça existente | Onde | Serve a | Limite atual |
|---|---|---|---|
| Guião, shot list, locução, legendas e brief de produção | `src/domain/video/video-schemas.ts`, módulo Video | CS-A1, fase 18 | As cenas vivem dentro de um snapshot de conteúdo e não num documento de montagem. Não têm ID estável fora da versão |
| Render de clips por cena com ComfyUI (local) e MiniMax (pago, opcional) | `src/domain/video-render/`, `src/server/video/` (doc [58](58-video-studio-rendering.md)) | CS-A3, fase 19 | `VideoRender` é uma tabela própria, sem `idempotencyKey` nem `inputRevision`. A verificação de resoluções por modelo já existe (`supportedResolutions`) e o cancelamento também (`cancelRender`) |
| Montagem final com ffmpeg: clips por ordem, áudio dos Assets, legendas | `src/domain/video-render/assembly.ts`, `src/server/video/assembly-service.ts` | CS-A2, CS-A4 | Trabalha em segundos e não em fotogramas inteiros. Não há timeline editável nem pistas. A exportação escreve diretamente o ficheiro final |
| Ativos com `sha256` por projeto | modelo `Asset`, `src/domain/assets/` | `AssetRef` | Não há revisões: o mesmo `sha256` só pode existir uma vez por projeto, e uma imagem nova é outro ativo |
| Fila com leases, tentativas, cancelamento e idempotência por projeto | `GenerationJob` e o worker | `Job` | Feita para texto. O vídeo usa outra tabela e outro ciclo de estados |

## 2. Documento interno

O exemplo mínimo é este:

```json
{"schemaVersion":1,"fps":[25,1],"scenes":[{"id":"s1","clips":[{"asset":"a1","start":0,"frames":125}]}]}
```

- **Contexto externo:** identifica o cliente, o projeto e a revisão (`StudioContext`), fora do corpo do documento.
- **Referências a ativos:** o `a1` é um ID local. O manifesto liga-o a uma entrada `AssetRef(tenantId, assetId, revision, sha256)`.
- **Versão desconhecida:** o documento é conservado sem alterações e a incompatibilidade é indicada (`status: "unsupported_version"`).
- **Referência em falta:** se faltar o `a1`, aparece um aviso e a exportação fica bloqueada até a referência ser resolvida (`cinemaExportReadiness`).

**Preparado em código (etapa I):**

- **Ficheiros:**
  - `src/domain/studio-contracts/studio-contracts.ts`: `AssetRef`, manifesto, `Job`, transições de estado, abertura versionada e bloqueio de exportação;
  - `src/domain/cinema/cinema-document.ts`: esquema v1, reordenação e exportação.
- **Garantias do código:** são funções puras, que nunca alteram o documento de entrada.
- **Testes:** `cinema-document.test.ts` e `studio-contracts.test.ts`.

## 3. Subfases

### CS-A1 · Projetos, cenas e sequências

Depende de 01. Validar na fase 18.

As cenas guardam-se com IDs estáveis, ordem explícita (a ordem do array) e referências à biblioteca. Uma migração trabalha sobre uma cópia e mantém o original.

**Teste de aceitação:** reordenar três cenas, guardar e reabrir. Rejeitar IDs duplicados.

- [x] **Esquema:** `src/domain/cinema/cinema-document.ts`. **Testes:** `reorders three scenes, saves and reopens…` e `rejects duplicate scene ids`. **Comando:** `pnpm exec vitest run src/domain/cinema src/domain/studio-contracts`. **Resultado em 2026-12-15:** 19/19 nos três ficheiros novos. **Commit:** PR #94.
- [ ] Persistência do documento (tabela ou campo versionado): só depois da decisão D-2 do [61](61-master-execution-plan.md#7-decisões-pedidas-ao-dono).
- [ ] Ligação ao guião atual: converter as cenas de um `VideoScriptSnapshot` num documento Cinema, que é o teste da fase 18.

### CS-A2 · Timeline e composição

Depende de CS-A1. Validar na fase 20.

- **Tempo:** fotogramas inteiros e uma taxa racional, por exemplo `[25,1]` ou `[30000,1001]`.
- **Camadas:** ordenadas por pista e por posição.
- **Intervalos:** excluem o limite final, `[start, start+frames)`.

**Teste de aceitação:** juntar dois clips de 125 fotogramas a 25 fps, confirmar 250 fotogramas sem lacunas e desfazer o corte.

- [x] Modelo feito a 19/12: `src/domain/cinema/timeline.ts`. Pistas ordenadas e intervalos `[start, start+frames)` sem sobreposição na mesma pista; operações para acrescentar, cortar e desfazer o corte; os segundos só aparecem em `framesToSeconds`, para o ffmpeg; `timelineFromCinemaDocument` põe as cenas do CS-A1 em sequência. O teste de aceitação passa (`timeline.test.ts`). Falta a persistência (D-2) e ligar a montagem (`assembly.ts`) à timeline na fase 20.

### CS-A3 · Geração de vídeo

Depende de CS-A1, 03 e 04. Validar na fase 19.

O adaptador expõe quatro operações: capacidades, submissão, consulta e cancelamento. Guarda o modelo, os parâmetros e a seed, quando existe.

**Teste de aceitação:** pedir uma resolução incompatível e verificar que é rejeitada antes da fila. Cancelar uma geração em curso.

- [ ] **Parcial no código atual:**
  - O `RenderRequestSchema` e o `supportedResolutions` já rejeitam combinações inválidas do MiniMax antes de criar o registo.
  - O `cancelRender` cancela.
  - O ComfyUI já guarda o modelo, os parâmetros e a seed em `VideoRender.params`.
- [ ] **Falta:**
  - uma interface comum de capacidades para os dois adaptadores;
  - um teste que prove a rejeição antes da fila nos dois adaptadores.

### CS-A4 · Renderização e GPU

Depende de CS-A2 e 04. Validar na fase 20.

A pré-visualização fica separada da exportação. A memória é estimada antes de começar, a concorrência é limitada, e a saída usa um ficheiro temporário até ser validada.

**Teste de aceitação:** simular falta de memória. A montagem fica preservada, é oferecida uma prévia reduzida, e uma nova tentativa nunca substitui a última exportação válida.

- [ ] A fazer.
  - **Já existe:** a monitorização de recursos (Settings → Resources), que lê memória e VRAM.
  - **Falta:**
    - a estimativa antes do render;
    - a escrita atómica (temporário e depois rename);
    - o perfil de prévia reduzida.

### CS-A5 · Imagem, áudio, voz e marca

Depende de CS-A2, 05 e 10. Validar nas fases 20 e 28.

As revisões dos recursos ficam fixas, e os tempos de áudio convertem-se em amostras. Até à etapa V usa-se áudio de teste.

**Teste de aceitação:** a 48 kHz, validar 480 000 amostras por canal em 10 s e um desvio máximo de um fotograma. Repetir com a voz da fase 25.

- [ ] A fazer. Depende das revisões de ativos (fase 05) e da voz local (fase 25, bloqueada pela decisão sobre o TTS).

## 4. Teste de integração entre Studios

1. Usar a imagem `a1` na primeira cena e no banner.
2. Criar uma nova revisão da imagem e verificar que os dois documentos continuam a referir a anterior.
3. Atualizar apenas o banner e repetir a exportação. O vídeo deve manter a referência original.
4. Repetir com outro cliente e verificar que o Core recusa o acesso.
5. Em caso de regressão, desativar o módulo e reabrir a última cópia compatível.

**Estado:** os 5 passos estão provados contra a base de dados real em `tests/integration/studio-persistence.integration.test.ts` (19/12), com revisões reais de ativos (`AssetRevision`) e a verificação de acesso pela conta. A prova só ao nível dos contratos continua em `studio-contracts.test.ts`.

## 5. Riscos

- **Memória:** os modelos de vídeo locais (LTX-Video, Wan 2.2) e o modelo de texto não cabem juntos em 16 GB. Num Mac de 32 GB é preciso descarregar um antes de carregar o outro. O CS-A4 tem de medir isto, não presumir.
- **Licenças:** cada modelo de vídeo tem de passar pelo catálogo com licença verificada (fase 03), como os modelos de texto. Os pesos do ComfyUI ainda não passam pelo catálogo.
- **Duas tabelas de tarefas:** enquanto `GenerationJob` e `VideoRender` não convergirem no contrato `Job`, o cancelamento e a idempotência têm duas implementações.
