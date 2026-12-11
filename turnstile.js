// Not yet connected to public session issuance. Fail closed.
export async function verifyTurnstile({token,secret,hostname,ip}){
 if(typeof token!=='string'||!token||token.length>2048||!secret||!hostname)return false;
 const body=new URLSearchParams({secret,response:token});if(ip)body.set('remoteip',ip);
 try{const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body});if(!response.ok)return false;const result=await response.json();return result.success===true&&result.hostname===hostname&&result.action==='guest_chat';}catch{return false;}
}
