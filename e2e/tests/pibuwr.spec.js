const { test, expect, character, start, sprite } = require('./players')

test('Pibuwr prepara uma onda, revela e coleta Função Linear em dois navegadores', async ({ players }) => {
  const guitarist = await players('Pibuwr')
  const guest = await players('Bruna', guitarist.code)
  const group = [guitarist, guest]
  await character(guitarist.page, 'Pibuwr')
  await character(guest.page, 'Mamedes')
  await start(group)
  for (const { page } of group) await expect.poll(() => sprite(page, 'chars/12.png')).toBe(true)

  // Apenas controles normais. A origem permanece na primeira casa do corredor.
  await guitarist.page.keyboard.press('d')
  await guitarist.page.keyboard.press('Space')
  for (const { page, events } of group) {
    await expect.poll(() => events.find(e => e.name === 'pibuwr_prepare')?.data)
      .toMatchObject({ p: 0, s: 'R', origin: [0, 0], capacity: 1, reach: 2, windupMs: 500 })
    await expect.poll(() => events.find(e => e.name === 'pibuwr_release')?.data)
      .toMatchObject({ p: 0, cancelled: false })
    await expect.poll(() => events.filter(e => e.name === 'pibuwr_step').map(e => e.data.a))
      .toEqual([[0, 1], [0, 2]])
    await expect.poll(() => sprite(page, 'bonus/', 48, 16)).toBe(true)
    expect(events.filter(e => e.name === 'pb')).toEqual([])
  }

  // A segunda casa contém a Função Linear do mapa determinístico (semente 1).
  await guitarist.page.keyboard.down('d')
  try {
    await expect.poll(() => guitarist.events.filter(e => e.name === 'nb').length).toBe(1)
  } finally { await guitarist.page.keyboard.up('d') }
  const pickup = guitarist.events.find(e => e.name === 'nb')
  expect(pickup.data).toMatchObject({ a: [0, 2], b: 2, p: 0 })
  for (const { page, events } of group) {
    await expect.poll(() => sprite(page, 'bonus/', 48, 16)).toBe(false)
    expect(events.filter(e => e.name === 'nb')).toEqual([pickup])
  }
  // Esperar uma recarga completa, então confirmar o alcance no servidor.
  await guitarist.page.waitForTimeout(3100)
  await guitarist.page.keyboard.press('Space')
  for (const { events } of group) {
    await expect.poll(() => events.filter(e => e.name === 'pibuwr_prepare').length).toBe(2)
    expect(events.filter(e => e.name === 'pibuwr_prepare')[1].data).toMatchObject({ reach: 3, capacity: 1 })
    expect(events.filter(e => e.name === 'pb')).toEqual([])
  }
})
