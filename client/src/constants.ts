export const ONDEV = process.env.NODE_ENV !== 'production'

export const BASENAME = '/BomberIF'

export const PAGES = {
  HOME: '/',
  ABOUT: '/about',
  HELP: '/help'
}

// Override opcional para comparar backends sem alterar o endpoint público padrão.
export const SERVER_URL = process.env.REACT_APP_SERVER_URL || (ONDEV
  ? 'https://localhost:4000'
  : 'https://bomberif-azij.onrender.com')
