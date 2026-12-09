const { test, expect, character, start, sprite } = require('./players')
const leoSprite='chars/13.webp'
async function alpha(page){
  return page.evaluate(()=>window.arenaFrame.find(s=>s.src==='chars/13.webp')?.alpha??null)
}
test('Guia Anônima esconde Léo apenas do adversário e revela antes da bomba',async({players})=>{
  const leo=await players('Leo'),guest=await players('Bruna',leo.code)
  await character(leo.page,'Léo')
  await character(guest.page,'Mamedes')
  await start([leo,guest])
  await expect.poll(()=>sprite(guest.page,leoSprite)).toBe(true)
  await expect.poll(()=>alpha(leo.page)).toBe(1)
  await leo.page.keyboard.press('e')
  for(const {events} of [leo,guest])await expect.poll(()=>events.find(e=>e.name==='leo_state')?.data)
    .toMatchObject({p:0,activeMs:10000,readyInMs:40000})
  await expect.poll(()=>alpha(leo.page)).toBe(.35)
  await expect.poll(()=>sprite(guest.page,leoSprite)).toBe(false)
  await leo.page.keyboard.press('Space')
  for(const {events,page} of [leo,guest]){
    await expect.poll(()=>events.filter(e=>e.name==='leo_state').length).toBe(2)
    const end=events.filter(e=>e.name==='leo_state')[1]
    expect(end.data).toMatchObject({p:0,activeMs:0,readyInMs:30000,reason:'bomb'})
    await expect.poll(()=>events.some(e=>e.name==='pb')).toBe(true)
    expect(events.indexOf(end)).toBeLessThan(events.findIndex(e=>e.name==='pb'))
    await expect.poll(()=>alpha(page)).toBe(1)
  }
  await expect(leo.page.getByRole('button',{name:/Guia Anônima:.*recarga/})).toBeDisabled()
})
test('Guia Anônima termina naturalmente e inicia recarga de 30s',async({players})=>{
  const leo=await players('Leo'),guest=await players('Bruna',leo.code)
  await character(leo.page,'Léo')
  await character(guest.page,'Mamedes')
  await start([leo,guest])
  await leo.page.keyboard.press('e')
  await expect.poll(()=>alpha(leo.page)).toBe(.35)
  await expect.poll(()=>sprite(guest.page,leoSprite)).toBe(false)
  await expect.poll(()=>alpha(leo.page),{timeout:15000}).toBe(1)
  await expect.poll(()=>sprite(guest.page,leoSprite)).toBe(true)
  await expect(leo.page.getByRole('button',{name:/Guia Anônima:.*recarga/})).toBeDisabled()
  expect(leo.events.filter(e=>e.name==='leo_state')).toHaveLength(1)
})
