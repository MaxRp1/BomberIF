// Entry point exclusivo do Playwright. O build normal usa server/src/index.ts.
const path = require('node:path')
const http = require('node:http')
const fs = require('node:fs')
const { createRequire } = require('node:module')
const fromServer = createRequire(path.resolve(__dirname, '../server/package.json'))
const project = fromServer.resolve('./tsconfig.json')
const compiler = fromServer('ts-node').register({ project, transpileOnly: true })
const paths = fromServer('tsconfig-paths')
paths.register({ baseUrl: compiler.config.options.baseUrl, paths: compiler.config.options.paths })
fromServer('./src/global')
const factory = fromServer('./src/factory')
const createRound = factory.startGameFactory
// Apenas a construção síncrona da rodada recebe a sequência fixa.
// IDs de sala, transportes, relógios e timers continuam reais.
factory.startGameFactory = (...args) => {
  let state = 1
  const original = Math.random
  try {
    Math.random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return state / 4294967296
    }
    return createRound(...args)
  } finally {
    Math.random = original
  }
}

const express = fromServer('express')
const { Server } = fromServer('socket.io')
const app = express()
const server = http.createServer(app)
const io = new Server(server, { cors: fromServer('./src/constants').CORS })
const build = path.resolve(__dirname, '.build')
const manifest = JSON.parse(fs.readFileSync(path.join(build, 'asset-manifest.json')))
const bundle = fs.readFileSync(path.join(build, manifest.files['main.js'].replace('/BomberIF/', '')), 'utf8')
if (!bundle.includes('http://127.0.0.1:3000') || bundle.includes('bomberif-maxrp1.fly.dev')) {
  throw new Error('Compile o cliente E2E com a URL de loopback.')
}
app.use('/BomberIF', express.static(build))
app.use(fromServer('./src/router').default(io))
fromServer('./src/ioListener').default(io)
server.listen(3000, '127.0.0.1')
