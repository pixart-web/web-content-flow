# 64 — Video tools: ferramentas locais de vídeo

**Data:** 2026-12-21 · **Estado:** integrado em Studios › Video tools, opcional (desligado sem `VIDEO_TOOLS_DIR`) · **Fases:** 18, 22, 34, 35 · **Plano principal:** [61](61-master-execution-plan.md)

O WCF pode chamar quatro ferramentas de vídeo gratuitas e open-source. Correm neste computador como programas separados, sem conta, chave de API nem serviço pago. A app não as inclui nem as instala: lê a pasta indicada em `VIDEO_TOOLS_DIR`. Se a variável estiver vazia, a página mostra cada ferramenta como "not installed" e o resto da app funciona como antes.

## 1. O que faz cada ferramenta

| Ferramenta | Licença | Uso no WCF | Resultado |
|---|---|---|---|
| [HyperFrames](https://github.com/heygen-com/hyperframes) 0.10.58 | Apache-2.0 | Cartão de título animado a partir do brand kit (HTML e CSS para MP4) | Asset VIDEO, com a duração e o tamanho verificados |
| [AutoClip](https://github.com/zhouxiaoka/autoclip) | MIT | Shorts 9:16 a partir de um vídeo com voz: transcrição com Whisper local e escolha dos momentos com o Ollama local | Um Asset VIDEO por clip, com legendas gravadas |
| [REA Video](https://github.com/JuneYaooo/rea-video) | Apache-2.0 | Decompõe um vídeo em planos, com tipo de produção, transições e storyboard | Tabela de planos e Asset IMAGE do storyboard |
| [ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill) | MIT | Verifica um vídeo contra Shorts, Reels, TikTok, YouTube ou LinkedIn | Lista PASS/WARN/FAIL, com a correção sugerida para cada falha |

Ficaram também instalados, para uso manual e sem integração na app:

- **[Brag](https://github.com/latent-spaces/brag)** (MIT): prompts de agente que geram vídeos com HyperFrames.
- **[Lemo Opuscar](https://github.com/lemomo-ai/lemo-opuscar)**: o código é MIT, mas a documentação e os prompts são CC BY-NC, por isso **não servem para uso comercial**. Os comandos do Capsule Cinema, que são pagos, não são usados.

## 2. Repositórios excluídos

| Repositório | Motivo |
|---|---|
| OpenMontage | AGPL e depende de APIs pagas |
| video-use | Precisa de ElevenLabs, que é pago |
| video-shotcraft | Usa Remotion, que exige licença paga para empresas |
| OpenMotion | Funciona sobretudo na cloud |

## 3. Instalação

A pasta usada no desenvolvimento é `/Users/tiago/Claude/video-tools`. Tem esta estrutura, e o código procura exatamente estes caminhos (`src/server/video-tools/video-tools.ts`):

```text
video-tools/
  bin/ffmpeg, bin/ffprobe        ligações: ffmpeg com libass e drawtext, ffprobe do sistema
  hyperframes-cli/               npm i hyperframes@0.10.58 → node_modules/.bin/hyperframes
  autoclip/.venv/bin/autoclip    python 3.12, pip install -r requirements.txt e --no-deps .
  rea-video/.venv/bin/rea-video  python 3.12, pip install -e ".[ocr]" (opencv headless)
  ffmpeg-skill/scripts/check.py  python3 do sistema
  data/autoclip, data/rea-video  modelos e projetos das ferramentas
```

Pontos a ter em conta:

- **ffmpeg:** o do Homebrew não tem libass nem drawtext, e o AutoClip precisa deles para as legendas. As ferramentas usam o binário do `imageio-ffmpeg` através de `bin/ffmpeg`. O ffmpeg do sistema e o da app não mudam.
- **HyperFrames:** o Chrome headless shell fica em `~/.cache/hyperframes`. As animações usam só `@keyframes` CSS, sem GSAP nem CDN, por isso o render funciona sem rede.
- **AutoClip:**
  - Usa o modelo Whisper `small` em `data/autoclip/whisper-models`.
  - A análise usa a ligação `ollama-local` (`http://localhost:11434/v1`) com o modelo `qwen3.5:9b`.
  - Os títulos que gera vêm em chinês, que são os prompts por defeito, por isso o WCF exporta com `--no-title`.
  - Recusa vídeos com menos de 10 s ou sem som. O WCF verifica isto antes de o chamar.
- **REA Video:** os modelos (cerca de 216 MB) ficam em `data/rea-video/models`.

## 4. Privacidade e ambiente

- **Ambiente limpo:** as ferramentas recebem só `HOME`, `USER`, `LANG`, `LC_ALL`, `TMPDIR`, `TZ` e `SHELL`, mais as variáveis próprias delas. As chaves e configurações da app (`OPENAI_API_KEY`, `DATABASE_URL`, proxies, etc.) não lhes chegam. Antes desta regra, o AutoClip lia o `OPENAI_*` da app em vez da sua própria ligação ao Ollama.
- **Telemetria desligada:** `HYPERFRAMES_NO_TELEMETRY=1` e `DO_NOT_TRACK=1`. O Sentry e o PostHog do AutoClip só enviam dados quando há uma chave configurada, e não há nenhuma.
- **Skills de agente:** não foram instaladas (`HYPERFRAMES_SKIP_SKILLS=1`).
- **Erros:** quando o AutoClip responde em chinês, o WCF mostra o código do erro em inglês. O detalhe fica no log da ferramenta, em `data/autoclip/logs/cli.log`.

## 5. Onde está no código

| Peça | Ficheiro |
|---|---|
| HTML do cartão de título e validação | `src/domain/video-tools/title-card.ts` |
| Leitura do JSON das ferramentas (zod) | `src/domain/video-tools/parsers.ts` |
| Execução das ferramentas | `src/server/video-tools/video-tools.ts` |
| Assets, verificações e histórico (`ActivityEvent` `studio.video-tools`) | `src/server/studios/video-tools-studio.ts` |
| Server actions | `src/features/studios/video-tools-actions.ts` |
| Página | `src/app/app/projects/[projectId]/studios/video-tools/page.tsx` |

Não há migrations: os resultados são Assets e eventos de atividade, como nos outros estúdios.

## 6. Testes

- **Unitários:** `src/domain/video-tools/video-tools.test.ts` usa saídas reais das ferramentas, com os caminhos locais removidos (`fixtures/`).
- **Integração:** `src/server/video-tools/video-tools.test.ts` corre as ferramentas reais quando `VIDEO_TOOLS_DIR` está definido. Sem a variável, só verifica o comportamento "not set up". A CI não tem as ferramentas, por isso corre só esta segunda parte.

```bash
VIDEO_TOOLS_DIR=/Users/tiago/Claude/video-tools pnpm exec vitest run src/server/video-tools
```

## 7. Verificado em 2026-12-21

Testado na página, no projeto UrbanStride:

- **Cartão de título:** 1080×1920, 4,00 s, com as cores do brand kit. Render em cerca de 4 s.
- **AutoClip** sobre uma entrevista de 25 s em português: 1 Short 1080×1920 com legendas, em cerca de 2 min.
- **REA Video:** 4 planos nos cortes exatos (8, 16 e 24 s), voz detetada e storyboard.
- **ffmpeg-skill** sobre o cartão, para Shorts: passa. Avisa que não há legendas nem áudio.

**Em produção:** o Dockerfile tem ffmpeg e fontes, mas não estas ferramentas. Sem `VIDEO_TOOLS_DIR` ficam desligadas.
