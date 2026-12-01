# BomberIF

🎮 Projeto original desenvolvido por Vinícius Nogueira Proença  
🚀 Atualmente mantido e expandido por Roniery Rodrigues Mota

[**Jogar BomberIF**](https://maxrp1.github.io/BomberIF/)

## Sobre o projeto

BomberIF é um jogo multiplayer online baseado em navegador, inspirado no clássico Bomberman e sucessor do BomberTADS. Com gráficos 2D em pixel art, até quatro jogadores competem utilizando bombas, obstáculos, habilidades e power-ups. A temática é o ambiente acadêmico do IFNMG — Campus Januária, com personagens e cenários inspirados na instituição.

Este repositório é um fork do projeto original de Vinícius Nogueira Proença, que recebe continuidade, novas funcionalidades e manutenção.

## Funcionalidades

- 12 personagens com habilidades exclusivas, seis ativas e seis passivas.
- Três arenas: Campo (Chuva de Bolas, Bola Perdida e Prorrogação), Laboratório (mutações de oito power-ups: 50% normal, 25% buff e 25% vírus) e Refeitório (pisos lentos).
- Introduções explicativas do Campo e do Laboratório.
- Lobby com seleção de personagens, confirmação coletiva de Pronto e seleção de mapas pelo ADM; opção Aleatório.
- Reação em cadeia de bombas, ranking de vitórias e tela de resultado sincronizada.
- Interface retrô, controles por teclado e gamepad, correções de sincronização, retorno ao lobby e desconexões.

## Arquitetura e hospedagem

| Componente | Tecnologia / ambiente |
| --- | --- |
| Frontend | React, TypeScript, CRACO, Canvas 2D, Styled Components e Redux; GitHub Pages (branch client) |
| Backend | Node.js, Express, Socket.IO, TypeScript e esbuild |
| Infraestrutura de produção | Fly.io, região São Paulo (gru), uma máquina compartilhada de 512 MB |
| Código compartilhado | shared/ — DTOs, constantes e regras comuns |

A configuração padrão do frontend de produção utiliza `https://bomberif-maxrp1.fly.dev`. O desenvolvimento local continua utilizando `https://localhost:4000`. A variável `REACT_APP_SERVER_URL` permite escolher outro backend em tempo de build/dev. A integração do código não publica automaticamente o frontend; ver o guia de deploy para publicar na branch client.

## Como rodar localmente

Pré-requisitos: Node.js (22 utilizado no container), Yarn Classic, Git e mkcert. O desenvolvimento local utiliza HTTPS.

```bash
git clone https://github.com/MaxRp1/BomberIF.git
cd BomberIF
```

Instale e configure o mkcert, execute `mkcert -install` e gere certificados para localhost, 127.0.0.1 e, se necessário, o IP da rede local. Em Linux, salve como `~/.ssl/cert.pem` e `~/.ssl/key.pem`:

```bash
mkdir -p ~/.ssl
mkcert -cert-file ~/.ssl/cert.pem -key-file ~/.ssl/key.pem localhost 127.0.0.1
```

Backend (terminal 1, a partir da raiz):

```bash
cd server
yarn install
yarn dev
```

Frontend (terminal 2, a partir da raiz):

```bash
cd client
yarn install
yarn dev
```

Acesse https://localhost:3000/BomberIF/. O backend local escuta na porta 4000.

Para testar apenas o cliente contra o backend remoto, sem iniciar o servidor local:

```bash
cd client
REACT_APP_SERVER_URL=https://bomberif-maxrp1.fly.dev yarn dev
```

## Build, testes e publicação

O servidor possui scripts de regressão no `server/package.json`, incluindo ranking, lobby, cadeia de bombas, personagens, mutações e eventos ambientais.

```bash
cd server
yarn typecheck
yarn build
cd ../client
yarn build
```

Para publicar o backend, execute `fly deploy --remote-only --ha=false -a bomberif-maxrp1` na raiz do repositório, com flyctl autenticado e autorização. O frontend é compilado e publicado separadamente na branch client. Consulte o guia abaixo para evitar force-push, verificar o endpoint e realizar rollback.

## Documentação

- [Documentação técnica atualizada](doc/doc_bomberIF_novo_atualizado.md)
- [Guia de deploy Fly.io e publicação do frontend](doc/deploy_flyio.md)
- [Documentação histórica](doc/doc_bomberIF_completo_recuperado.md)

## Créditos

**Criação original:** Vinícius Nogueira Proença — desenvolvedor brasileiro (profissional.viniciusproenca@gmail.com).

**Continuidade e desenvolvimento atual:** Roniery Rodrigues Mota — manutenção e continuidade deste fork, novas funcionalidades, correções, recursos visuais e documentação técnica.

**BomberIF — Exploda, sobreviva e escape do jubilamento!**
