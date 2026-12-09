# Fly.io — backend do BomberIF

## Publicação manual pelo GitHub Actions (novo fluxo)

O workflow [Publicar BomberIF](../.github/workflows/publish-bomberif.yml) valida automaticamente PRs direcionados à main (sem acesso a secrets de produção); também pode ser acionado manualmente na main, com publicação desmarcada por padrão. Merge de PR não dispara deploy. Não requer manter a VM Kali ligada.

### Configuração única

1. Gere na sua máquina autenticada um token de deploy limitado ao app, com validade de 90 dias:
   ```bash
   fly tokens create deploy -a bomberif-maxrp1 -x 2160h
   ```
   Copie a saída completa, inclusive o prefixo FlyV1 e o espaço. Nunca envie o token em chat, commit, log ou issue.
2. Em [Settings > Secrets and variables > Actions](https://github.com/MaxRp1/BomberIF/settings/secrets/actions), crie um repository secret chamado `FLY_API_TOKEN` com esse valor. Alternativamente, use um secret no ambiente github-pages. Ao expirar, gere outro e substitua o valor; revogue tokens antigos ou expostos.
3. Em [Settings > Pages](https://github.com/MaxRp1/BomberIF/settings/pages), altere Source de Deploy from a branch para GitHub Actions. Não delete a branch client. Se o ambiente github-pages restringir deploys à branch client, autorize main em Settings > Environments > github-pages. Não é necessário criar PAT nem liberar escrita global em contents. Verifique as configurações antes de iniciar uma publicação, em janela de manutenção.
4. Em [Actions](https://github.com/MaxRp1/BomberIF/actions), habilite workflows se o repositório exigir (fork). Selecione Publicar BomberIF > Run workflow > main. No primeiro teste deixe publish e confirm_idle desmarcados. O job de publicação ficará skipped; isso é normal.

### Primeira execução de validação

Em 09/12/2026, primeira execução em modo validação aprovada ([run 48300286576](https://github.com/MaxRp1/BomberIF/actions/runs/48300286576), commit f59bfa2): 23 suítes/scripts do servidor, 256 testes aprovados, zero falhas; cliente 6 suítes, 32 testes aprovados; typecheck e ambos os builds concluídos. Build frontend com avisos não bloqueantes, main.60296351.js (171,18 kB gzip), endpoint validado. Job de publicação ignorado intencionalmente. O responsável informou ter configurado secret e Pages; autenticação Fly, publicação por artefato e validação multiplayer ainda não foram exercitadas pelo pipeline.

### Primeira publicação automatizada

Em 09/12/2026, primeira publicação integral pelo workflow aprovada ([run 48301664763](https://github.com/MaxRp1/BomberIF/actions/runs/48301664763), commit `dc38f75c0cb56944e09f878151277616ec43c9a6`). Ambos os jobs concluídos com success. Servidor: 23 suítes/scripts, 256 testes aprovados; cliente: 6 suítes, 32 testes aprovados; 288 testes no total, sem falhas. Typecheck e builds aprovados; frontend com avisos não bloqueantes, bundle `main.60296351.js` (171,18 kB gzip). O job de publicação confirmou configuração Pages, secret, zero conexões antes do deploy, máquina Fly `1857951c6dd248` em started, resposta HTTP válida e publicação do artefato no Pages; a conferência do HTML público encontrou o bundle esperado. Logs entre 12:26:53 e 12:29:50 UTC (09:26:53–09:29:50 BRT, aproximadamente 2min57s entre início e fim). Nenhum comando de deploy local necessário. A validação de gameplay pós-deploy continua pendente; checagem pontual de conexões não impede novas entradas, rollback não é automático, lockfiles ainda não versionados. Logs alertam sobre depreciação do runtime Node.js 20 de algumas Actions, não sobre falha do Node.js 22 do projeto.

### Publicar após validar

Em Actions > Publicar BomberIF > Run workflow, escolha main. Marque publish e confirm_idle depois de fechar o jogo e avisar os demais jogadores. O workflow instala dependências com Yarn Classic 1.22.22 e Node 22, executa typecheck, todos os scripts test:* do servidor, build do servidor, testes e build do cliente, confirma o hostname Fly.io e empacota o frontend. O build do React usa CI=false apenas para não bloquear avisos ESLint preexistentes; erros e testes com falha bloqueiam a publicação.

O segundo job verifica a fonte do Pages, a presença do secret e se /players/count retorna 0; o endpoint conta conexões Socket.IO, inclusive lobby, não apenas partidas. Faz deploy remoto do app existente com --ha=false, verifica HTTP e só então publica o mesmo artefato de frontend validado via deploy-pages. Confere se o HTML público referencia o bundle esperado. Todos os jobs usam o commit selecionado no dispatch. As actions externas de topo estão fixadas em SHAs; não há force-push. O token de Fly só é usado no job de publicação e nunca é incluído no bundle.

### Limitações e recuperação

- A verificação de clientes é pontual, não um bloqueio de novas conexões; mantenha a janela de manutenção durante todo o processo. O estado em RAM pode ser perdido no restart. Publique ambos juntos e peça aos jogadores que recarreguem o site.
- Se testes/build falharem, nenhum deploy é iniciado. Se Fly falhar, Pages não é publicado. Se Pages falhar após Fly, pode existir um intervalo incompatível: não há rollback automático. Corrija a falha e republique o par compatível; se necessário use o release Fly anterior e o artefato/commit de frontend correspondente. Não reverter só um lado sem conferir compatibilidade.
- GitHub Actions utiliza o mecanismo de artefatos do Pages, não atualiza a branch client. O push manual nessa branch não publica enquanto a fonte for GitHub Actions. Para restaurar o fluxo legado, volte Source para Deploy from a branch > client > /(root) e confira que o artefato dessa branch corresponde ao backend ativo. Nunca use force-push como recuperação.
- A partir da integração dos lockfiles, CI exige `client/yarn.lock` e `server/yarn.lock`, instala com Yarn Classic 1.22.22 e `--frozen-lockfile`; Dockerfile copia o lockfile do servidor antes de instalar. Isso fixa a resolução de dependências JavaScript, não a imagem base Node, o SO, scripts externos ou builds byte a byte. Ao alterar package.json, execute yarn install no módulo, revise e versiona package.json + yarn.lock. Actions usam runner hospedado pelo GitHub; acompanhe limites e custos de GitHub/Fly.
- O sucesso de HTTP e do bundle não substitui um teste de partida multiplayer. Validação e primeira publicação automatizada aprovadas em 09/12/2026; ver registro acima.

Referências oficiais: https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages e https://fly.io/docs/flyctl/integrating/.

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
Uma máquina compartilhada sempre ligada, sem banco/volume. Acompanhar cobrança real no Billing; eventual franquia não é teto de gastos. O estado do jogo reside em RAM: não escalar horizontalmente sem sincronização de estado e evitar deploy durante partidas. Dockerfile executa typecheck e build do servidor, não todas as suítes nem o build do cliente. A resolução de dependências é controlada pelos lockfiles; atualizar a imagem base ou ferramentas exige validação própria. Nenhuma mudança nas regras de gameplay ou no GDD.
