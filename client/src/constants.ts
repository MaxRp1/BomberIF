export const ONDEV = process.env.NODE_ENV !== 'production'

export const BASENAME = '/BomberIF'

export const PAGES = {
  HOME: '/',
  ABOUT: '/about',
  HELP: '/help'
}

// Override opcional em tempo de build/dev para testes e rollback de infraestrutura.
export const SERVER_URL = process.env.REACT_APP_SERVER_URL || (ONDEV
  ? 'https://localhost:4000'
  : 'https://bomberif-maxrp1.fly.dev')
