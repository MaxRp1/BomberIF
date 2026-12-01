import { useEffect,useRef,useState } from 'react'
import type { KeyboardEvent } from 'react'
import styled from 'styled-components'
import type { MapChoice } from '#/mapSelection'
import { emitLobbyMapPreview } from '~/services/socket'
import { pixelFont,retroButton,retroPanel } from '~/site/theme/retro'

const choices: {stage:MapChoice;title:string;description:string}[]=[
  {stage:null,title:'ALEATÓRIO',description:'O servidor sorteia um dos três mapas com chances iguais.'},
  {stage:1,title:'LABORATÓRIO',description:'Power-ups podem sofrer mutações: buff ou vírus.'},
  {stage:0,title:'CAMPO',description:'Desvie das bolas e sobreviva à prorrogação.'},
  {stage:2,title:'REFEITÓRIO',description:'Cuidado com os pisos sujos que reduzem a velocidade.'}
]
const Overlay=styled.div`
  position:fixed;inset:0;z-index:130;overflow:auto;
  /* O Container do lobby usa pointer-events:none para liberar o cenário. */
  pointer-events:auto;
  background:#10151e;color:#ffe7b8;isolation:isolate;
  display:flex;flex-direction:column;justify-content:space-between;
  box-sizing:border-box;padding:clamp(12px,3vw,32px);
`
const Scene=styled.div<{ $random:boolean }>`
  position:fixed;inset:0;z-index:-2;display:grid;pointer-events:none;
  grid-template-columns:${p=>p.$random?'repeat(3,minmax(0,1fr))':'1fr'};
  background:#10151e;
  >div{min-width:0;min-height:0;overflow:hidden;}
  canvas{display:block;width:100%;height:100%;object-fit:cover;image-rendering:pixelated;min-width:0;min-height:0;}
`
const Shade=styled.div`
  position:fixed;inset:0;z-index:-1;pointer-events:none;
  background:linear-gradient(to bottom,rgba(12,13,22,.89),rgba(12,13,22,.12) 33%,rgba(12,13,22,.09) 48%,rgba(12,13,22,.96) 100%);
`
const Head=styled.header`
  text-align:center;
  h2{font:clamp(15px,3.6vw,28px)/1.6 ${pixelFont};text-shadow:3px 3px #20111b;margin:0;}
  p{font:bold 12px/1.5 Arial,sans-serif;margin:6px 0;color:#ffdb93;}
`
const Dock=styled.section`
  ${retroPanel}
  width:min(840px,100%);margin:clamp(36px,12vh,140px) auto 0;box-sizing:border-box;
  padding:clamp(10px,2vw,18px);text-align:center;
  h3{font:clamp(10px,2vw,16px)/1.7 ${pixelFont};margin:0 0 4px;color:#ffd48b;}
  p{font:600 13px/1.4 Arial,sans-serif;margin:0 0 12px;}
  @media(max-height:420px){margin-top:20px;padding:8px;}
`
const Options=styled.div`
  display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;
  @media(max-width:560px){grid-template-columns:repeat(2,minmax(0,1fr));}
`
const Option=styled.button<{ $selected:boolean }>`
  ${retroButton}
  --px-face:${p=>p.$selected?'#f4bf65':'#506379'};
  --px-top:${p=>p.$selected?'#fff0bb':'#8196a6'};
  --px-side:#34434f;--px-base:#27212b;--px-ink:${p=>p.$selected?'#321d21':'#ffe7b8'};
  --px-hover:#e6a75a;
  padding:9px 3px;min-width:0;font-size:clamp(7px,1.3vw,10px);
  outline:${p=>p.$selected?'2px solid #ffefaa':'none'};outline-offset:2px;
  canvas{display:block;width:100%;height:58px;object-fit:contain;image-rendering:pixelated;margin-bottom:5px;}
  @media(max-height:420px){canvas{height:32px;}padding:4px;}
  &&:disabled{opacity:${p=>p.$selected?1:.62};}
`
const Actions=styled.div`
  display:flex;justify-content:center;flex-wrap:wrap;gap:14px;margin-top:15px;
  button{${retroButton} padding:8px 16px;font-size:9px;}
  @media(max-height:420px){margin-top:9px;}
`
function ArenaImage({stage}:{stage:number}){
  const canvas=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const ctx=canvas.current?.getContext('2d')
    if(!ctx)return
    const img=new Image()
    img.onload=()=>{
      ctx.imageSmoothingEnabled=false
      ctx.clearRect(0,0,240,224)
      ctx.drawImage(img,0,0,240,224,0,0,240,224)
    }
    img.src=`${process.env.PUBLIC_URL}/sprites/stages/${stage}.png`
    return ()=>{img.onload=null}
  },[stage])
  return <canvas ref={canvas} width={240} height={224} aria-hidden="true"/>
}
interface Props {
  stage:MapChoice
  isHost:boolean
  hostName:string
  onConfirm:(stage:MapChoice)=>void
  onBack:()=>void
}
export default function MapSelect({stage,isHost,hostName,onConfirm,onBack}:Props){
  const [focus,setFocus]=useState<MapChoice>(stage)
  const last=useRef<MapChoice>(stage)
  const selected=isHost?focus:stage
  // A instância é recriada quando o ADM muda. Não sobrescrever foco local
  // com ecos atrasados de movimentos anteriores do mouse.
  const overlayRef=useRef<HTMLDivElement>(null)
  useEffect(()=>{overlayRef.current?.focus()},[])
  const current=choices.find(c=>c.stage===selected)??choices[0]
  const choose=(next:MapChoice)=>{
    if(!isHost||last.current===next)return
    last.current=next
    setFocus(next)
    emitLobbyMapPreview(next)
  }
  return <Overlay ref={overlayRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Seleção de mapa"
    onKeyDown={(e:KeyboardEvent<HTMLDivElement>)=>{
      if(e.key==='Escape'){e.preventDefault();onBack();return}
      if(e.key==='Tab'){
        const buttons=Array.from(overlayRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')??[])
        if(buttons.length&&(document.activeElement===overlayRef.current||(!e.shiftKey&&document.activeElement===buttons[buttons.length-1])||(e.shiftKey&&document.activeElement===buttons[0]))){
          e.preventDefault();(e.shiftKey?buttons[buttons.length-1]:buttons[0]).focus()
        }
        return
      }
      if(!isHost||!['ArrowLeft','ArrowRight'].includes(e.key))return
      e.preventDefault()
      const i=choices.findIndex(c=>c.stage===selected)
      choose(choices[(i+(e.key==='ArrowRight'?1:choices.length-1))%choices.length].stage)
    }}>
    <Scene $random={selected===null}>
      {[0,1,2].map(s=><div key={s} style={{display:selected===null||s===selected?'block':'none'}}><ArenaImage stage={s}/></div>)}
    </Scene>
    <Shade/>
    <Head>
      <h2>SELEÇÃO DE MAPA</h2>
      <p>{isHost?'VOCÊ É O ADM · ESCOLHA A ARENA':`ADM: ${hostName} · AGUARDANDO ESCOLHA`}</p>
    </Head>
    <Dock>
      <h3>{current.title}</h3><p>{current.description}</p>
      <Options aria-label="Mapas disponíveis">
        {choices.map(c=><Option key={c.stage??'random'} type="button" $selected={c.stage===selected}
          aria-pressed={c.stage===selected} disabled={!isHost}
          onMouseEnter={()=>choose(c.stage)} onFocus={()=>choose(c.stage)} onClick={()=>choose(c.stage)}>
          {c.stage===null?<span style={{display:'block',fontSize:28,lineHeight:'58px'}}>?</span>:<ArenaImage stage={c.stage}/>}
          {c.title}
        </Option>)}
      </Options>
      <Actions>
        <button type="button" onClick={onBack}>VOLTAR</button>
        {isHost&&<button type="button" onClick={()=>onConfirm(selected)}>CONFIRMAR MAPA</button>}
      </Actions>
      {!isHost&&<p role="status" style={{margin:'14px 0 0'}}>A prévia acompanha a escolha do ADM em tempo real.</p>}
    </Dock>
  </Overlay>
}
