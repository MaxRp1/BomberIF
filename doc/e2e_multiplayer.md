# Testes E2E multiplayer

## Execução

Em Linux com Node 22, Yarn Classic 1.22.22 e a porta 3000 livre, execute na raiz do checkout:

```sh
yarn --cwd server install --frozen-lockfile
yarn --cwd client install --frozen-lockfile
npm ci --prefix e2e
cd e2e
npx playwright install --with-deps chromium
npm run build:client
npm test
```

O comando de build grava em `e2e/.build`. Recompile depois de mudanças em client ou shared. Para repetir, use `npm test -- --repeat-each=3`. Para inspecionar uma falha, use `npx playwright show-report` ou `npx playwright show-trace caminho/do/trace.zip`. Em uma máquina com Chromium já instalado, `E2E_CHROMIUM_PATH` seleciona o executável local. No CI o Playwright instala sua revisão correspondente.

## Etapas e critérios de regressão

| Etapa | Entrada | Evidência |
| --- | --- | --- |
| Lobby | Quatro perfis entram pelo convite. Três confirmam, o quarto confirma e volta. O ADM sai. | Contagem em todas as telas, bloqueio até o último pronto, cancelamento coletivo e promoção apenas do segundo jogador. |
| Rodada | O ADM escolhe o Refeitório. | A prévia acompanha a seleção nos convidados. Cada navegador monta o Canvas e recebe as confirmações de carregamento. |
| Bomba e habilidade | O primeiro jogador coloca uma bomba. Rian usa E em outro navegador. | Quatro canvases desenham a bomba. O servidor confirma o mesmo ID no Garbage Collector e o desenho desaparece em cada arena. |
| Movimento e coleta | Frank anda para a direita, coloca uma bomba junto ao bloco e coleta a Função Linear revelada. | O outro navegador desenha o deslocamento. Ambos veem o item, a vida extra, a mesma confirmação de coleta e o desaparecimento do sprite. |

| Pibuwr | Seleciona o guitarrista, toca para a direita, coleta a Função Linear e ataca após a recarga. | Dois navegadores recebem preparação, liberação e passos, veem o mesmo bônus desaparecer, confirmam raio 3 e não recebem criação de bomba. |

| Léo | Ativa Guia Anônima, coloca bomba ou espera expirar. | Próprio navegador desenha alpha 0,35; adversário não desenha o sprite; retorno antes de PB e cooldown bloqueado; expiração natural. |

Cada jogador tem processo Chromium, contexto, armazenamento e conexão próprios. O teste preenche as preferências normais de nick, voz e tela cheia antes da navegação. Os testes usam controles reais do lobby e teclado. A instrumentação no navegador observa os comandos de desenho do Canvas e os frames WebSocket recebidos. A suíte pressupõe upgrade para WebSocket nos testes de partida. Não mede RTT nem valida todos os transportes, personagens ou mapas.

O cenário de carregamento retém o áudio da arena de um convidado até observar apenas um ready. O botão de habilidade do anfitrião deve permanecer desabilitado e só deve habilitar após a liberação do recurso. Um terceiro navegador continua sozinho em outra sala.

## Isolamento e diagnóstico

O Playwright inicia um processo Node exclusivamente em 127.0.0.1:3000 e recusa reutilizar um serviço em execução. O processo serve o bundle estático, a rota real de contagem e os listeners reais de Socket.IO. Apenas o lançador em e2e substitui a aleatoriedade durante a chamada síncrona da fábrica de rodada e a restaura em finally. Com dois personagens escolhidos, semente 1 e Refeitório, o bloco [0,2] contém o bônus 2. Se a geração mudar, confira primeiro esse contrato. A revisão do protocolo ou da arte também pode exigir atualização das sondas. Os módulos de produção não importam a suíte.

O workflow E2E mantém as regressões existentes em seu fluxo próprio. O novo job usa permissões de leitura e guarda o HTML do relatório e os traces por jogador em falhas por sete dias. Compare o primeiro navegador divergente, a ordem dos eventos e os desenhos antes de classificar uma falha como defeito de gameplay.

## Regressão do combate autoritativo v1 (PR #33)

Os cenários usam o mesmo servidor Socket.IO e a mesma compilação do cliente que o fluxo de produção. Além do lobby, coleta, Rian e Frank, observam os lotes numerados em até quatro navegadores, isolamento de salas, Distorção, Guia Anônima, eliminação confirmada e resultado idêntico. Um handshake WebSocket direto de versão 0 deve receber COMBAT_PROTOCOL_MISMATCH. Não há endpoints ou controles de teste expostos na produção. Os cenários novos de eliminação e handshake dependem da confirmação do CI.
