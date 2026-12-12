const { test, expect, character, start, selectArena, sprite } = require('./players')

test('quatro jogadores, cancelamento de pronto e transferência do ADM', async ({ players }) => {
  const host = await players('Gabi')
  const guests = []
  for (const nick of ['Bruna', 'Joao', 'Allana']) guests.push(await players(nick, host.code))
  const group = [host, ...guests]
  for (const { page } of group) await expect(page.getByText(/4\/4 NA SALA/)).toBeVisible()
  for (const { page } of group.slice(0, 3)) await page.getByRole('button', { name: /MARCAR PRONTO/ }).click()
  await expect(host.page.getByRole('status').filter({ hasText: 'Aguardando 1 jogador' })).toBeVisible()
  await expect(host.page.getByRole('dialog')).toHaveCount(0)
  await guests[2].page.getByRole('button', { name: /MARCAR PRONTO/ }).click()
  await guests[2].page.getByRole('button', { name: 'VOLTAR' }).click()
  for (const { page } of group) await expect(page.getByText('3/4 PRONTOS')).toBeVisible()
  await host.page.close()
  await expect(guests[0].page.getByText(/ADM DA SALA · 3\/4/)).toBeVisible()
  for (const { page } of guests.slice(1)) await expect(page.getByText(/SEU JOGADOR · 3\/4/)).toBeVisible()
})

test('quatro arenas desenham a mesma bomba e aplicam o Garbage Collector de Rian', async ({ players }) => {
  const host = await players('Gabi')
  const group = [host]
  for (const nick of ['Bruna', 'Joao', 'Allana']) group.push(await players(nick, host.code))
  await character(group[1].page, 'Rian')
  await character(host.page, 'Mamedes')
  await start(group)
  await host.page.keyboard.press('Space')
  await Promise.all(group.map(({ page }) => expect.poll(() => sprite(page, 'bombs/', 16, 16)).toBe(true)))
  await group[1].page.keyboard.press('e')
  for (const { page, events } of group) {
    await expect.poll(() => events.find(e => e.name === 'rian_gc_apply')?.data.bombIds)
      .toEqual([host.events.find(e => e.name === 'pb').data.i])
    await expect.poll(() => sprite(page, 'bombs/', 16, 16)).toBe(false)
    expect(events.filter(e=>e.name==='combat_update').flatMap(e=>e.data.canceled)).toEqual([host.events.find(e=>e.name==='pb').data.i])
  }
})

test('movimento remoto, explosão, vida de Frank e coleta única nos dois clientes', async ({ players }) => {
  const frank = await players('Gabi')
  const guest = await players('Bruna', frank.code)
  await character(frank.page, 'Frank')
  await character(guest.page, 'Mamedes')
  await start([frank, guest])
  await frank.page.keyboard.down('d')
  try {
    await expect.poll(() => guest.page.evaluate(() =>
      window.arenaFrame.find(s => s.src === 'chars/10.png')?.x ?? 0)).toBeGreaterThanOrEqual(32)
  } finally { await frank.page.keyboard.up('d') }
  await frank.page.keyboard.press('Space')
  for (const { page } of [frank, guest]) {
    await expect.poll(() => sprite(page, 'bonus/', 48, 16)).toBe(true)
  }
  await frank.page.keyboard.down('d')
  try {
    await expect.poll(() => frank.events.filter(e => e.name === 'nb').length).toBe(1)
  } finally { await frank.page.keyboard.up('d') }
  const pickup = frank.events.find(e => e.name === 'nb')
  expect(pickup.data).toMatchObject({ a: [0, 2], b: 2, p: 0 })
  for (const { page, events } of [frank, guest]) {
    await expect.poll(() => sprite(page, 'bonus/', 48, 16)).toBe(false)
    expect(events.filter(e => e.name === 'nb')).toEqual([pickup])
    expect(events.filter(e => e.name === 'frank_life_used')).toHaveLength(1)
    const blasts=events.filter(e=>e.name==='combat_update').flatMap(e=>e.data.blasts)
    expect(blasts).toHaveLength(1)
    expect(blasts[0].id).toBe(frank.events.find(e=>e.name==='pb').data.i)
    expect(events.filter(e=>e.name==='combat_update').flatMap(e=>e.data.frank)).toEqual([0])
  }
})

test('a rodada espera o último carregamento e preserva o lobby de outra sala', async ({ players }) => {
  const host = await players('Gabi')
  const guest = await players('Bruna', host.code)
  const outsider = await players('Allana')
  expect(outsider.code).not.toBe(host.code)
  await character(host.page, 'Mamedes')
  let audioRequested = false
  let release
  const gate = new Promise(resolve => { release = resolve })
  await guest.page.route('**/sound/stages/*.mp3', async route => {
    audioRequested = true
    await gate
    await route.continue()
  })
  const skill = host.page.getByRole('button', { name: 'Disparar raio de stun do Mamedes' })
  try {
    await selectArena([host, guest])
    await expect.poll(() => audioRequested).toBe(true)
    await expect.poll(() => host.events.filter(e => e.name === 'ready').length).toBe(1)
    await expect(skill).toBeDisabled()
    await expect(outsider.page.getByText(/ADM DA SALA · 1\/4/)).toBeVisible()
  } finally { release() }
  await expect(skill).toBeEnabled()
  await expect.poll(() => guest.events.filter(e => e.name === 'ready').length).toBe(2)
  expect(outsider.events).toEqual([])
})

test('quatro navegadores recebem exatamente o mesmo lote de explosão; outra sala não recebe', async ({ players }) => {
  const host=await players('Gabi')
  const group=[host]
  for(const nick of ['Bruna','Joao','Allana'])group.push(await players(nick,host.code))
  await character(host.page,'Frank')
  const outside=await players('Rival')
  await start(group)
  await host.page.keyboard.press('Space')
  for(const p of group)await expect.poll(()=>p.events.filter(e=>e.name==='combat_update').flatMap(e=>e.data.blasts).length).toBe(1)
  const result=host.events.find(e=>e.name==='combat_update'&&e.data.blasts.length)
  expect(result.data.frank).toEqual([0])
  expect(result.data.stock).toContainEqual({p:0,available:1})
  for(const p of group){
    expect(p.events.find(e=>e.name==='combat_update'&&e.data.blasts.length)).toEqual(result)
    expect(p.events.filter(e=>e.name==='frank_life_used')).toHaveLength(1)
  }
  expect(outside.events.filter(e=>e.name==='combat_update')).toEqual([])
})

test('eliminação por bomba e resultado são confirmados pelo servidor nas duas telas',async({players})=>{
  const host=await players('Gabi'),guest=await players('Bruna',host.code)
  await character(host.page,'Mamedes')
  await character(guest.page,'Adriana')
  await start([host,guest])
  await host.page.keyboard.press('Space')
  for(const {events} of [host,guest]){
    await expect.poll(()=>events.find(e=>e.name==='combat_update'&&e.data.defeated.includes(0))?.data.defeated).toEqual([0])
    await expect.poll(()=>events.find(e=>e.name==='round_result')?.data)
      .toMatchObject({outcome:'victory',winner:{index:1}})
    expect(events.filter(e=>e.name==='kl'&&e.data.p===0)).toHaveLength(1)
    expect(events.filter(e=>e.name==='round_result')).toHaveLength(1)
  }
  expect(host.events.find(e=>e.name==='round_result')).toEqual(guest.events.find(e=>e.name==='round_result'))
})
test('servidor recusa conexão Socket.IO de versão incompatível',async({players})=>{
  const {page}=await players('Version')
  const message=await page.evaluate(()=>new Promise((resolve,reject)=>{
    const ws=new WebSocket('ws://127.0.0.1:3000/socket.io/?EIO=4&transport=websocket')
    const timeout=setTimeout(()=>{ws.close();reject(new Error('timeout de handshake'))},5000)
    ws.onerror=()=>{clearTimeout(timeout);reject(new Error('erro de transporte'))}
    ws.onmessage=({data})=>{
      if(data.startsWith('0'))ws.send('40{"combatProtocol":0}')
      else if(data.startsWith('44')){
        clearTimeout(timeout);resolve(JSON.parse(data.slice(2)).message);ws.close()
      }else if(data==='2')ws.send('3')
    }
  }))
  expect(message).toBe('COMBAT_PROTOCOL_MISMATCH')
})
