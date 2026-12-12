# BomberIF

🎮 Projeto original desenvolvido por Vinícius Nogueira Proença  
🚀 Atualmente mantido e expandido por Roniery Rodrigues Mota

[**Jogar BomberIF**](https://maxrp1.github.io/BomberIF/)

## Sobre o projeto

BomberIF é um jogo multiplayer online baseado em navegador, inspirado no clássico Bomberman e sucessor do BomberTADS. Com gráficos 2D em pixel art, até quatro jogadores competem utilizando bombas, obstáculos, habilidades e power-ups. A temática é o ambiente acadêmico do IFNMG — Campus Januária, com personagens e cenários inspirados na instituição.

Este repositório é um fork do projeto original de Vinícius Nogueira Proença, que recebe continuidade, novas funcionalidades e manutenção.

## Funcionalidades

- 14 personagens jogáveis nesta branch experimental: os 12 anteriores, Pibuwr (sprite 12) e Léo (sprite 13). Pibuwr, que substitui bombas por ondas sonoras direcionais. Distorção: preparação de 500 ms, propagação de uma casa a cada 100 ms, recuperação independente das cargas em 3 s; power-ups de capacidade/alcance preservados e Troca de Dados sem efeito. Aguardando validação funcional e integração. Léo (sprite 13): Guia Anônima, até 10 s de invisibilidade, 30 s de recarga após término, cancelada por bomba, carregamento/arremesso ou stun; sem invulnerabilidade.
- Três arenas: Campo (Chuva de Bolas, Bola Perdida e Prorrogação), Laboratório (mutações de oito power-ups: 50% normal, 25% buff e 25% vírus) e Refeitório (pisos lentos).
- Introduções explicativas do Campo e do Laboratório.
- Lobby com seleção de personagens, confirmação coletiva de Pronto e seleção de mapas pelo ADM; opção Aleatório.
- Reação em cadeia de bombas, ranking de vitórias e tela de resultado sincronizada.
- Interface retrô, controles por teclado e gamepad, correções de sincronização, retorno ao lobby e desconexões.
- Indicador de RTT e transporte no ranking, com sincronização de posições intermediárias em até 20 Hz (simulação local preservada).

## Arquitetura e hospedagem

| Componente | Tecnologia / ambiente |
| --- | --- |
| Frontend | React, TypeScript, CRACO, Canvas 2D, Styled Components e Redux; GitHub Pages (workflow manual; branch client legada) |
| Backend | Node.js, Express, Socket.IO, TypeScript e esbuild |
| Infraestrutura de produção | Fly.io, região São Paulo (gru), uma máquina compartilhada de 512 MB |
| Código compartilhado | shared/ — DTOs, constantes e regras comuns |

A configuração padrão do frontend de produção utiliza `https://bomberif-maxrp1.fly.dev`. O desenvolvimento local continua utilizando `https://localhost:4000`. A variável `REACT_APP_SERVER_URL` permite escolher outro backend em tempo de build/dev. A integração do código não publica automaticamente o frontend; consulte o guia de deploy para publicar pelo GitHub Actions ou recuperar o fluxo legado.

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

## Dependências reproduzíveis

Use Node.js 22 e Yarn Classic 1.22.22. Os lockfiles do cliente e do servidor são versionados separadamente. Em instalações de versões existentes, use `yarn install --frozen-lockfile` dentro de cada módulo. Para adicionar ou atualizar dependências, execute `yarn install` e revise o `package.json` e o `yarn.lock` correspondente no mesmo PR. O Docker e a CI utilizam a resolução fixada; PRs são testados automaticamente, sem deploy.

## Build, testes e publicação

O servidor possui scripts de regressão no `server/package.json`, incluindo ranking, lobby, cadeia de bombas, personagens, mutações e eventos ambientais.

```bash
cd server
yarn typecheck
yarn build
cd ../client
yarn build
```

### Publicação pelo GitHub Actions

O workflow manual [Publicar BomberIF](https://github.com/MaxRp1/BomberIF/actions/workflows/publish-bomberif.yml) valida e compila os dois componentes; o deploy coordenado é opcional e exige confirmação de manutenção. Configure primeiro o secret `FLY_API_TOKEN` e a fonte GitHub Actions em Settings > Pages conforme o guia de deploy. Merge na main não publica automaticamente. A branch client permanece como histórico e alternativa de recuperação; o novo workflow publica o artefato diretamente no Pages.

O procedimento manual com `fly deploy --remote-only --ha=false -a bomberif-maxrp1` continua disponível para o backend. Consulte o guia para publicar o par compatível e fazer rollback.

## Documentação

- [Documentação técnica atualizada](doc/doc_bomberIF_novo_atualizado.md)
- [Guia de deploy Fly.io e publicação do frontend](doc/deploy_flyio.md)
- [Documentação histórica](doc/doc_bomberIF_completo_recuperado.md)

## Créditos

**Criação original:** Vinícius Nogueira Proença — desenvolvedor brasileiro (profissional.viniciusproenca@gmail.com).

**Continuidade e desenvolvimento atual:** Roniery Rodrigues Mota — manutenção e continuidade deste fork, novas funcionalidades, correções, recursos visuais e documentação técnica.

**BomberIF — Exploda, sobreviva e escape do jubilamento!**
