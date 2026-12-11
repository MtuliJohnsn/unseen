// Call only after server-side membership, conversation membership, recipient consent and moderation checks.
export async function reservePhoto(storage,{conversationId,senderId,recipientId,senderPlus,recipientPlus,consent,moderated}){
if(!senderPlus||!recipientPlus||!consent||!moderated)return false;
if(![conversationId,senderId,recipientId].every(x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(x))||senderId===recipientId)return false;
return storage.transaction(async tx=>{const k='photo-count:'+conversationId+':'+senderId;const n=await tx.get(k)||0;if(n>=2)return false;await tx.put(k,n+1);return true;});}
export function validPhotoType(type,size){return ['image/jpeg','image/png','image/webp'].includes(type)&&Number.isInteger(size)&&size>0&&size<=2*1024*1024;}
