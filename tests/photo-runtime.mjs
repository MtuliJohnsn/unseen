// Isolated Workers runtime. No production requests or credentials.
import { Miniflare, Response } from 'miniflare'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'
const origin = 'https://chat.test'
const mf = new Miniflare({
  modules: ['worker.js','session.js','turnstile.js'].map(path=>({type:'ESModule',path})), compatibilityDate: '2026-01-01',
  cf: false, durableObjects: { MATCH_ROOM: {className:'MatchRoom', useSQLite:true} },
  bindings: { SESSION_SECRET:randomUUID(), TURNSTILE_SECRET:'fixture', PHOTO_TEST:'true' },
  outboundService: async req => {
    assert.equal(req.url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify')
    return Response.json({success:true, hostname:'chat.test', action:'guest_chat'})
  }
})
const request = (path, opts) => mf.dispatchFetch(origin+path,opts)
async function session(){
  const res = await request('/session',{method:'POST',headers:{
    Origin:origin,'X-Age-Confirmed':'true','X-Turnstile-Token':'fixture'
  }})
  assert.equal(res.status,204)
  return res.headers.get('set-cookie').split(';')[0]
}
async function connect(cookie){
  const res = await request('/socket',{headers:{Origin:origin,Upgrade:'websocket',Cookie:cookie}})
  assert.equal(res.status,101)
  const ws=res.webSocket, inbox=[]
  ws.addEventListener('message', e=>inbox.push(JSON.parse(e.data)))
  ws.accept()
  return {
    async send(type,props={}){await wait(550);ws.send(JSON.stringify({type,...props}))},
    async expect(type){
      for(let i=0;i<150&&!inbox.length;i++)await wait(20)
      const event=inbox.shift()
      assert.equal(event?.type,type)
      return event
    },
    close(){if(ws.readyState===1)ws.close(1000,'Done')}
  }
}
const data='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAACAAIDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAVAQEBAAAAAAAAAAAAAAAAAAAGCf/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AD3VTB3/2Q=='
try {
  const [ca,cb]=await Promise.all([session(),session()])
  assert.notEqual(ca,cb)
  const a=await connect(ca),b=await connect(cb)
  await a.send('join');await a.expect('waiting');await b.send('join')
  for(const c of [a,b])await c.expect('matched')
  assert.equal((await (await request('/online')).json()).online,2)
  for(const c of [a,b,a,b]){
    await c.send('message',{text:'fixture'})
    await c.expect('message-sent');await (c===a?b:a).expect('message')
  }
  for(const c of [a,b])await c.expect('photo-ready')
  for(const allow of [false,true]){
    await a.send('photo-request');await b.expect('photo-request')
    await b.send('photo-consent',{allow})
    assert.equal((await a.expect('photo-consent')).allow,allow)
    if(!allow){await a.send('photo',{data});await a.expect('photo-error')}
  }
  for(let count=1;count<=2;count++){
    await a.send('photo',{data})
    assert.equal((await b.expect('photo')).data,data)
    assert.equal((await a.expect('photo-sent')).count,count)
  }
  await a.send('photo',{data});await a.expect('photo-error')
  await b.send('block');await b.expect('blocked');await a.expect('disconnected')
  a.close();b.close()
  await wait(500)
  assert.equal((await (await request('/online')).json()).online,0)
  const x=await connect(ca),y=await connect(cb)
  await x.send('join');await x.expect('waiting')
  await y.send('join');await y.expect('waiting')
  x.close();y.close()
  console.log('Passed: sessions, matching, online count, consent, two JPEGs, limit, disconnect and persisted block')
} finally {await mf.dispose()}
