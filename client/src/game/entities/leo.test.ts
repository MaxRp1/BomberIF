import { LEO_SPRITE_ID,leoOpacity,leoWindow,leoEnd,characterSpritePath } from '#/leo'
test('dono vê 35%; adversário não desenha; morte e expiração mostram sprite',()=>{
  const w=leoWindow(500)
  expect(leoOpacity(LEO_SPRITE_ID,true,true,w.activeUntil,501)).toBe(.35)
  expect(leoOpacity(LEO_SPRITE_ID,true,false,w.activeUntil,501)).toBe(0)
  expect(leoOpacity(LEO_SPRITE_ID,false,false,w.activeUntil,501)).toBe(1)
  expect(leoOpacity(LEO_SPRITE_ID,true,false,w.activeUntil,10500)).toBe(1)
  expect(leoOpacity(12,true,false,w.activeUntil,501)).toBe(1)
})
test('fim antecipado e expiração preservam cooldown correto',()=>{
  const w=leoWindow(1000)
  expect(leoEnd(w.activeUntil,w.readyAt,3000)).toEqual({activeUntil:0,readyAt:33000})
  expect(leoEnd(w.activeUntil,w.readyAt,11000)).toEqual(w)
  expect(characterSpritePath(LEO_SPRITE_ID)).toBe('/sprites/chars/13.webp')
})
