# Fly.io — ambiente de teste do BomberIF

## Pré-requisitos
- Conta e plano/custos conferidos no painel Fly.io.
- flyctl autenticado localmente. Não compartilhar token.
- Executar comandos na raiz do repositório, pois server depende de shared.

## Publicação inicial
```bash
fly auth login
fly apps create bomberif-maxrp1
fly deploy --remote-only --ha=false -a bomberif-maxrp1
fly status -a bomberif-maxrp1
fly machine list -a bomberif-maxrp1
curl -fsS https://bomberif-maxrp1.fly.dev/players/count
```
O nome é uma sugestão, não uma reserva. Se indisponível, criar outro e usar -a com ele em todos os comandos. Não criar banco, volume, IP dedicado nem segunda máquina. Confirmar exatamente uma máquina em gru, 512 MB. Se necessário, fly scale count 1 -a NOME. O build remoto dispensa Docker local. Opcionalmente testar com docker build -t bomberif-server . e docker run --rm -p 4000:4000 bomberif-server. Não usar yarn dev dentro do container (modo dev requer certificados locais). HTTPS termina no Fly Proxy.

## Teste do frontend sem mudar produção
```bash
cd client
REACT_APP_SERVER_URL=https://bomberif-maxrp1.fly.dev yarn dev
```
Use o hostname efetivamente criado. Todos os participantes precisam conectar ao mesmo backend. A configuração padrão do GitHub Pages ainda aponta para Render. Não publicar build de produção com override até validar o novo serviço. Após validação, decidir mudança de endpoint e deploy do cliente em etapa separada.

## Custos e limitações
Uma máquina compartilhada, 512 MB, sempre ligada, sem banco/volume. A franquia mensal de US$ 5 depende do plano e não é teto de gastos; conferir preços regionais e uso em Billing. O estado do jogo reside em RAM: não escalar horizontalmente e evitar deploy durante partidas. O Dockerfile executa typecheck e build; não há lockfile versionado atualmente, portanto instalação pode variar. Build real, handshake Socket.IO, partida coletiva e custos ainda pendentes. Render preservado.
