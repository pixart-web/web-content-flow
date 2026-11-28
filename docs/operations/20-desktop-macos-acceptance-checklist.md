# Checklist de aceitação — app desktop macOS

**Data:** 2026-11-28 · **Para:** a v0.1.0 interna e as versões seguintes · **Base:** `main` em `30711e0`
**Quem executa:** uma pessoa, num Mac real com a app instalada a partir do `.dmg`. Não pode ser automatizado, porque o Porta-chaves, o Gatekeeper e o Touch ID pedem confirmação humana, e porque os ganchos de teste do E2E estão desligados na app empacotada.

Esta checklist cobre o que o CI e o E2E não cobrem ([52](../technical/52-desktop-runtime.md), "Ainda não coberto"): a app empacotada e instalada, o Porta-chaves real, a rede física desligada, a IA local com Ollama, fechar a app a meio de um job e atualizar de uma versão para a seguinte.

## Como usar

- Para cada linha, escreve **PASS**, **FAIL** ou **N/A** na coluna Resultado, e a evidência (captura, linha do log, comando). Um FAIL numa linha **P0** bloqueia a release. Um FAIL numa linha **P1** fica registado como limitação conhecida nas notas da release.
- **Máquina:** indica o modelo, a RAM, a versão do macOS e o espaço livre. A máquina de referência é o Mac M4 com 32 GB (perfil Standard). Se houver um Mac com 16 GB, repete as secções A–F e H nele (perfil Essential).
- **Log da app:** `~/Library/Application Support/Web Content Flow/logs/desktop.log`.
- **Dados:** `~/Library/Application Support/Web Content Flow/` (`data/`, `backups/`, `secrets.bin`, `settings.json`).
- **Antes de começar:** se já existir uma instalação de teste, move a pasta de dados para outro sítio (não apagues) para o teste partir do zero. Não mexas no serviço Ollama nem em `~/.ollama`, que são partilhados com o KIKO.

## A. Pacote e instalação

| ID | P | Passo | Esperado | Resultado / evidência |
|---|---|---|---|---|
| A1 | P0 | Descarregar o `.dmg` e o `SHA256SUMS.txt` do rascunho da release e correr `shasum -a 256 -c SHA256SUMS.txt --ignore-missing` | `OK` para o `.dmg` | |
| A2 | P0 | Abrir o `.dmg` | Monta e mostra "Web Content Flow" e o atalho para Aplicações | |
| A3 | P0 | Arrastar para Aplicações | Copia sem erros, cerca de 464 MB | |
| A4 | P0 | Abrir a app pela 1.ª vez | O macOS bloqueia ("não foi possível verificar…"). É o esperado sem Developer ID | |
| A5 | P0 | Definições do Sistema → Privacidade e Segurança → "Abrir mesmo assim" e confirmar | A app abre. Nas aberturas seguintes já não pergunta | |
| A6 | P1 | Acerca de / `Info.plist` | Versão igual à da tag (por exemplo 0.1.0) | |

## B. Primeiro arranque

| ID | P | Passo | Esperado | Resultado / evidência |
|---|---|---|---|---|
| B1 | P0 | Esperar pelo arranque | Aparece "Starting Web Content Flow…" e depois o ecrã "Set up this computer", em menos de 60 s | |
| B2 | P0 | Pedido do Porta-chaves | Se o macOS pedir acesso a "Web Content Flow Safe Storage", escolher "Permitir sempre". A app continua | |
| B3 | P0 | Criar o perfil de dono (nome, email local, password) | Entra no onboarding. Não pede email real nem ligação à internet | |
| B4 | P0 | Bloco **This computer** | Mostra onde ficam os dados e o estado da IA local (pronta, abaixo de 16 GB, ou "Set up local AI") | |
| B5 | P0 | Criar o primeiro projeto com brief | O projeto é criado e começa a geração do Brand Profile (mock, se não houver modelo ativo) | |
| B6 | P1 | Logótipo e tema | O logótipo aparece e o tema Studio está ativo, com o botão para o claro | |

## C. Base de dados

| ID | P | Passo | Esperado | Resultado / evidência |
|---|---|---|---|---|
| C1 | P0 | `ls ~/Library/Application\ Support/Web\ Content\ Flow/data/PG_VERSION` | Existe, com `16` | |
| C2 | P0 | `lsof -nP -iTCP -sTCP:LISTEN \| grep -i postgres` | O PostgreSQL da app escuta só em `127.0.0.1` | |
| C3 | P0 | Log: linhas de migrations | No 1.º arranque são aplicadas todas. Não há erros | |
| C4 | P0 | `ls -l …/secrets.bin` | Existe com permissões `-rw-------`, e o conteúdo não é legível (cifrado) | |
| C5 | P1 | Settings → Workspace → exportar o pacote de workspace | Gera o ficheiro, que se abre como arquivo válido | |

## D. Worker e jobs

| ID | P | Passo | Esperado | Resultado / evidência |
|---|---|---|---|---|
| D1 | P0 | Gerar o Brand Profile e a copy de base | Os jobs passam de "queued" a "completed". O conteúdo aparece na Library | |
| D2 | P0 | Gerar um item em cada módulo: Website, Social, Ads, Video, Copy, Calendar (são as 7 skills incorporadas, com o Brand Profile) | Os 7 completam e cada versão fica guardada | |
| D3 | P1 | Regenerar uma secção num módulo | Cria uma versão nova e a anterior continua acessível | |
| D4 | P1 | Log: worker e manutenção | Arrancaram e a manutenção correu no arranque | |

## E. Modelos Ollama (IA local)

Pré-requisito: o Ollama está instalado (é partilhado com o KIKO; não o reinstales nem pares o serviço).

| ID | P | Passo | Esperado | Resultado / evidência |
|---|---|---|---|---|
| E1 | P0 | Settings → Local AI | Mostra o hardware, o perfil (Standard num Mac com 32 GB), o Ollama "running" e a versão, e o catálogo com licença e tamanho | |
| E2 | P0 | `gemma4:12b-it-qat` já está instalado | Aparece como "installed" e o digest confere. Não volta a descarregar | |
| E3 | P0 | Avaliar o modelo no próprio computador | Termina com "approved" e mostra a duração | |
| E4 | P0 | Ativar | `settings.json` regista a ativação. As gerações novas ficam com provider `LOCAL` e o modelo na provenance | |
| E5 | P0 | Gerar um Brand Profile com IA local | Completa. O texto não é o mock e não inventa atributos que não estejam no brief (revisão humana) | |
| E6 | P1 | Modelos `rejected` (ministral, phi4-mini, granite4) | Não são oferecidos | |
| E7 | P1 | Num Mac com 16 GB | Perfil Essential. A app explica que não há modelo aprovado e fica em mock | |
| E8 | P1 | Settings → Local AI → modelo de conhecimento `bge-m3` | Instalado e ativo | |

## F. Skills e conhecimento por cliente

| ID | P | Passo | Esperado | Resultado / evidência |
|---|---|---|---|---|
| F1 | P0 | Projeto → Knowledge → adicionar um documento do cliente | É indexado pelo worker (bge-m3) e fica pesquisável só nesse projeto | |
| F2 | P1 | Criar um segundo projeto e pesquisar o mesmo termo | O documento do primeiro projeto não aparece (isolamento) | |
| F3 | P1 | Gerar copy com conhecimento | As alegações não suportadas aparecem marcadas no editor (B5) | |

## G. Funcionamento offline

| ID | P | Passo | Esperado | Resultado / evidência |
|---|---|---|---|---|
| G1 | P0 | Desligar o Wi-Fi e o cabo, fechar e abrir a app | Arranca e mostra os projetos | |
| G2 | P0 | Gerar conteúdo com IA local, sem rede | Completa | |
| G3 | P0 | Exportar, abrir a Library e regenerar | Funciona | |
| G4 | P1 | Settings → Updates → "Check for updates" sem rede | "Could not reach GitHub…", sem erro nem bloqueio | |
| G5 | P1 | Little Snitch ou `nettop -p <pid>` durante G2 (opcional) | Nenhuma ligação fora de `127.0.0.1` | |

## H. Reinício e persistência

| ID | P | Passo | Esperado | Resultado / evidência |
|---|---|---|---|---|
| H1 | P0 | Fechar a app (⌘Q) com os jobs terminados | Fecha em menos de 10 s. Não fica nenhum `postgres` órfão (`pgrep -fl "Web Content Flow"`) | |
| H2 | P0 | Abrir de novo | A sessão ou o login levam aos mesmos projetos e conteúdos. Não há migrations novas nem pedido do Porta-chaves | |
| H3 | P0 | Fechar a meio de um job longo (Calendar com IA local) | Fecha (drain até 90 s). Ao reabrir, o job completa ou fica "failed" com uma mensagem, sem ficar preso em "running" | |
| H4 | P0 | Reiniciar o Mac e abrir a app | Arranca. Os dados e o modelo ativo mantêm-se | |
| H5 | P1 | Forçar o fecho (Monitor de Atividade → Forçar saída) e abrir | Recupera: para o postgres órfão e arranca | |
| H6 | P1 | Terminar sessão → "Forgot password?" → repor a password do dono | Pede Touch ID ou a password do macOS. A password nova funciona | |

## I. Atualizações

| ID | P | Passo | Esperado | Resultado / evidência |
|---|---|---|---|---|
| I1 | P0 | Help → Check for Updates… (com rede, antes de publicar) | "No version has been published yet" ou "is the latest version" | |
| I2 | P1 | Settings → Updates | A versão instalada é igual à da tag | |

## J. Atualização de versão (só a partir da 2.ª release)

| ID | P | Passo | Esperado | Resultado / evidência |
|---|---|---|---|---|
| J1 | P0 | Com a versão N instalada e com dados, instalar a N+1 por cima | Instala. A app abre (o Gatekeeper volta a pedir "Abrir mesmo assim") | |
| J2 | P0 | Snapshot pré-migração | Existe `backups/<data>-pre-migration/` quando há migrations novas | |
| J3 | P0 | Dados | Os projetos e conteúdos da versão N estão todos lá | |
| J4 | P1 | Porta-chaves | Regista se o macOS pede acesso a "Safe Storage" depois de atualizar (assinatura ad-hoc diferente). Se pedir, "Permitir sempre" resolve, e isso fica nas notas | |

## K. Desinstalação

| ID | P | Passo | Esperado | Resultado / evidência |
|---|---|---|---|---|
| K1 | P1 | Fechar e mover a app para o Lixo | Os dados ficam em `~/Library/Application Support/Web Content Flow/` (documentado). Os modelos ficam em `~/.ollama` | |

## Registo da execução

| Campo | Valor |
|---|---|
| Versão e checksum testados | |
| Máquina (modelo, RAM, macOS) | |
| Data e quem executou | |
| P0 com FAIL | |
| P1 com FAIL (limitações conhecidas) | |
| Decisão | GO / NO-GO |
