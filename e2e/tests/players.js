const { test: base, expect, chromium } = require('@playwright/test')
const origin = 'http://127.0.0.1:3000'

// Observação passiva do frame atual. Ações continuam exclusivamente no DOM/teclado.
function observeCanvas() {
  const proto = CanvasRenderingContext2D.prototype
  const clear = proto.clearRect
  const draw = proto.drawImage
  window.arenaFrame = []
  function arena(ctx) { return ctx.canvas.width === 240 && ctx.canvas.height === 208 }
  proto.clearRect = function (...args) {
    if (arena(this)) window.arenaFrame = []
    return clear.apply(this, args)
  }
  proto.drawImage = function (image, ...args) {
    const result = draw.call(this, image, ...args)
    if (arena(this) && image.src && args.length === 8) {
      window.arenaFrame.push({ src: image.src.split('/sprites/').pop(), x: args[4], y: args[5], alpha: this.globalAlpha })
    }
    return result
  }
}

const test = base.extend({
  players: async ({}, use, info) => {
    const browsers = []
    const sessions = []
    async function join(nick, code) {
      const browser = await chromium.launch({
        executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
        args: ['--autoplay-policy=no-user-gesture-required']
      })
      browsers.push(browser)
      const context = await browser.newContext({
        serviceWorkers: 'block',
        storageState: { cookies: [], origins: [{ origin, localStorage: [
          { name: 'user', value: JSON.stringify({ nick }) },
          { name: 'options', value: JSON.stringify({ call: false, fullScreen: false }) }
        ] }] }
      })
      await context.route(/^https?:\/\//, route =>
        new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
      await context.addInitScript(observeCanvas)
      await context.tracing.start({ screenshots: true, snapshots: true })
      const page = await context.newPage()
      const events = []
      const errors = []
      sessions.push({ context, page, nick, errors, events })
      page.on('pageerror', error => errors.push(error.message))
      page.on('websocket', ws => ws.on('framereceived', ({ payload }) => {
        if (typeof payload !== 'string' || !payload.startsWith('42[')) return
        const [name, data] = JSON.parse(payload.slice(2))
        if (['ready', 'pb', 'nb', 'rian_gc_apply', 'frank_life_used', 'pibuwr_prepare', 'pibuwr_release', 'pibuwr_step', 'pibuwr_reject', 'leo_state', 'leo_reject', 'combat_update', 'combat_wall', 'kl', 'round_result'].includes(name)) events.push({ name, data })
      }))
      await page.goto(origin + '/BomberIF/' + (code ? '?lobby=' + encodeURIComponent(code) : ''))
      const room = page.getByRole('button', { name: /Copiar código da sala/ })
      await expect(room).toBeVisible()
      const id = await room.locator('strong').innerText()
      if (code) expect(id).toBe(code)
      return { page, code: id, events }
    }
    try {
      await use(join)
      for (const session of sessions) expect(session.errors).toEqual([])
    } finally {
      try {
        for (const { context, nick, events, errors } of sessions) {
          const failed = info.status !== info.expectedStatus || errors.length > 0
          await context.tracing.stop(failed ? { path: info.outputPath(nick + '-trace.zip') } : {})
          if (failed) await info.attach(nick + '-events', {
            body: JSON.stringify({ events, errors }), contentType: 'application/json'
          })
        }
      } finally {
        await Promise.all(browsers.map(browser => browser.close()))
      }
    }
  }
})

async function character(page, name) {
  await page.getByRole('button', { name: /ESCOLHER PERSONAGEM/ }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: new RegExp(name) }).click()
  await dialog.getByRole('button', { name: 'Confirmar escolha' }).click()
}
async function selectArena(group) {
  for (const { page } of group) await page.getByRole('button', { name: /MARCAR PRONTO/ }).click()
  const host = group[0].page
  await host.getByRole('button', { name: 'REFEITÓRIO' }).click()
  for (const { page } of group.slice(1)) {
    await expect(page.getByRole('button', { name: 'REFEITÓRIO' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('button', { name: 'CONFIRMAR MAPA' })).toHaveCount(0)
  }
  await host.getByRole('button', { name: 'CONFIRMAR MAPA' }).click()
}
async function start(group) {
  await selectArena(group)
  await Promise.all(group.map(async ({ page, events }) => {
    await expect(page.locator('canvas[width="240"][height="208"]')).toBeVisible()
    await expect.poll(() => events.filter(e => e.name === 'ready').length).toBe(group.length)
  }))
}
function sprite(page, prefix, x, y) {
  return page.evaluate(([prefix, x, y]) => window.arenaFrame.some(s =>
    s.src.startsWith(prefix) && (x === null || s.x === x) && (y === null || s.y === y)
  ), [prefix, x ?? null, y ?? null])
}
module.exports = { test, expect, character, start, selectArena, sprite }
