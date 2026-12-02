# Fly.io — backend do BomberIF

## Estado da migração (01/12/2026)
Aplicação `bomberif-maxrp1`, em São Paulo (`gru`), uma máquina shared CPU de 512 MB, porta interna 4000 e HTTPS no Fly Proxy. Deploy inicial realizado pelo responsável, máquina iniciada e health check 1/1 aprovado. GET /players/count retornou HTTP 200 e corpo 0; logs registraram requisições do frontend local. O responsável confirmou que a gameplay funciona normalmente no Fly.io. Isso não substitui a execução integral das suítes ou teste de carga de quatro jogadores.

O PR #25 passa a configurar o Fly.io como endpoint padrão de produção. A mudança só alcança os jogadores após compilar e publicar o frontend; não é necessário redeploy do backend apenas pela alteração de URL. Build de produção aprovado no Kali em 01/12/2026 (CRACO, 6,82 s, avisos não bloqueantes). O responsável confirmou a presença do hostname Fly.io em main.23c53583.js e seu source map; nenhuma referência ao hostname Render foi encontrada pelo grep no diretório build/static/js. Merge autorizado e concluído na main pelo PR #25 (7d6e0b4). Em 02/12/2026 o responsável publicou o build na branch client via push fast-forward (bd9a27f → 006a882e2ef7115945f13a82cbbdad56edf2e013). Conferência remota do asset-manifest.json e do bundle main.23c53583.js confirmou o hostname Fly.io e ausência do hostname Render no JavaScript principal. A entrega efetiva pelo GitHub Pages e o teste público de partida ainda não foram confirmados; Render permanece preservado.

## Pré-requisitos
- Conta Fly.io e custos conferidos no painel Billing; flyctl autenticado localmente (não compartilhar token).
- Executar comandos de deploy do servidor na raiz do repositório, pois server depende de shared.

## Deploy e manutenção do backend
A aplicação já existe. Para novos deploys de código do servidor, usar a branch/commit aprovado:
```bash
fly deploy --remote-only --ha=false -a bomberif-maxrp1
fly status -a bomberif-maxrp1
fly machine list -a bomberif-maxrp1
curl -fsS https://bomberif-maxrp1.fly.dev/players/count
fly logs -a bomberif-maxrp1 --no-tail
```
Para uma aplicação nova, criar outro nome disponível e atualizar fly.toml. Não criar banco, volume, IP dedicado ou segunda máquina sem revisar a arquitetura e os custos. Build remoto dispensa Docker local. Opcionalmente: `docker build -t bomberif-server .` e `docker run --rm -p 4000:4000 bomberif-server`. Não usar yarn dev dentro do container, pois o modo dev requer certificados locais.

## Frontend
- Desenvolvimento padrão: https://localhost:4000 (backend local necessário).
- Produção padrão: https://bomberif-maxrp1.fly.dev.
- Override opcional REACT_APP_SERVER_URL em tempo de build/dev, não em tempo de execução.

Teste local com backend remoto (sem iniciar servidor local):
```bash
cd client
REACT_APP_SERVER_URL=https://bomberif-maxrp1.fly.dev yarn dev
```

Para novos builds após o merge do PR #25, atualizar main, conferir ausência de overrides em ambiente e arquivos .env, e compilar o cliente. O build já validado em 01/12/2026 pode ser publicado sem recompilar: as alterações posteriores à compilação foram exclusivamente documentais.
```bash
git switch main
git pull --ff-only origin main
cd client
yarn build
```
Publicar o artefato build/ na branch client (GitHub Pages), preferindo commit fast-forward, sem force-push do script legado. A partir da raiz, após validar o build, usar um worktree temporário:

```bash
git fetch origin client
publish_dir=$(mktemp -d)
git worktree add --detach "$publish_dir" origin/client
rsync -a --delete --exclude='/.git' --exclude='/CNAME' --exclude='/.nojekyll' client/build/ "$publish_dir/"
git -C "$publish_dir" add -A
git -C "$publish_dir" diff --cached --stat
git -C "$publish_dir" commit -m "deploy: BomberIF com backend Fly.io"
git -C "$publish_dir" push origin HEAD:refs/heads/client
git worktree remove "$publish_dir"
```
Executar etapas em sequência e interromper se houver erro. O push normal rejeita alterações remotas concorrentes; nunca usar force para contornar. Não modificar a branch server nesta migração. Conferir no bundle o hostname Fly.io e verificar no navegador (DevTools > Network) requisições e Socket.IO para esse hostname. Validar lobby, partida, ranking e retorno. Todos os jogadores precisam utilizar frontend e backend compatíveis; sessões antigas podem permanecer conectadas ao Render até recarregar a página.

## Benchmark HTTP (01/12/2026)
GET /players/count, medição na VM Kali do responsável. Primeira rodada de cinco por host: Fly.io 154,66 ms e Render 356,26 ms de média total. Segunda rodada instável em ambos: Fly.io 6484,83 ms e Render 4789,42 ms; sem registro de status HTTP nessas duas rodadas. Terceiro teste alternado: Fly.io 9/10 HTTP 200, média 299,87 ms nas respostas válidas; Render 10/10, média 930,16 ms. Nas nove rodadas válidas para ambos, Render 891,33 ms, redução média de 66,36% no Fly.io, mais rápido em oito das nove. Houve um timeout DNS no Fly.io (curl 28, 5,005 s, sem conexão TCP); média de duração de todas as tentativas no Fly.io 770,41 ms. Pings externos tiveram 0% de perdas nas amostras de 30, mas picos de 201 e 441 ms. Não é medição de RTT WebSocket, teste de carga ou prova de superioridade universal. Não atribuir os picos exclusivamente à hospedagem.

## Rollback e desativação do Render
Manter o Render disponível até validar o frontend público. Confirmar que o backend anterior é compatível com a versão de frontend a publicar antes de usar o override `REACT_APP_SERVER_URL=https://bomberif-azij.onrender.com yarn build`. Se não for compatível, restaurar o par de artefatos anterior (frontend e servidor). Publicar novo build é necessário para efetivar o rollback. Não desligar o Render enquanto houver partidas, necessidade de rollback ou sem autorização do responsável.

## Custos e limitações
Uma máquina compartilhada sempre ligada, sem banco/volume. Acompanhar cobrança real no Billing; eventual franquia não é teto de gastos. O estado do jogo reside em RAM: não escalar horizontalmente sem sincronização de estado e evitar deploy durante partidas. Dockerfile executa typecheck e build do servidor, não todas as suítes nem o build do cliente. Dependências sem lockfile versionado podem variar. Nenhuma mudança nas regras de gameplay ou no GDD.
