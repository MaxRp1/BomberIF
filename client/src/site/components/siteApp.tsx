import '~/index.css'
import { COMBAT_VERSION_ERROR } from '#/combat'
import { toast } from 'react-toastify'
import { useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useSearchParams } from 'react-router-dom'
import { LobbyDTO, LobbyWinsUpdateDTO, UserDTO } from '#/dto'
import useBoot from '~/hooks/useBoot'
import { CallFactory } from '~/services/call'
import { errorHandler } from '~/services/errorHandler'
import { EVENTS } from '~/services/events'
import randomuser from '~/services/randomuser'
import { emitChangeLobby, emitCreateLobby, emitSetUser, socket } from '~/services/socket'
import { updateLobby, updateLobbyWins } from '~/store/lobby/actions'
import { OptionsDTO } from '~/store/options/reducer'
import { saveOptions } from '~/store/options/thunk'
import { setUserNick } from '~/store/user/actions'
import { saveUser } from '~/store/user/thunk'

interface SiteAppProps {
  children : JSX.Element
}

export default function SiteApp ({ children } : SiteAppProps) {

  const dispatch = useDispatch()
  const booting = useBoot(dispatch)
  const [searchParams] = useSearchParams()
  const lobby = useSelector<any,LobbyDTO|null>(state => state.lobby)
  const options = useSelector<any,OptionsDTO>(state => state.options)
  const user = useSelector<any,UserDTO>(state => state.user)
  const [call] = useState(CallFactory())

  async function initCall () {
    if (call.initiated()) return
    await call.init()
    if (lobby!.players.length > 1) await call.createOffer()
  }

  async function offerCall () {
    if (!call.initiated() || !lobby || lobby.players.length < 2) return
    await call.createOffer()
  }

  function handleLobby () {
    if (lobby) return
    const lobbyParam = searchParams.get('lobby')
    if (lobbyParam) {
      emitChangeLobby(lobbyParam)
    }
    else {
      emitCreateLobby()
    }
  }

  useEffect(() => {
    if (booting || user.nick) return
    randomuser().then(randomnick => {
      dispatch(setUserNick(randomnick))
    })
  }, [booting, user])

  useEffect(() => {
    if (booting || !user) return
    for (const key in user) {
      // @ts-ignore
      if (!user[key]) return
    }
    emitSetUser(user)
    saveUser()
  }, [user])

  useEffect(() => {
    if (booting || !options) return
    saveOptions()
  }, [options])

  useEffect(() => {
    window.addEventListener('load', handleLobby)
    return () => {
      window.removeEventListener('load', handleLobby)
    }
  }, [lobby])

  useEffect(() => {
    if (booting) return
    window.addEventListener(EVENTS.OFFER_CALL, offerCall)
    socket.on('disconnected', call.close)
    socket.on('call_offer', call.onCallOffer)
    socket.on('call_answer', call.onCallAnswer)
    socket.on('ice_candidate', call.onIceCandidate)
    if (options.call && lobby) initCall()
    else                       call.closeAll()
    return () => {
      window.removeEventListener(EVENTS.OFFER_CALL, offerCall)
      socket.off('disconnected', call.close)
      socket.off('call_offer', call.onCallOffer)
      socket.off('call_answer', call.onCallAnswer)
      socket.off('ice_candidate', call.onIceCandidate)
    }
  }, [booting, lobby, options])

  useEffect(() => {
    // Handlers com referência estável para que o cleanup realmente remova listeners.
    function onUpdateLobby (dto: LobbyDTO) {
      dispatch(updateLobby(dto))
    }

    function onLobbyWinsUpdate (dto: LobbyWinsUpdateDTO) {
      dispatch(updateLobbyWins(dto))
    }

    socket.on('error', errorHandler)
    socket.on('update_lobby', onUpdateLobby)
    socket.on('lobby_wins_update', onLobbyWinsUpdate)

    return () => {
      socket.off('error', errorHandler)
      socket.off('update_lobby', onUpdateLobby)
      socket.off('lobby_wins_update', onLobbyWinsUpdate)
    }
  }, [dispatch])

  useEffect(()=>{
    let disconnected=false
    function onDisconnect(){
      disconnected=true
      toast.warn('Conexão perdida. A partida não pode ser retomada; reconectando ao lobby.')
    }
    function onConnect(){
      // Nova sessão Socket.IO não possui o estado da rodada abandonada.
      // Recarregar a URL do lobby é intencional: não tentar aplicar deltas antigos.
      if(disconnected)window.location.reload()
    }
    function onConnectError(error:Error){
      if(error.message===COMBAT_VERSION_ERROR)toast.error('Versão incompatível com o servidor. Atualize a página.',{autoClose:false,toastId:COMBAT_VERSION_ERROR})
    }
    socket.on('disconnect',onDisconnect)
    socket.on('connect',onConnect)
    socket.on('connect_error',onConnectError)
    return ()=>{socket.off('disconnect',onDisconnect);socket.off('connect',onConnect);socket.off('connect_error',onConnectError)}
  },[])

  return children

}