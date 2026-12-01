import { useEffect, useRef } from 'react'
import styled from 'styled-components'
import { LabIntroMode, labIntroDuration } from '#/labIntro'
import { fieldIntroDuration } from '#/fieldIntro'
import { FIELD_WARNING_MS, FIELD_STUN_MS, FIELD_OVERTIME_MS } from '#/field'
import { pixelFont, retroButton, retroPanel } from '~/site/theme/retro'

interface LabIntroProps {
  mode: LabIntroMode
  field?: boolean
  waiting: boolean
  onContinue: () => void
}

const Backdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: 150;
  display: grid;
  place-items: center;
  box-sizing: border-box;
  padding: 12px;
  background: rgba(11, 13, 24, .94);
  color: #faedcf;

  /* Mantém a mensagem dentro do viewport em landscape e no celular. */
  @media (max-height: 420px) { padding: 6px; }
`

const Panel = styled.section<{ $field:boolean }>`
  ${retroPanel}
  position: relative;
  width: min(100%, 580px);
  max-height: calc(100svh - 24px);
  overflow-y: auto;
  box-sizing: border-box;
  border: 4px solid ${p=>p.$field?'#e6bf65':'#4cc7af'};
  padding: clamp(13px, 3vw, 26px);
  text-align: center;
  box-shadow: inset 0 0 0 3px ${p=>p.$field?'#345c39':'#255568'}, 5px 5px 0 #10131f;
  ${p=>p.$field?'background: #1d3528;':''}

  @media (max-height: 420px) {
    max-height: calc(100svh - 12px);
    padding: 10px 15px;
  }
`

const Eyebrow = styled.p`
  margin: 0 0 10px;
  color: #79e7db;
  font: 8px/1.7 ${pixelFont};
  letter-spacing: .6px;
  @media (max-height: 420px) { margin-bottom: 3px; }
`

const Heading = styled.h2`
  margin: 0 0 12px;
  color: #ffe4a4;
  font: clamp(14px, 3vw, 23px)/1.55 ${pixelFont};
  text-shadow: 3px 3px 0 #643d44;
  @media (max-height: 420px) { margin-bottom: 6px; }
`

const Lead = styled.p`
  margin: 0 auto 16px;
  max-width: 440px;
  font: 600 14px/1.55 'Trebuchet MS', Arial, sans-serif;
  @media (max-height: 420px) { margin-bottom: 7px; font-size: 12px; }
`

const Odds = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 9px;
  margin: 0 0 14px;
  @media (max-height: 420px) { gap: 5px; margin-bottom: 7px; }
`

const Odd = styled.div<{ $kind: 'normal' | 'buff' | 'virus' }>`
  padding: 9px 4px;
  border: 2px solid ${p => p.$kind === 'normal' ? '#879ba8' : p.$kind === 'buff' ? '#e5bd68' : '#e9738e'};
  background: ${p => p.$kind === 'normal' ? '#273947' : p.$kind === 'buff' ? '#443b29' : '#492938'};
  min-width: 0;
  strong {
    display: block;
    font: 12px/1.6 ${pixelFont};
    color: #fff0c4;
  }
  span {
    display: block;
    font: bold 10px/1.6 'Trebuchet MS', Arial, sans-serif;
    letter-spacing: .4px;
    text-transform: uppercase;
  }
  @media (max-height: 420px) { padding: 4px 3px; }
  @media (max-width: 380px) { strong { font-size: 10px; } span { font-size: 9px; } }
`

const Mystery = styled.p`
  margin: 0 auto 12px;
  max-width: 470px;
  font: 12px/1.55 'Trebuchet MS', Arial, sans-serif;
  strong { color: #c7a9fa; }
  @media (max-height: 420px) { margin-bottom: 6px; font-size: 11px; }
`

const Footer = styled.p`
  margin: 12px 0 0;
  color: #b8c8c8;
  font: 10px/1.6 'Trebuchet MS', Arial, sans-serif;
  @media (max-height: 420px) { margin-top: 6px; }
`

const FieldRules = styled.div`
  display: grid;
  gap: 7px;
  text-align: left;
  margin: 0 0 12px;
  @media (max-height: 420px) { gap: 4px; margin-bottom: 6px; }
`
const FieldRule = styled.div`
  display: grid;
  grid-template-columns: 42px minmax(0,1fr);
  align-items: center;
  gap: 9px;
  border: 2px solid #54794b;
  background: #243f2e;
  padding: 7px 9px;
  strong { display: block; color: #ffe3a0; font: 8px/1.6 ${pixelFont}; }
  span { display: block; font: 12px/1.35 'Trebuchet MS', Arial, sans-serif; }
  @media (max-height: 420px) { padding: 4px 6px; span { font-size: 11px; } }
`
function FieldIcon({kind}:{kind:'rain'|'roll'|'time'}){
  return <svg aria-hidden="true" width="42" height="32" viewBox="0 0 42 32" shapeRendering="crispEdges">
    {kind==='rain' && <><rect x="11" y="21" width="20" height="10" fill="#b7433d" stroke="#ffcc75"/><rect x="16" y="25" width="10" height="3" fill="#242923"/><path d="M21 15v5" stroke="#fff0a2" strokeDasharray="2 2"/></>}
    {kind==='roll' && <><rect x="1" y="10" width="40" height="13" fill="#6d632d" stroke="#ffdc64"/><path d="M2 13h10M2 17h8M2 21h12M27 16h12l-4 -4m4 4l-4 4" stroke="#fff0a2" fill="none"/></>}
    {kind!=='time' && <g transform={kind==='rain'?'translate(21 8)':'translate(19 16)'}><path d="M-4 -6H4V-4H6V4H4V6H-4V4H-6V-4H-4Z" fill="#f6f2dc" stroke="#232923"/><rect x="-2" y="-2" width="4" height="4" fill="#333a33"/></g>}
    {kind==='time' && <><rect x="9" y="4" width="24" height="24" fill="#233329" stroke="#ffdc64" strokeWidth="2"/><path d="M21 8V16L28 20" stroke="#ffe3a0" strokeWidth="2" fill="none"/><path d="M17 1h8M21 1v3" stroke="#ffe3a0" strokeWidth="2"/></>}
  </svg>
}
function FieldBriefing({mode}:{mode:LabIntroMode}){
  const full=mode==='full'
  return <>
    <Lead>{full?'A bola também é sua adversária. Observe o chão e mantenha uma rota de fuga!':'Cuidado com as bolas e a prorrogação!'}</Lead>
    <FieldRules>
      <FieldRule><FieldIcon kind="rain"/><div><strong>CHUVA DE BOLAS</strong><span>{full?`Marcas vermelhas avisam a queda com ${FIELD_WARNING_MS/1000} s de antecedência. Saia da casa: o impacto elimina e pode detonar bombas.`.replace('1.5','1,5'):'Vermelho = saia da casa. Impacto fatal!'}</span></div></FieldRule>
      <FieldRule><FieldIcon kind="roll"/><div><strong>BOLA PERDIDA</strong><span>{full?`Corredor amarelo: a bola rasteira atordoa por ${FIELD_STUN_MS/1000} s, empurra bombas e quebra o primeiro bloco destrutível.`:'Amarelo = saia do corredor. Atordoa e empurra bombas.'}</span></div></FieldRule>
      <FieldRule><FieldIcon kind="time"/><div><strong>PRORROGAÇÃO</strong><span>{full?`Após ${FIELD_OVERTIME_MS/1000} s, os perigos ficam mais frequentes. Aos 120 s, podem ocorrer a cada 3 s.`:'Após 60 s, os perigos ficam mais frequentes.'}</span></div></FieldRule>
    </FieldRules>
  </>
}

const ContinueButton = styled.button`
  ${retroButton}
  padding: 9px 20px;
  font-size: 9px;
  @media (max-height: 420px) { padding: 6px 16px; }
`

/**
 * A primeira exibição é completa e as seguintes são resumidas.
 * A tela não inicia a rodada: apenas libera o envio do "ready" local.
 * O jogo só começa quando TODOS os participantes estiverem prontos.
 */
export default function LabIntro({mode, waiting, onContinue, field=false}:LabIntroProps) {
  const continueRef = useRef(onContinue)
  continueRef.current = onContinue

  useEffect(() => {
    if (waiting) return
    const timeout = window.setTimeout(() => continueRef.current(), (field?fieldIntroDuration(mode):labIntroDuration(mode)))
    return () => window.clearTimeout(timeout)
  }, [mode, waiting, field])

  return (
    <Backdrop>
      <Panel $field={field} role="dialog" aria-modal="true" aria-label={field?'Aviso do mapa Campo':'Aviso do mapa Laboratório'}>
        <Eyebrow>{field?'DISPLAY LAB // AVISO DE PARTIDA':'DISPLAY LAB // AVISO DE SEGURANÇA'}</Eyebrow>
        <Heading>{field?'CAMPO DE FUTEBOL':'LABORATÓRIO'}</Heading>
        {waiting ? (
          <>
            <Lead role="status">Preparando arena...</Lead>
            <Mystery>A partida começa quando todos terminarem de carregar e ler o aviso.</Mystery>
            <Footer>AGUARDANDO OS OUTROS JOGADORES</Footer>
          </>
        ) : (
          <>
            {field ? <FieldBriefing mode={mode}/> : <>
            <Lead>{mode === 'full'
              ? 'Neste mapa, oito power-ups podem sofrer mutações. O efeito pode ajudar ou atrapalhar!'
              : 'Mutações ativas: cuidado com os power-ups misteriosos!'}</Lead>
            <Odds aria-label="Probabilidades de mutação por power-up elegível">
              <Odd $kind="normal"><strong>50%</strong><span>Normal</span></Odd>
              <Odd $kind="buff"><strong>25%</strong><span>Buff</span></Odd>
              <Odd $kind="virus"><strong>25%</strong><span>Vírus</span></Odd>
            </Odds>
            <Mystery>
              <strong>Item com glitch roxo?</strong> Você só descobre se é buff ou vírus
              ao coletar. O painel à direita mostra o efeito.
            </Mystery>
            {mode === 'full' && (
              <Mystery>No Campo e no Refeitório, os power-ups continuam normais. Confira cada mutação no menu Ajuda.</Mystery>
            )}
            </>}
            <ContinueButton type="button" onClick={onContinue}>
              {mode === 'full' ? 'ENTENDI' : 'CONTINUAR'}
            </ContinueButton>
            <Footer>O AVISO AVANÇA AUTOMATICAMENTE</Footer>
          </>
        )}
      </Panel>
    </Backdrop>
  )
}
