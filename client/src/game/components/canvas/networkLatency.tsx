import { useEffect, useState } from 'react'
import { socket } from '~/services/socket'

interface Sample { ping:number|null; transport:string }

export default function NetworkLatency(){
  const [sample,setSample]=useState<Sample>({ping:null,transport:'offline'})
  useEffect(()=>{
    let active=true
    let generation=0
    function disconnected(){
      generation++
      if(active)setSample({ping:null,transport:'offline'})
    }
    function measure(){
      if(!socket.connected){disconnected();return}
      const id=++generation
      const start=performance.now()
      // A sonda não deve ocupar a fila de bombas e habilidades.
      socket.timeout(2000).volatile.emit('net_probe',(err:Error|null)=>{
        if(!active||id!==generation||!socket.connected)return
        setSample({ping:err?null:Math.round(performance.now()-start),
          transport:socket.io.engine?.transport?.name??'desconhecido'})
      })
    }
    const timer=window.setInterval(measure,5000)
    socket.on('connect',measure)
    socket.on('disconnect',disconnected)
    measure()
    return ()=>{
      active=false
      window.clearInterval(timer)
      socket.off('connect',measure)
      socket.off('disconnect',disconnected)
    }
  },[])
  const transport=sample.transport==='websocket'?'WebSocket':
    sample.transport==='polling'?'Polling':
    sample.transport==='offline'?'desconectado':'desconhecido'
  return <span className="ranking-network"
    title="RTT de aplicação cliente-servidor via Socket.IO; não é o atraso direto entre jogadores.">
    PING {sample.ping??'--'} ms · {transport}
  </span>
}
