import {issueSession,verifySession} from './session.js';
import {verifyTurnstile} from './turnstile.js';

export default {async fetch(request,env){
  const url=new URL(request.url);

  if(url.pathname==='/photo-status'){
    return Response.json({enabled:env.PHOTO_TEST==='true'&&env.GUEST_BETA!=='true'},{headers:{'Cache-Control':'no-store'}});
  }

  if(url.pathname==='/online'){
    if(request.method!=='GET')return new Response(null,{status:405});
    return env.MATCH_ROOM.get(env.MATCH_ROOM.idFromName('chat')).fetch(new Request('https://internal/online'));
  }

  if(url.pathname==='/health'){
    return Response.json({
      status:'ok',
      matchingEnabled:!!env.SESSION_SECRET&&!!env.TURNSTILE_SECRET,
      photoEnabled:env.PHOTO_TEST==='true'&&env.GUEST_BETA!=='true',
      moderationConfigured:!!env.ADMIN_SECRET
    });
  }

  if(url.pathname==='/admin/reports'){
    if(request.method!=='GET'||!env.ADMIN_SECRET||request.headers.get('Authorization')!=='Bearer '+env.ADMIN_SECRET)
      return new Response('Forbidden',{status:403});
    return env.MATCH_ROOM.get(env.MATCH_ROOM.idFromName('chat')).fetch(new Request('https://internal/reports'));
  }

  // Session issuance — age confirmed, origin locked, IP rate-limited
  if(url.pathname==='/session'){
    if(request.method!=='POST'||request.headers.get('Origin')!==url.origin)
      return new Response('Forbidden',{status:403});
    if(!env.SESSION_SECRET||!env.TURNSTILE_SECRET)
      return new Response('Chat unavailable',{status:503});
    if(request.headers.get('X-Age-Confirmed')!=='true')
      return new Response('Age confirmation required',{status:403});

    const existing=request.headers.get('Cookie')?.match(/(?:^|;\s*)unseen_session=([^;]+)/)?.[1];
    if(await verifySession(existing,env.SESSION_SECRET))return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});

    // Optional Turnstile if configured
    if(env.TURNSTILE_SECRET){
      const verified=await verifyTurnstile({
        token:request.headers.get('X-Turnstile-Token'),
        secret:env.TURNSTILE_SECRET,
        hostname:url.hostname,
        ip:request.headers.get('CF-Connecting-IP')
      });
      if(!verified)return new Response('Verification required',{status:403});
    }

    const ip=request.headers.get('CF-Connecting-IP')||'unknown';
    const limiter=env.MATCH_ROOM.get(env.MATCH_ROOM.idFromName('issuance'));
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(env.SESSION_SECRET+':'+ip));
    const bucket=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    const limited=await limiter.fetch(new Request('https://internal/limit',{method:'POST',body:bucket}));
    if(!limited.ok)return new Response('Try again later',{status:429,headers:{'Retry-After':'600','Cache-Control':'no-store'}});

    const token=await issueSession(env.SESSION_SECRET);
    return new Response(null,{status:204,headers:{
      'Set-Cookie':'unseen_session='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=3600',
      'Cache-Control':'no-store'
    }});
  }

  // WebSocket
  if(url.pathname==='/socket'||url.pathname==='/global-socket'){
    if(!env.SESSION_SECRET)return new Response('Chat unavailable',{status:503});
    if(request.headers.get('Origin')!==url.origin||request.headers.get('Upgrade')?.toLowerCase()!=='websocket')
      return new Response('Forbidden',{status:403});
    const token=request.headers.get('Cookie')?.match(/(?:^|;\s*)unseen_session=([^;]+)/)?.[1];
    const id=await verifySession(token,env.SESSION_SECRET);
    if(!id)return new Response('Unauthorized',{status:401});
    const headers=new Headers(request.headers);
    headers.set('X-Unseen-Session',id);
    headers.set('X-Unseen-Country',request.cf?.country||'XX');
    return env.MATCH_ROOM.get(env.MATCH_ROOM.idFromName(url.pathname==='/global-socket'?'global':'chat')).fetch(new Request(request,{headers}));
  }

  return new Response('Not found',{status:404});
}};

export class MatchRoom {
  constructor(ctx,env={}){
    this.ctx=ctx;
    this.photoEnabled=env.PHOTO_TEST==='true'&&env.GUEST_BETA!=='true';
    this.waiting=[];
    this.globalUsers=new Map();
    this.globalPin=null;
    this.peers=new Map();
    this.names=new Map();
    this.ids=new Map();
    this.blocked=new Map();
    this.activeIds=new Set();
    this.countries=new Map();
    this.preferences=new Map();
    this.interests=new Map();
    this.moods=new Map();
    this.photoConsent=new Set();this.photoRequests=new Set();
    this.photoCounts=new Map();this.textCounts=new Map();
    this.typingAt=new WeakMap();this.cleanup=new WeakMap();
  }

  async fetch(request){
    const path=new URL(request.url).pathname;

    if(path==='/online')
      return Response.json({online:this.activeIds.size},{headers:{'Cache-Control':'no-store'}});

    if(path==='/limit'){
      const bucket=await request.text();
      if(!/^[a-f0-9]{64}$/.test(bucket))return new Response(null,{status:400});
      const now=Date.now();
      const allowed=await this.ctx.storage.transaction(async tx=>{
        const k='limit:'+bucket;
        let v=await tx.get(k);
        if(!v||now-v.start>=600000)v={start:now,count:0};
        if(v.count>=30)return false;
        v.count++;
        await tx.put(k,v);
        return true;
      });
      return new Response(null,{status:allowed?204:429});
    }

    if(path==='/reports'){
      const reports=await this.ctx.storage.list({prefix:'report:',limit:100,reverse:true});
      return Response.json(Array.from(reports,([key,value])=>({key,...value})),{headers:{'Cache-Control':'no-store'}});
    }

    if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')
      return new Response('WebSocket required',{status:426});

    if(path==='/global-socket')return this.globalSocket(request);
    const sessionId=request.headers.get('X-Unseen-Session');
    if(!sessionId)return new Response('Unauthorized',{status:401});
    if(this.activeIds.has(sessionId)){const previous=Array.from(this.ids.entries()).find(([,id])=>id===sessionId)?.[0];if(previous&&previous.readyState===1)return new Response('Session already connected',{status:409});if(previous){this.cleanup?.get(previous)?.();}else this.activeIds.delete(sessionId);if(this.activeIds.has(sessionId))return new Response('Session closing; retry',{status:409});}

    this.activeIds.add(sessionId);
    const pair=new WebSocketPair();
    const [client,server]=Object.values(pair);
    server.accept();

    const id=sessionId;
    this.ids.set(server,id);
    this.countries.set(server,request.headers.get('X-Unseen-Country')||'XX');

    let last=0;
    let windowStart=Date.now(),events=0;
    const send=(s,data)=>{try{if(s.readyState!==1)return false;s.send(JSON.stringify(data));return true;}catch{return false;}};
    let closed=false;

    const leave=()=>{
      if(closed)return;
      closed=true;this.cleanup.delete(server);
      this.activeIds.delete(id);
      this.names.delete(server);
      this.ids.delete(server);
      this.countries.delete(server);
      this.preferences.delete(server);
      this.interests.delete(server);
      this.moods.delete(server);
      this.photoConsent.delete(server);this.photoRequests.delete(server);
      this.photoCounts.delete(server);this.textCounts.delete(server);
      this.waiting=this.waiting.filter(s=>s!==server);
      const peer=this.peers.get(server);
      this.peers.delete(server);
      if(peer){
        this.peers.delete(peer);
        this.photoConsent.delete(peer);this.photoRequests.delete(peer);
        this.photoCounts.delete(peer);this.textCounts.delete(peer);
        if(!this.blocked.has(this.ids.get(peer)))this.blocked.set(this.ids.get(peer),new Set());
        this.blocked.get(this.ids.get(peer)).add(id);
        send(peer,{type:'partner-left'});
      }
    };

    this.cleanup.set(server,leave);server.addEventListener('close',leave);
    server.addEventListener('error',leave);

    server.addEventListener('message',async event=>{
      if(closed)return;
      if(Date.now()-windowStart>=60000){windowStart=Date.now();events=0;}
      if(++events>90){server.close(1008,'Rate limit exceeded');leave();return;}
      if(typeof event.data!=='string'||event.data.length>(this.photoEnabled?280000:4096))return;

      let msg;
      try{msg=JSON.parse(event.data);}catch{return;}
      if(!msg||typeof msg!=='object')return;

      const now=Date.now();
      if(msg.type!=='typing'){
        if(!['block','report','leave','photo-consent','next'].includes(msg.type)&&now-last<500){
          send(server,{type:msg.type==='photo'?'photo-error':msg.type==='message'?'message-error':'slow-down',text:msg.type==='message'?msg.text:undefined});
          return;
        }
        last=now;
      }else{
        if(now-(this.typingAt.get(server)||0)<1500)return;
        this.typingAt.set(server,now);
      }

      if(msg.type==='join'||msg.type==='next'){
        if(msg.type==='next'){
          const old=this.peers.get(server);this.waiting=this.waiting.filter(s=>s!==server);
          if(old){const other=this.ids.get(old);if(other){if(!this.blocked.has(id))this.blocked.set(id,new Set());this.blocked.get(id).add(other);}this.peers.delete(server);this.peers.delete(old);for(const s of [server,old]){this.photoConsent.delete(s);this.photoRequests.delete(s);this.photoCounts.delete(s);this.textCounts.delete(s);}send(old,{type:'partner-left'});}
        }
        if(this.peers.has(server)||this.waiting.includes(server)||server.readyState!==1)return;
        const preference=(msg.country==='any'||(typeof msg.country==='string'&&/^[A-Z]{2}$/.test(msg.country)))?msg.country:'any';
        this.preferences.set(server,preference);
        this.interests.set(server,typeof msg.interest==='string'?msg.interest.trim().slice(0,40):'');
        this.moods.set(server,typeof msg.mood==='string'?msg.mood.trim().slice(0,40):'');
        const name=typeof msg.name==='string'?msg.name.trim():'';
        this.names.set(server,/^[a-zA-Z0-9 _-]{2,24}$/.test(name)?name:'Unseen '+crypto.getRandomValues(new Uint16Array(1))[0]);

        let peer=null;
        for(let i=0;i<this.waiting.length;i++){
          const candidate=this.waiting[i];
          const other=this.ids.get(candidate);
          if(!other||other===id||candidate.readyState!==1||this.peers.has(candidate))continue;
          if((preference!=='any'&&this.countries.get(candidate)!==preference)||
             (this.preferences.get(candidate)!=='any'&&this.preferences.get(candidate)!==this.countries.get(server)))continue;
          if(this.blocked.get(id)?.has(other)||this.blocked.get(other)?.has(id))continue;
          if(await this.ctx.storage.get('block:'+id+':'+other)||await this.ctx.storage.get('block:'+other+':'+id))continue;
          if(closed||this.peers.has(server))return;
          const index=this.waiting.indexOf(candidate);if(index<0||candidate.readyState!==1||this.peers.has(candidate))continue;
          peer=this.waiting.splice(index,1)[0];
          break;
        }

        if(peer){
          this.peers.set(server,peer);
          this.peers.set(peer,server);
          send(peer,{type:'matched',name:this.names.get(server),country:this.countries.get(server)||'XX'});
          send(server,{type:'matched',name:this.names.get(peer),country:this.countries.get(peer)||'XX'});
        }else if(!closed&&!this.waiting.includes(server)&&!this.peers.has(server)){
          this.waiting.push(server);
          send(server,{type:'waiting'});
        }
      }
      else if(msg.type==='block'||msg.type==='report'){
        const peer=this.peers.get(server);
        if(!peer)return;
        const other=this.ids.get(peer);
        if(!this.blocked.has(id))this.blocked.set(id,new Set());
        this.blocked.get(id).add(other);
        await this.ctx.storage.put('block:'+id+':'+other,true);
        if(msg.type==='report'){
          const reason=['harassment','spam','sexual content','other'].includes(msg.reason)?msg.reason:'other';
          await this.ctx.storage.put('report:'+crypto.randomUUID(),{reporter:id,reported:other,reason,createdAt:Date.now()});
        }
        send(server,{type:msg.type==='report'?'reported':'blocked'});
        server.close(1000,'Conversation ended');
        leave();
      }
      else if(msg.type==='photo-request'){
        const peer=this.peers.get(server);
        if(peer&&this.photoEnabled&&(this.textCounts.get(server)||0)>=2&&(this.textCounts.get(peer)||0)>=2){if(!this.photoRequests.has(peer)){this.photoRequests.add(peer);send(peer,{type:'photo-request'});}}
      }
      else if(msg.type==='photo-consent'){
        const peer=this.peers.get(server);
        if(peer&&this.photoEnabled&&(this.textCounts.get(server)||0)>=2&&(this.textCounts.get(peer)||0)>=2){
          if(!this.photoRequests.delete(server))return;if(msg.allow===true)this.photoConsent.add(server);
          else this.photoConsent.delete(server);
          send(peer,{type:'photo-consent',allow:msg.allow===true});
        }
      }
      else if(msg.type==='photo'){
        const peer=this.peers.get(server);
        if(!this.photoEnabled||!peer||(this.textCounts.get(server)||0)<2||(this.textCounts.get(peer)||0)<2||!this.photoConsent.has(peer)||
           (this.photoCounts.get(server)||0)>=2||
           typeof msg.data!=='string'||
           !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(msg.data)||
           msg.data.length>270000){
          send(server,{type:'photo-error'});
          return;
        }
        if(!send(peer,{type:'photo',data:msg.data})){send(server,{type:'photo-error'});return;}
        this.photoCounts.set(server,(this.photoCounts.get(server)||0)+1);
        send(server,{type:'photo-sent',data:msg.data,count:this.photoCounts.get(server)});
      }
      else if(msg.type==='typing'){
        const peer=this.peers.get(server);
        if(peer)send(peer,{type:'typing'});
      }
      else if(msg.type==='leave'){
        server.close(1000,'Conversation ended');
        leave();
      }
      else if(msg.type==='message'&&typeof msg.text==='string'&&msg.text.trim()&&msg.text.length<=1000){
        const peer=this.peers.get(server);
        if(peer&&send(peer,{type:'message',text:msg.text})){this.textCounts.set(server,(this.textCounts.get(server)||0)+1);send(server,{type:'message-sent',text:msg.text});if(this.photoEnabled&&(this.textCounts.get(server)||0)>=2&&(this.textCounts.get(peer)||0)>=2){send(server,{type:'photo-ready'});send(peer,{type:'photo-ready'});}}else send(server,{type:'message-error',text:msg.text});
      }
    });

    return new Response(null,{status:101,webSocket:client});
  }
  globalSocket(request){
    const id=request.headers.get('X-Unseen-Session');
    if(!id)return new Response('Unauthorized',{status:401});
    if(this.globalUsers.has(id))return new Response('Room unavailable',{status:409});
    const [client,server]=Object.values(new WebSocketPair());
    server.accept();
    const raw=request.headers.get('X-Unseen-Country')||'XX';
    const country=/^[A-Z]{2}$/.test(raw)?raw:'XX';
    const user={server,name:'Anonymous '+crypto.randomUUID().slice(0,8),country:'XX',joined:false};
    this.globalUsers.set(id,user);
    const send=(u,data)=>{try{if(u.server.readyState===1)u.server.send(JSON.stringify(data));}catch{}};
    const broadcast=data=>{for(const u of this.globalUsers.values())if(u.joined)send(u,data);};
    const count=()=>broadcast({type:'online',online:[...this.globalUsers.values()].filter(u=>u.joined).length});
    const leave=()=>{if(this.globalUsers.get(id)!==user)return;this.globalUsers.delete(id);if(user.joined){broadcast({type:'left',country:user.country});count();}};
    let last=0,start=Date.now(),events=0;
    server.addEventListener('close',leave);server.addEventListener('error',leave);
    server.addEventListener('message',event=>{
      if(Date.now()-start>=60000){start=Date.now();events=0;}
      if(++events>60){server.close(1008,'Rate limit');leave();return;}
      if(typeof event.data!=='string'||event.data.length>4096)return;
      let m;try{m=JSON.parse(event.data);}catch{return;}
      if(!m||typeof m!=='object')return;
      if(m.type==='leave'){server.close(1000);leave();return;}
      if(m.type==='join'&&!user.joined){user.country=m.hideCountry===true?'XX':country;user.joined=true;send(user,{type:'ready',name:user.name});if(this.globalPin?.expires>Date.now())send(user,this.globalPin);broadcast({type:'joined',country:user.country});count();return;}
      if(user.joined&&m.type==='pin'&&typeof m.text==='string'&&m.text.trim()&&m.text.length<=280){if(this.globalPin?.expires>Date.now()){send(user,{type:'pin-busy'});return;}const pin={type:'pin',text:m.text.trim(),country:user.country,expires:Date.now()+1800000};this.globalPin=pin;broadcast(pin);return;}
      if(!user.joined||m.type!=='message'||typeof m.text!=='string'||!m.text.trim()||m.text.length>1000)return;
      if(Date.now()-last<1000){send(user,{type:'slow-down'});return;}
      last=Date.now();broadcast({type:'message',name:user.name,country:user.country,text:m.text.trim()});
    });
    return new Response(null,{status:101,webSocket:client});
  }

}
