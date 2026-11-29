# Release interna v0.1.0 — requisitos, relatório de validação e GO/NO-GO

**Data:** 2026-11-28 · **Commit de referência:** `main` em `30711e0` · **Estado:** rascunho criado a 2026-11-29 (tag `v0.1.0` em `a9d72e0`). **Nada foi publicado.** Falta a checklist de aceitação (G2).

Relacionados: [estado do projeto](../audits/current-project-status.md) · [checklist de aceitação macOS](20-desktop-macos-acceptance-checklist.md) · [desktop runtime](../technical/52-desktop-runtime.md) · [plano LF-19](../technical/56-lf19-7-8b-evaluation-plan.md)

## 1. Recomendação

**NO-GO para publicar** (decisão de 2026-11-28: a v0.1.0 nunca é publicada, é distribuída a partir do rascunho). **GO condicional para criar a tag e o rascunho**, depois do merge deste PR e com a autorização do dono. **GO para distribuir** o `.dmg` do rascunho só depois de a checklist passar.

O código está pronto: o `main` está verde nos três SO e, nesta máquina, passaram o pacote macOS, o smoke e o E2E sem rede (§3). O que falta não é código:

| # | Condição para publicar | Quem | Estado |
|---|---|---|---|
| G1 | **Decidir o canal de distribuição** (D-7). O repositório é público, por isso uma release publicada fica visível para toda a gente. "Interna" exige uma das opções da §2.4 | Dono | ✅ 2026-11-28: **opção A, distribuir a partir do rascunho** (§2.4) |
| G2 | **Correr a checklist de aceitação** (secções A–I, todos os P0) com o `.dmg` do rascunho, num Mac real | Dono ou testador | ⏳ |
| G3 | Integrar o PR desta revisão. Tira os espaços do nome do `.dmg`, sem o que o `shasum -c` falha depois do download (§2.2) | Dono (merge) | ✅ PR #77 integrado (`a9d72e0`) |
| G4 | Rever as notas da release (§2.5) | Dono | ✅ 2026-11-29: texto da §2.5 aplicado ao rascunho |

**Sequência proposta:**

1. ~~Merge do PR (G3)~~: feito a 2026-11-28 (`a9d72e0`).
2. ~~Decisão G1~~: decidida a 2026-11-28 (opção A).
3. ~~Com autorização, criar a tag `v0.1.0`~~: feito a 2026-11-29 (§3.1).
4. Checklist G2 com o `.dmg` desse rascunho.
5. Se todos os P0 passarem, distribuir o `.dmg` do rascunho a quem vai testar. **O rascunho não é publicado.**

O rascunho e a tag desfazem-se sem efeitos (`gh release delete v0.1.0 --cleanup-tag`), enquanto nada for publicado.

## 2. Requisitos da release

### 2.1 Artefactos

O workflow `desktop-release.yml` gera-os a partir da tag. A versão dos pacotes é a da tag, por isso a app reporta `0.1.0` e o `Info.plist` também.

| SO | Ficheiro | Estado do teste | Nota na release |
|---|---|---|---|
| macOS (Apple Silicon) | `web-content-flow-0.1.0-macos-arm64.dmg` (≈ 241 MB; a app instalada ≈ 464 MB) | CI e local: build, smoke, E2E. Pessoa: checklist G2 | **Edição suportada da v0.1.0** |
| Windows x64 | `web-content-flow-0.1.0-win32-x64.zip` (portátil) | Só CI (build, smoke, E2E). Nenhuma pessoa testou | **Experimental** |
| Linux x64 | `web-content-flow_0.1.0_amd64.deb` e `web-content-flow-0.1.0-linux-x64.tar.gz` | Só CI. Nenhuma pessoa testou | **Experimental** |
| Todos | `SHA256SUMS.txt` | Gerado no job `draft` | — |

**Fora:** Macs Intel (não há pacote x64), instalador NSIS e AppImage (LF-22, LF-23) e modelos de IA (a app descarrega-os à parte, com aceitação da licença).

### 2.2 Checksums

- O job `draft` corre `sha256sum *` sobre os pacotes descarregados dos três jobs e junta o `SHA256SUMS.txt` à release.
- **Problema encontrado e corrigido no PR desta revisão:**
  - O `.dmg` chamava-se `Web Content Flow-<v>-arm64.dmg`.
  - O GitHub muda o nome dos assets com espaços (os espaços passam a pontos), mas o `SHA256SUMS.txt` guardava o nome original. O `shasum -c` falharia com "No such file".
  - Agora o nome é `web-content-flow-<v>-macos-arm64.dmg`, igual ao formato do Windows e do Linux. Verificado localmente com `shasum -a 256 -c`.
- **Verificação pelo utilizador:**

  ```bash
  shasum -a 256 -c SHA256SUMS.txt --ignore-missing
  ```

- **Limite:** o checksum só prova que o ficheiro é o que está na release. Sem assinatura Developer ID, não prova quem o fez. Por isso o canal de distribuição (G1) tem de ser de confiança.

### 2.3 Limitações de assinatura

| Item | Estado na v0.1.0 | Efeito | Para resolver |
|---|---|---|---|
| Assinatura macOS | **Ad-hoc** (obrigatória em Apple Silicon). Sem Developer ID nem TeamIdentifier | O Gatekeeper rejeita (`spctl --assess` → `rejected`, verificado). No macOS 15 ou mais recente, o botão direito → Abrir já não chega: é preciso ir a Definições do Sistema → Privacidade e Segurança → "Abrir mesmo assim" | Apple Developer Program (custo anual, decisão D-8) |
| Notarização | Não | Igual ao anterior | Developer ID |
| Atualizações automáticas | Não. Há aviso a pedido (Settings → Updates, Help → Check for Updates…), e a instalação é manual por cima | O utilizador tem de descarregar cada versão | Developer ID, e depois um `electron-updater` com feed próprio |
| Porta-chaves entre versões | Cada build ad-hoc tem outra identidade de código | Ao abrir uma versão nova, o macOS pode pedir acesso a "Web Content Flow Safe Storage". "Permitir sempre" resolve. Está por verificar (checklist J4) | Developer ID (identidade estável) |
| Windows | Sem assinatura | O SmartScreen avisa ("Mais informações → Executar mesmo assim") | Certificado de assinatura de código |
| Linux | Não precisa | — | — |

### 2.4 Canal de distribuição (decisão G1 / D-7)

**Decidido pelo dono a 2026-11-28: opção A.** A v0.1.0 fica em rascunho e é distribuída a partir dele. Não se publica, o repositório continua público e a decisão D-7 sobre a visibilidade continua em aberto.

| Opção | Como | Prós | Contras |
|---|---|---|---|
| **A. Distribuir a partir do rascunho** ✅ escolhida | A release fica em rascunho. Quem tem acesso de escrita ao repositório descarrega com `gh release download v0.1.0` ou pela página do rascunho | Nada fica público. Não exige mudar o repositório | O "Check for updates" da app não vê rascunhos e continua a dizer "No version has been published yet". O mesmo acontece em cada versão interna seguinte |
| B. Tornar o repositório privado e publicar | Publicar a release depois de mudar a visibilidade | O aviso de atualizações funciona para quem tem acesso | **A app não consegue ler releases de um repositório privado sem token** (a API responde 404), por isso o aviso deixa de funcionar na prática. Também é uma decisão sobre todo o repositório, incluindo os docs |
| C. Publicar no repositório público | Publicar o rascunho | O aviso de atualizações funciona | Fica pública para qualquer pessoa, sem assinatura. Deixa de ser "interna" |

A opção A cumpre o pedido ("interna") sem tocar no repositório. O aviso de atualizações só tem efeito a partir da primeira release pública.

### 2.5 Notas da release (texto proposto para o rascunho)

O workflow escreve uma nota curta. Este texto substituiu-a no rascunho a 2026-11-29:

> **Web Content Flow 0.1.0 (interna)**
> Edição suportada: macOS em Apple Silicon (M1 ou mais recente), macOS 13+. Windows e Linux são experimentais.
> **Instalação no macOS:** abre o `.dmg` e arrasta a app para Aplicações. Na primeira abertura, o macOS bloqueia a app, porque ela não está assinada pela Apple. Vai a Definições do Sistema → Privacidade e Segurança → "Abrir mesmo assim". Se o macOS pedir acesso a "Web Content Flow Safe Storage", escolhe "Permitir sempre".
> **IA local:** precisa do Ollama e de 32 GB de memória para o modelo recomendado (`gemma4:12b-it-qat`, ≈ 7,2 GB). Com 16 GB, a geração fica em modo simulado.
> **Dados:** ficam só neste computador, em `~/Library/Application Support/Web Content Flow/`. Cada atualização faz um snapshot antes de migrar.
> **Verificar o download:** `shasum -a 256 -c SHA256SUMS.txt --ignore-missing`.
> **Limitações conhecidas:** sem atualizações automáticas (instala por cima), sem suporte a Macs Intel, revisão humana obrigatória do conteúdo gerado.

### 2.6 Procedimento de instalação (macOS)

1. **Pré-requisitos:** Mac com Apple Silicon e macOS 13 ou mais recente, cerca de 1 GB livre para a app, e mais cerca de 8 GB se for usar a IA local. Opcional: o Ollama.
2. Descarregar o `.dmg` e o `SHA256SUMS.txt` e verificar o checksum.
3. Abrir o `.dmg` e arrastar **Web Content Flow** para **Aplicações**.
4. Abrir a app. Quando o macOS a bloquear: Definições do Sistema → Privacidade e Segurança → **Abrir mesmo assim** → confirmar.
5. Se aparecer o pedido do Porta-chaves: **Permitir sempre**.
6. "Set up this computer": criar o perfil de dono e seguir o primeiro arranque.
7. IA local (opcional): Settings → Local AI → instalar ou arrancar o Ollama → descarregar (aceitando a licença) → avaliar → ativar.
8. **Atualizar para uma versão seguinte:** fechar a app, instalar o `.dmg` novo por cima e repetir o passo 4.
9. **Desinstalar:** mover a app para o Lixo. Os dados ficam na pasta de dados, até serem removidos à mão.

## 3. Relatório de validação (2026-11-28, `30711e0`, Mac M4 32 GB, macOS 27.2.1)

| Verificação | Resultado | Evidência |
|---|---|---|
| CI do `main` (CI, Server, Desktop nos 3 SO) | ✅ success | Runs de `30711e0` |
| `lint`, `typecheck`, `tokens:check` | ✅ | local |
| Prettier (ficheiros do Git) | ✅. O `pnpm format:check` local falhava por causa de uma cache local (`.impeccable/`); passou a ser ignorada | local; `.prettierignore` neste PR |
| Unitários | ✅ 273/273 | `pnpm test` |
| Desktop (PostgreSQL embebido real) | ✅ 9 passaram; 3 ignorados (Windows Hello e polkit, que correm no CI desses SO) | `pnpm test:desktop` |
| Segurança das migrations | ✅ 16 migrations, nenhuma destrutiva | `pnpm migrate:check` |
| Build desktop | ✅ | `pnpm build:desktop` |
| Pacote macOS | ✅ `.dmg` com 241 MB e `hdiutil verify` VALID. App arm64, macOS ≥ 13, Electron 45.4.1, `codesign --verify --deep --strict` OK (ad-hoc) | `scripts/package-macos.mjs` |
| Gatekeeper com quarentena | ⚠️ `rejected`, como esperado sem Developer ID | `spctl --assess` sobre uma cópia com `com.apple.quarantine` |
| Checksum com o nome novo | ✅ `shasum -a 256 -c` → OK | local |
| Smoke (1.º e 2.º arranque, encerramento limpo) | ✅ darwin-arm64 | `scripts/desktop-smoke.mjs` |
| E2E desktop sem rede | ✅ 1/1 (10,5 s) | `pnpm test:desktop:e2e` |
| Workflow `desktop-release.yml` | ✅ Correu pela primeira vez com a tag `v0.1.0` (2026-11-29): os 3 pacotes e o job `draft` passaram | Run 46242254232 (§3.1) |
| App empacotada instalada, com o Porta-chaves real, IA local e reinícios | ❌ Não verificado | Checklist G2 (precisa de uma pessoa) |

### 3.1 Rascunho v0.1.0 (2026-11-29)

| Verificação | Resultado |
|---|---|
| Tag | `v0.1.0`, anotada, em `a9d72e0` (merge do PR #77) |
| Workflow `desktop-release.yml` | ✅ run 46242254232: `package` macOS, Windows e Linux, e `draft` |
| Release | **Rascunho** "Web Content Flow 0.1.0", não é pré-release. `releases/latest` continua a responder 404, por isso a app não a vê e nada está público |
| Artefactos | `web-content-flow-0.1.0-macos-arm64.dmg` (238 MB), `web-content-flow-0.1.0-win32-x64.zip` (213 MB), `web-content-flow-0.1.0-linux-x64.tar.gz` (169 MB), `web-content-flow_0.1.0_amd64.deb` (131 MB), `SHA256SUMS.txt` |
| Checksums | ✅ As quatro linhas do `SHA256SUMS.txt` são iguais ao `digest` SHA-256 que o GitHub calcula para cada asset, e os nomes coincidem (sem renomeação). Verificado pela API, sem descarregar os pacotes |
| SHA-256 do `.dmg` | `352feb67d3865b991cb27f66420a6b816aaa7f764be0a7e8e5a729622bba9346` |
| Notas | Texto da §2.5 |
| Checklist de aceitação (G2) | ⏳ Por fazer, com este `.dmg` |

## 4. Riscos aceites para uma release interna

- Sem assinatura nem notarização (instruções na §2.6).
- Windows e Linux sem teste humano (marcados como experimentais).
- Perfil Essential (16 GB) sem modelo de IA aprovado (fica em mock).
- VoiceOver por testar.
- O aviso de atualizações não anuncia versões internas (opção A).

## 5. Inventário de modelos Ollama neste Mac

**Leitura apenas, nada foi apagado nem alterado.** Recolhido a 2026-11-28 com `ollama list` (Ollama 0.40.16, serviço Homebrew partilhado). `~/.ollama/models` ocupa **30 GB**. As referências foram procuradas no código e na configuração dos dois repositórios: `web-content-flow` em `30711e0`, e o KIKO (`pixart-web/Agent`) em `53370ce`, mais `~/.kiko-local/run/api.env`.

| Modelo | Tamanho | Web Content Flow | KIKO | Situação |
|---|---|---|---|---|
| `gemma4:12b-it-qat` | 7,2 GB | **Em uso.** `candidate` no catálogo (perfil Standard) e referência das avaliações | **Em uso.** `AI_LOCAL_MODEL` por omissão (`.env.example`, `docker-compose.yml`, `api.env` local) | **Partilhado, manter** |
| `bge-m3:latest` | 1,2 GB | **Em uso.** Embeddings do conhecimento por cliente (`KNOWLEDGE_EMBEDDING_MODEL`) | Não usado (pesquisa por full-text do PostgreSQL) | Manter (WCF) |
| `qwen3.5:4b` | 4,0 GB | No catálogo como `not_recommended` (oferecido no Essential com aviso) | Avaliado e não usado (falha o schema) | Referenciado pelo catálogo do WCF |
| `qwen3.5:9b` | 7,6 GB | No catálogo como `rejected` | Avaliado e não usado | Só histórico de avaliação |
| `ministral-3:3b` | 3,0 GB | `rejected` (LF-19, ronda 4) | — | Só histórico de avaliação |
| `phi4-mini:3.8b` | 2,5 GB | `rejected` (LF-19, rondas 4b e 5) | — | Só histórico de avaliação |
| `granite4:3b` | 2,1 GB | `rejected` (LF-19, rondas 4b e 5) | — | Só histórico de avaliação |
| `gemma3:4b-it-qat` | 4,0 GB | Fora do catálogo (licença Gemma). Ronda 4b | — | Só histórico de avaliação |
| `qwen3-embedding:0.6b` | 639 MB | Medido para embeddings (L6) e não adotado: o artefacto não traz o texto da licença | — | Só histórico de avaliação |
| `nomic-embed-text:latest` | 274 MB | Medido (L6) e não adotado: 0% de recuperação entre línguas | — | Só histórico de avaliação |

**Resumo:**

- Em uso: `gemma4:12b-it-qat` (os dois projetos) e `bge-m3` (WCF), que somam 8,4 GB.
- Os outros oito somam cerca de 24 GB:
  - 19,2 GB de modelos de texto rejeitados ou fora do catálogo;
  - 4,0 GB do `qwen3.5:4b`, que o catálogo ainda oferece com aviso;
  - 0,9 GB de modelos de embeddings não adotados.

  Fora o `qwen3.5:4b`, só servem para repetir avaliações.
- Remover algum deles é uma decisão do dono. Nesta revisão não foi feito nada.
- Se o plano LF-19 avançar, os candidatos de 7–8B somam cerca de 21 GB, por isso convém decidir antes o que fica.
