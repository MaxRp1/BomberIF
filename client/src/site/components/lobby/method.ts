import type { MapChoice } from '#/mapSelection'
import { ERRORS } from '#/errors'
import { errorHandler } from '~/services/errorHandler'
import { emitJoinRoom } from '~/services/socket'

export function joinRoom (stage:MapChoice=null) {
  if (document.readyState === 'complete') {
    // Preencher Sala foi retirado do lobby por enquanto; iniciar apenas o grupo atual.
    emitJoinRoom({fillRoom:false,stage})
  }
  else {
    errorHandler(ERRORS.PAGE_LOADING)
  }
}