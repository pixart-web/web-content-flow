# 58 — Video Studio: render de clips com ComfyUI e MiniMax H3

**Data:** 2026-12-01 · **Estado:** implementado (ramo `feat/video-studio`), testado com um ComfyUI simulado e clientes simulados. **Não testado** com um ComfyUI real nem com a API real da MiniMax.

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
  - LTX-Video com os nós LTXV do ComfyUI.
  - Precisa de `ltx-video-2b-v0.9.5.safetensors` e de `t5xxl_fp16.safetensors` nas pastas de modelos do ComfyUI.
  - **Não foi verificado num ComfyUI real.** Os nomes dos nós e dos ficheiros têm de ser confirmados quando o ComfyUI for instalado.
- **MiniMax:**
  - A chave fica cifrada na base de dados com AES-256-GCM. A chave de cifra deriva do `AUTH_SECRET` por HKDF, e na app desktop o `AUTH_SECRET` está protegido pelo Keychain.
  - Ao gravar, a app faz uma chamada sem custo para confirmar que a chave é aceite.

## Dados

Migration aditiva `20261201090000_video_renders`, com duas tabelas:

- `VideoRender`: provider, modelo, prompt, parâmetros, estado, id da tarefa no provider, ficheiro, custo estimado.
- `UserIntegration`: configuração e segredo cifrado por fornecedor.

## Limites e próximos passos

- **Hardware:** o vídeo local precisa de um Mac com 32 GB ou mais. Não corre ao mesmo tempo que um modelo de texto grande num Mac de 16 GB.
- **Funcionalidades em falta:**
  - juntar os clips num vídeo final (FFmpeg) e queimar as legendas;
  - locução (TTS local);
  - image-to-video com o primeiro frame;
  - H3 reference-to-video.
- **Instalação do ComfyUI e dos modelos:** são downloads de vários GB e precisam da aprovação do dono, com a origem, o tamanho e a licença de cada um. O ComfyUI é GPL-3.0 e é usado como serviço externo, não embutido. As licenças dos modelos de vídeo variam: confirmar cada uma (LTX-Video, Wan) antes de as usar comercialmente.
- **Pesos abertos do MiniMax H3:** foram anunciados a 2026-07-31 e ainda não estavam publicados. Quando forem, podem correr no ComfyUI.
