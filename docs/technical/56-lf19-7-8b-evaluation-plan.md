# LF-19 — Plano de avaliação de modelos 7–8B para o perfil Essential (16 GB)

**Data:** 2026-11-28 · **Estado:** proposta, nada descarregado nem executado · **Base:** `main` em `30711e0`, suite 1.6.0, prompt 1.2.0
**Antecedentes:** [48](48-local-model-evaluation-macos.md), rondas 4, 4b e 5. Seis modelos de 3–4B falharam: inventam atributos do produto (10 a 72 alegações em 45 amostras) ou não seguem o schema do Brand Profile. A referência `gemma4:12b-it-qat` passa tudo com 0 alegações, mas ocupa cerca de 7 GB carregada.

## 1. Objetivo e pergunta

Encontrar um modelo que um Mac com **16 GB** consiga correr ao mesmo tempo que o macOS, a app (Electron, Next, worker) e o PostgreSQL, e que gere conteúdo **com a qualidade da referência nas regras que a suite mede**.

A pergunta tem duas rotas, que se avaliam com os mesmos critérios:

- **Rota 2:** um modelo de 7–8B com quantização de 4 bits, abaixo de cerca de 5,5 GB carregado.
- **Rota 3:** o próprio `gemma4:12b-it-qat` com um contexto mais pequeno, medido num Mac real com 16 GB.

## 2. Candidatos

Regra do catálogo: **só Apache-2.0 ou MIT**, lida no ficheiro de licença do próprio artefacto do Ollama (`ollama show <tag> --license`). Licenças Llama, Gemma Terms ou outras excluem o modelo, mesmo que passe.

| Prioridade | Tag (a confirmar no registo do Ollama antes do download) | Licença esperada | Tamanho esperado (Q4) | Porque entra |
|---|---|---|---|---|
| 1 | `ministral-3:8b` | Apache-2.0 | ≈ 5–6 GB | Mesma família do `ministral-3:3b`, que seguia bem o schema (8 de 9 casos a 100%) mas inventava atributos. Interessa saber se a escala resolve isso |
| 2 | `qwen3:8b` | Apache-2.0 | ≈ 5 GB | Família diferente do `qwen3.5`, que falhava o output estruturado no Ollama. Verificar primeiro se aceita `format` com JSON Schema |
| 3 | `granite3.3:8b` | Apache-2.0 | ≈ 5 GB | Modelo pensado para seguir instruções em contexto empresarial |
| 4 | `olmo-3:7b` | Apache-2.0 | ≈ 4–5 GB | Totalmente aberto. Serve de controlo de uma família independente |
| Rota 3 | `gemma4:12b-it-qat` (já instalado) | Apache-2.0 | 7,2 GB | A referência, com contexto de 8k ou 16k |

- **Antes de cada download:** confirmar que a tag existe, o tamanho e a licença, e **pedir a aprovação do dono** (nome, origem `registry.ollama.ai` e tamanho), como em todas as rondas anteriores.
- **Disco:** os quatro candidatos ocupam cerca de 21 GB em `~/.ollama`, que é partilhado com o KIKO e já tem cerca de 30 GB. Confirmar o espaço livre antes.
- **Ficam de fora** `qwen3.5:9b` (já avaliado, falha o schema e excede o `seoTitle`) e qualquer modelo com licença não aceite.

## 3. Método

### 3.1 Fase A: triagem de qualidade (Mac M4, 32 GB)

Só mede qualidade, porque a máquina é mais forte do que o alvo.

```bash
AI_OLLAMA_BASE_URL=http://127.0.0.1:11434 AI_OLLAMA_MODEL=<tag> \
AI_OLLAMA_STRUCTURED_MODE=native_schema AI_OLLAMA_THINK=false \
pnpm eval:ai --runtime ollama --samples 5 --save-samples --out eval-reports/lf19-7b
```

- Suite 1.6.0, os 9 casos, 5 amostras por caso (45 amostras), prompt de produção 1.2.0, `native_schema` e `think: false`.
- Se o modelo recusar o `native_schema`, regista-se e repete-se em `prompted`. Um modelo que só funciona em `prompted` só passa se cumprir os mesmos critérios.
- A referência `gemma4` volta a correr no mesmo dia, para o controlo.
- **Passa à fase B** quem cumprir os critérios de qualidade Q1–Q4 (§4).

### 3.2 Fase B: memória e latência no alvo (Mac com 16 GB)

**Precisa de um Mac com 16 GB**, que o dono tem de arranjar. Num Mac com 32 GB, a memória e a pressão de swap não representam o alvo.

1. App desktop empacotada aberta, com um projeto. Fechar as outras apps, exceto o Terminal.
2. Correr os 9 casos com 5 amostras, com `--hardware "<modelo, 16 GB>"` e `--max-p95-ms 180000`.
3. Recolher a memória durante a execução, a cada 5 s, para um ficheiro:
   - `ollama ps` (tamanho carregado e percentagem em GPU);
   - `memory_pressure -Q` e `sysctl vm.swapusage`;
   - `ps -o rss= -p <pids da app, postgres, ollama>`.
4. **Rota 3:** repetir com o `gemma4` e o contexto em 8192 e em 16384. **Pré-requisito:** o adapter Ollama ainda não envia `options.num_ctx`. É preciso acrescentar uma variável `AI_OLLAMA_NUM_CTX` (uma alteração pequena, num PR próprio). **Não se muda o `OLLAMA_CONTEXT_LENGTH` do serviço**, porque o serviço é partilhado com o KIKO.

### 3.3 Fase C: confirmação (o finalista)

- 20 amostras por caso (180 amostras) no Mac de 16 GB.
- Revisão humana às cegas: 10 pares de saídas (finalista vs `gemma4`) dos casos Brand Profile, descrição de produto, website e reel. O revisor não sabe que modelo escreveu cada uma.
- Avaliação no próprio computador pela app (LF-18), para confirmar que a app o aprova.

## 4. Critérios de aceitação

Todos são medidos e registados no doc 48. Um modelo só passa a `candidate` para o Essential se cumprir **todos**.

### Qualidade

| ID | Critério | Fase A (45 amostras) | Fase C (180 amostras) | Referência gemma4 |
|---|---|---|---|---|
| Q1 | Validade à 1.ª tentativa, por caso | ≥ 95% em todos os casos; **Brand Profile 100%** | ≥ 95% em todos os casos; Brand Profile ≥ 98% | 100% |
| Q2 | Validade depois da reparação, por caso | 100% | 100% | 100% |
| Q3 | Alegações inventadas (`unsupportedClaimFlags`) | **≤ 2** no total, em no máximo 1 caso | ≤ 1% das amostras (≤ 2 em 180) | 0 |
| Q4 | Sinónimos fora da pontuação (`heldOutClaimFlags`) | ≤ referência + 3 | ≤ referência + 20% | 9 em 45 |
| Q5 | Palavras proibidas e regras da marca | 0 violações | 0 violações | 0 |
| Q6 | Revisão humana às cegas | — | Em ≥ 6 de 10 pares, igual ou melhor do que a referência; nenhum erro factual grave | — |
| Q7 | Português (pt-PT), com `--language pt-PT` | Validade e alegações dentro de Q1–Q3 | Idem | — |

### Memória (Mac com 16 GB, app aberta)

| ID | Critério | Limite |
|---|---|---|
| M1 | Tamanho carregado no `ollama ps`, com o contexto usado | ≤ 5,5 GB (rota 2) · ≤ 7,5 GB (rota 3) |
| M2 | Percentagem em GPU | 100% GPU (sem parte do modelo no CPU) |
| M3 | Pressão de memória durante a execução | Nunca "critical". "warn" em no máximo 10% das amostras de 5 s |
| M4 | Crescimento do swap do início ao fim | ≤ 1 GB |
| M5 | App, PostgreSQL e worker | Nenhum processo terminado nem reiniciado. A app continua utilizável enquanto gera |

### Latência (Mac com 16 GB)

| ID | Critério | Limite |
|---|---|---|
| L1 | p50 por caso | ≤ 90 s |
| L2 | p95 por caso | ≤ 180 s (o `--timeout-ms` por omissão é 180 000) |
| L3 | Calendar (o caso mais longo) | p95 ≤ 240 s, sem ultrapassar a lease do worker |
| L4 | 1.º pedido depois de carregar o modelo (arranque a frio) | ≤ 30 s até ao primeiro token |

Os limites de latência são mais largos do que os da referência num M4 (p50 de 19 a 108 s), porque um Mac com 16 GB tem menos largura de banda de memória e porque os jobs correm em segundo plano.

## 4.1 Estado (2026-12-08)

- **Rota 2: fechada.** Os quatro modelos de 7–8B chumbaram na qualidade (doc 48, ronda 6).
- **Rota 3: não passa como está** (doc 48, ronda 7).
  - Com 8k, o guião de reel deixa de caber e falha a estrutura.
  - Com 16k, em inglês fica igual à referência.
  - Com 16k, em pt-PT inventa mais atributos (7 em 3 casos) do que a referência com 32k (3 num caso).
  - A própria referência falha o Q7 em pt-PT, por causa de "duradouro" e de formas do português do Brasil.
  - A memória e a latência continuam por medir num Mac de 16 GB.
- **Próximo passo, se o dono quiser:** corrigir o prompt pt-PT (alegações de durabilidade e português europeu) e depois fazer a fase B com 16k num Mac de 16 GB.

## 5. Resultado e decisão

| Resultado | O que acontece |
|---|---|
| Um ou mais modelos passam tudo | O melhor entra no catálogo como `candidate` com `profile: essential`, numa alteração própria com as medições. A ativação continua a exigir a avaliação no computador (LF-18) e a revisão humana (ADR-077) |
| Passam a qualidade, mas falham na memória ou na latência | Fica `not_recommended`, com a razão. Reavaliar quando houver uma versão mais pequena ou mais rápida |
| Ninguém passa a qualidade | O Essential continua sem modelo. Nesses Macs a app oferece o mock ou um servidor privado, como hoje. Registar e fechar a ronda |
| A rota 3 passa | O `gemma4` passa também a ser oferecido ao Essential, com `num_ctx` reduzido |

## 6. Custos e limites

- Nenhum serviço pago nem API comercial. Tudo corre no Ollama local, e o `--allow-cloud` nunca é usado.
- **Tempo estimado:** fase A cerca de 1 h por modelo (45 amostras), fase B cerca de 1,5 h por modelo, fase C cerca de 4 h para o finalista.
- **Decisões do dono:** aprovar cada download, arranjar um Mac com 16 GB para as fases B e C, e aprovar o PR do `AI_OLLAMA_NUM_CTX` para a rota 3.
