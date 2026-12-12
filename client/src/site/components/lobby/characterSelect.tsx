import { LEO_SPRITE_ID,characterSpritePath } from '#/leo'
import { PIBUWR_SPRITE_ID } from '#/pibuwr'
import { ADRIANO_SPRITE_ID } from '#/adrianoCache'
import { RIAN_SPRITE_ID } from '#/rian'
import { FLEX_SPRITE_ID } from '#/flex'
import { ADRIANA_SPRITE_ID } from '#/adriana'
import { useEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { SPRITES } from '#/constants'
import { PLAYER_D } from '~/game/animations/player'
import { emitSelectCharacter } from '~/services/socket'
import {
  SelectionBackdrop, SelectionPanel, SelectionHeading, CharacterGrid,
  CharacterCard, CharacterPortrait, SelectionDetails, SelectionActions,
  CloseSelectButton, SelectionActionButton
} from './characterSelectStyle'

const LABELS: Record<number, { name: string; ability: string }> = {
  [LEO_SPRITE_ID]: {name:'Léo',ability:'Guia Anônima: invisível por até 10s. Colocar, pegar ou arremessar bomba ou sofrer stun revela. Recarga de 30s após o fim (E / LB / L1).'},
  [PIBUWR_SPRITE_ID]: { name:'Pibuwr', ability:'Distorção: Espaço prepara um acorde por 0,5s e libera uma onda letal direcional. Cada carga retorna em 3s. Bomba Extra aumenta cargas, Função Linear aumenta alcance; Troca de Dados não tem efeito.' },
  [ADRIANA_SPRITE_ID]: { name: 'Adriana', ability: 'Rotação de Base: durante 8 segundos, as bombas colocadas explodem nas diagonais. Depois, recarga de 15 segundos (E / LB / L1).' },
  5: { name: 'Victor', ability: 'Rock de Garagem (passiva): cada bomba tem um tempo de detonação aleatório: 1,5s, 2s, 3s, 4s ou 4,5s. Nem Victor sabe qual foi sorteado.' },
  [RIAN_SPRITE_ID]: { name: 'Rian', ability: 'Garbage Collector: elimina instantaneamente todas as bombas armadas da arena, sem explosões; recarga de 25 segundos (E / LB / L1).' },
  [ADRIANO_SPRITE_ID]: { name: 'Adriano', ability: 'Cache Compartilhado (passiva): copia automaticamente os power-ups positivos coletados por TODOS os jogadores da sala, inclusive buffs do Laboratório. Sem recarga e sem copiar vírus.' },
  [FLEX_SPRITE_ID]: { name: 'Flex', ability: 'Editar Terreno: remove um bloco destrutível ou cria um bloco na casa vazia à frente. Recarga de 15 segundos (E / LB / L1).' },
  6: { name: 'Joselice', ability: 'Recurso Deferido: remove todas as penalidades ativas, inclusive atordoamento, com recarga de 15 segundos (E / LB / L1).' },
  0: { name: 'Valkenedy', ability: 'Backtracking: retorna à posição de 3 segundos atrás, até 4 casas, com recarga de 20 segundos (E / LB / L1). Não desfaz bombas ou itens.' },
  4: { name: 'Arthur', ability: 'Cola de Prova: revela discretamente os power-ups escondidos em blocos próximos (até 2 casas), sem mostrar se a mutação é boa ou ruim.' },
  2: { name: 'Proença', ability: 'Explosão acelerada e visão do alcance das bombas.' },
  8: { name: 'Mamedes', ability: 'Projétil que atordoa outro jogador por 2 segundos.' },
  10: { name: 'Frank', ability: 'Sobrevive à primeira explosão fatal da rodada.' },
  11: { name: 'Ino', ability: 'Corre mais rápido e ignora pisos lentos do refeitório.' }
}

export function characterName(sprite: number|null): string {
  if (sprite === null) return 'Aleatório'
  return LABELS[sprite]?.name ?? `Personagem ${sprite + 1}`
}

function characterAbility(sprite: number|null): string {
  if (sprite === null) return 'Um dos personagens disponíveis será sorteado pelo servidor quando a partida começar.'
  return LABELS[sprite]?.ability ?? 'Personagem padrão, com movimentação, bombas e power-ups.'
}

// Dado desenhado em pixels para o modo Aleatório (sem emoji suavizado).
export function PixelDice({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24"
      shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <rect x="2" y="2" width="20" height="20" fill="#fff0cb" />
      <rect x="2" y="2" width="20" height="3" fill="#fff9dc" />
      <rect x="2" y="19" width="20" height="3" fill="#a46648" />
      <rect x="2" y="2" width="3" height="20" fill="#e9c393" />
      <rect x="19" y="2" width="3" height="20" fill="#a66a50" />
      <rect x="7" y="7" width="4" height="4" fill="#9c2932" />
      <rect x="13" y="13" width="4" height="4" fill="#9c2932" />
    </svg>
  )
}

// Mostra o frame frontal autêntico do sprite, sem desenhar outro personagem.
export function SpritePortrait({ sprite }: { sprite: number }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const sheet = new Image()
    sheet.onload = () => {
      context.imageSmoothingEnabled = false
      context.clearRect(0, 0, 17, 27)
      context.drawImage(
        sheet,
        PLAYER_D.FRAME_WIDTH,
        PLAYER_D.ROW * PLAYER_D.FRAME_HEIGHT,
        PLAYER_D.FRAME_WIDTH,
        PLAYER_D.FRAME_HEIGHT,
        0, 0, 17, 27
      )
    }
    sheet.src = (process.env.PUBLIC_URL??'')+characterSpritePath(sprite)
    return () => { sheet.onload = null }
  }, [sprite])

  return <CharacterPortrait ref={ref} width={17} height={27} role="img" aria-label={characterName(sprite)} />
}

interface CharacterSelectProps {
  selected: number|null
  ready: boolean
  onClose: () => void
}

export default function CharacterSelect({ selected, ready, onClose }: CharacterSelectProps) {
  const [draft, setDraft] = useState<number|null>(selected)

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [onClose])

  function confirm() {
    if (draft !== selected) emitSelectCharacter({ sprite: draft })
    onClose()
  }

  return (
    <SelectionBackdrop role="presentation" onMouseDown={(event: MouseEvent<HTMLDivElement>) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <SelectionPanel role="dialog" aria-modal="true" aria-labelledby="choose-character-title">
        <SelectionHeading>
          <div>
            <small>BOMBERIF · ELENCO</small>
            <h2 id="choose-character-title">ESCOLHER PERSONAGEM</h2>
          </div>
          <CloseSelectButton type="button" onClick={onClose} aria-label="Fechar seleção">×</CloseSelectButton>
        </SelectionHeading>

        <CharacterGrid>
          <CharacterCard
            type="button"
            $selected={draft === null}
            onClick={() => setDraft(null)}
            aria-pressed={draft === null}
          >
            <span className="random" aria-hidden="true"><PixelDice size={36} /></span>
            <span>Aleatório</span>
          </CharacterCard>

          {Array.from({ length: SPRITES }, (_, sprite) => (
            <CharacterCard
              key={sprite}
              type="button"
              $selected={draft === sprite}
              onClick={() => setDraft(sprite)}
              aria-pressed={draft === sprite}
            >
              <SpritePortrait sprite={sprite} />
              <span title={characterName(sprite)}>{characterName(sprite)}</span>
            </CharacterCard>
          ))}
        </CharacterGrid>

        <SelectionDetails>
          <strong>{characterName(draft)}</strong>
          <p>{characterAbility(draft)}</p>
          {ready && draft !== selected && <small>Ao trocar de personagem, você precisará marcar Pronto novamente.</small>}
        </SelectionDetails>

        <SelectionActions>
          <SelectionActionButton type="button" onClick={onClose}>Cancelar</SelectionActionButton>
          <SelectionActionButton type="button" $primary onClick={confirm}>Confirmar escolha</SelectionActionButton>
        </SelectionActions>
      </SelectionPanel>
    </SelectionBackdrop>
  )
}
