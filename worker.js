import {issueSession,verifySession} from './session.js';
// Controlled testing only; requires a private test access secret.
export default {async fetch(request,env){
const url=new URL(request.url);
if(url.pathname==='/health')return Response.json({status:'ok',matchingEnabled:false,controlledTesting:env.TEST_MODE==='true'});
if(!['/session','/socket'].includes(url.pathname))return new Response('Not found',{status:404});
if(env.TEST_MODE!=='true'||!env.SESSION_SECRET||!env.TEST_ACCESS_SECRET)return new Response('Testing disabled',{status:503});
if(request.headers.get('Origin')!==url.origin)return new Response('Forbidden',{status:403});
if(url.pathname==='/session'){
if(request.method!=='POST')return new Response('Method not allowed',{status:405});
if(request.headers.get('Authorization')!=='Bearer '+env.TEST_ACCESS_SECRET)return new Response('Forbidden',{status:403});
const token=await issueSession(env.SESSION_SECRET);
return new Response(null,{status:204,headers:{'Set-Cookie':'unseen_session='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=3600','Cache-Control':'no-store'}});
}
const token=request.headers.get('Cookie')?.match(/(?:^|;\s*)unseen_session=([^;]+)/)?.[1];
const id=await verifySession(token,env.SESSION_SECRET);
if(!id)return new Response('Unauthorized',{status:401});
return env.MATCH_ROOM.get(env.MATCH_ROOM.idFromName('private-test')).fetch(request);
}};
export class MatchRoom {
 constructor(ctx){this.ctx=ctx;this.waiting=[];this.peers=new Map();this.names=new Map();}
 async fetch(request){if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('WebSocket required',{status:426});const pair=new WebSocketPair();const [client,server]=Object.values(pair);server.accept();let last=0;const send=(s,data)=>{try{s.send(JSON.stringify(data));}catch{}};const leave=()=>{this.names.delete(server);this.waiting=this.waiting.filter(s=>s!==server);const peer=this.peers.get(server);this.peers.delete(server);if(peer){this.peers.delete(peer);send(peer,{type:'disconnected'});}};server.addEventListener('close',leave);server.addEventListener('error',leave);server.addEventListener('message',event=>{if(typeof event.data!=='string'||event.data.length>4096)return;let msg;try{msg=JSON.parse(event.data);}catch{return;}if(!msg||typeof msg!=='object')return;const now=Date.now();if(msg.type!=='typing'){if(now-last<500)return;last=now;}else{if(now-(this.typingAt?.get(server)||0)<1500)return;this.typingAt??=new WeakMap();this.typingAt.set(server,now);}if(msg.type==='join'){if(this.peers.has(server)||this.waiting.includes(server))return;const name=typeof msg.name==='string'?msg.name.trim():'';this.names.set(server,/^[a-zA-Z0-9 _-]{2,24}$/.test(name)?name:'Unseen '+crypto.getRandomValues(new Uint16Array(1))[0]);const peer=this.waiting.shift();if(peer){this.peers.set(server,peer);this.peers.set(peer,server);send(peer,{type:'matched',name:this.names.get(server)});send(server,{type:'matched',name:this.names.get(peer)});}else{this.waiting.push(server);send(server,{type:'waiting'});}}else if(msg.type==='typing'){const peer=this.peers.get(server);if(peer)send(peer,{type:'typing'});}else if(msg.type==='leave'){leave();}else if(msg.type==='message'&&typeof msg.text==='string'&&msg.text.trim()&&msg.text.length<=1000){const peer=this.peers.get(server);if(peer)send(peer,{type:'message',text:msg.text});}});return new Response(null,{status:101,webSocket:client});}
}
