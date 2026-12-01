# 58 — Video Studio: render de clips com ComfyUI e MiniMax H3

**Data:** 2026-12-01 · **Estado:** implementado (ramo `feat/video-studio`). **ComfyUI: testado com renders reais** (Wan 2.2 TI2V 5B, Apple M4 / 32 GB). **MiniMax: testado só com clientes simulados**, porque ainda não há chave.

## O que faz

Num guião de vídeo (Video script), numa shot list ou num brief de produção, o painel **Render video clips** transforma cada cena num prompt visual e gera um clip de 4 a 15 segundos.

- **Prompt:** junta a direção visual da cena, a descrição do plano e a ação, mais o `reusableImagePrompt` do Brand Profile como estilo. O texto falado e o texto no ecrã ficam no guião, para a edição.
- **ComfyUI (local, grátis):** a app envia o workflow para `POST /prompt`, consulta `/history/{id}` a cada 5 s e descarrega o ficheiro por `/view`. Nada sai do computador.
- **MiniMax H3 (cloud, opcional, pago):**
  - Usa `POST https://api.minimax.io/v2/video_generation`, com o modelo `MiniMax-H3`, `-Highspeed` ou `-Lite`, a resolução, a duração, o formato e `generate_audio`.
  - A app consulta `GET /v2/query/video_generation/{task_id}` e descarrega `task.content.url`, um URL temporário.
  - Antes de cada render mostra o custo estimado (tabela oficial de 2026-12-01, em dólares por segundo) e exige uma confirmação explícita. Sem chave, a opção fica desativada.
- **Ficheiros:**
  - Ficam em `MEDIA_DIR/renders/<projeto>/<render>.<ext>`. Na app desktop, `MEDIA_DIR` é a pasta `media/` dos dados da app.
  - O player usa a rota `/app/media/renders/:id`, só para o dono e com suporte a Range. Há botão de download e de apagar.
- **Retoma:** um render que fica em curso depois de um reinício é retomado ao abrir o guião. O limite é de 45 minutos por render.

## Configuração (Definições → Vídeo)

- **ComfyUI:**
  - Endereço, por omissão `http://127.0.0.1:8188`.
  - Workflow em formato API (Workflow → Export (API) no ComfyUI). Os marcadores `{{prompt}}`, `{{negative_prompt}}`, `{{seed}}`, `{{width}}`, `{{height}}`, `{{frames}}` e `{{fps}}` são preenchidos em cada clip. Sem `{{prompt}}`, o prompt vai para o nó CLIPTextEncode positivo.
- **Workflow inicial:**
  - O predefinido é o **Wan 2.2 TI2V 5B** (Apache-2.0), verificado no ComfyUI real.
  - O LTX-Video 2B (Open RAIL-M) fica como alternativa, mas **não foi verificado num ComfyUI real**.
- **MiniMax:**
  - A chave fica cifrada na base de dados com AES-256-GCM. A chave de cifra deriva do `AUTH_SECRET` por HKDF, e na app desktop o `AUTH_SECRET` está protegido pelo Keychain.
  - Ao gravar, a app faz uma chamada sem custo para confirmar que a chave é aceite.

## Dados

Migration aditiva `20261201090000_video_renders`, com duas tabelas:

- `VideoRender`: provider, modelo, prompt, parâmetros, estado, id da tarefa no provider, ficheiro, custo estimado.
- `UserIntegration`: configuração e segredo cifrado por fornecedor.

## Medições reais (2026-12-01, Apple M4 / 32 GB, ComfyUI 0.46.0, torch 2.15, MPS)

| Render | Resolução | Frames | Passos | Tempo por passo | Total |
|---|---|---|---|---|---|
| Teste de validação | 480×480 | 17 | 10 | ~7 s | 2 min 22 s |
| **Draft** (predefinido) | 352×608 | 97 (4 s) | 12 | ~44 s | **11 min 36 s** |
| Standard | 512×896 | 97 (4 s) | 20 | ~127 s | **47 min** (a descodificação VAE, no fim, demora vários minutos) |

- O workflow Wan 2.2 foi validado contra os esquemas de nós do ComfyUI 0.46: `UNETLoader`, `CLIPLoader` com o tipo `wan`, `Wan22ImageToVideoLatent`, `KSampler` com `uni_pc`, `CreateVideo` e `SaveVideo` em mp4/h264. O codec vai na chave pontuada `format.codec`, que é como o ComfyUI 0.46 lê os combos dinâmicos.
- O primeiro render Standard esgotou o antigo limite de 45 minutos, que contava desde a criação. Daí vieram três correções:
  - o limite passa a contar desde o arranque, com 4 h no ComfyUI e 1 h na MiniMax;
  - o botão **Check again** recupera um render que o fornecedor acabou mais tarde (confirmado: recuperou o clip de 4 s em 512×896);
  - o modo **Draft** passa a ser o predefinido.
- Durante o Standard, a memória livre ficou quase a zero, porque o Wan 2.2 (cerca de 9 GB) e o Ollama partilham os 32 GB. Não convém gerar texto e vídeo ao mesmo tempo.

## Instalação feita neste Mac (com a aprovação do dono)

- ComfyUI v0.46.0, do GitHub oficial (GPL-3.0), em `/Users/tiago/Claude/ComfyUI`, com um venv Python 3.12 e torch 2.15. Arranca com `.venv/bin/python main.py --listen 127.0.0.1 --port 8188`.
- Modelos de Comfy-Org/Wan_2.2_ComfyUI_Repackaged, todos Apache-2.0, num total de 18,1 GB:
  - `wan2.2_ti2v_5B_fp16.safetensors` (10,0 GB);
  - `umt5_xxl_fp8_e4m3fn_scaled.safetensors` (6,7 GB);
  - `wan2.2_vae.safetensors` (1,4 GB).
- O tamanho de cada ficheiro bate certo com o publicado.

## Limites e próximos passos

- **Hardware:** o vídeo local precisa de um Mac com 32 GB ou mais. Não corre ao mesmo tempo que um modelo de texto grande num Mac de 16 GB.
- **Funcionalidades em falta:**
  - juntar os clips num vídeo final (FFmpeg) e queimar as legendas;
  - locução (TTS local);
  - image-to-video com o primeiro frame;
  - H3 reference-to-video.
- **Instalação do ComfyUI e dos modelos:** são downloads de vários GB e precisam da aprovação do dono, com a origem, o tamanho e a licença de cada um. O ComfyUI é GPL-3.0 e é usado como serviço externo, não embutido. As licenças dos modelos de vídeo variam: confirmar cada uma (LTX-Video, Wan) antes de as usar comercialmente.
- **Pesos abertos do MiniMax H3:** foram anunciados a 2026-07-31 e ainda não estavam publicados. Quando forem, podem correr no ComfyUI.
