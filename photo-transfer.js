// Transport-independent policy. Image delivery must remain disabled until moderation is available.
export class PhotoTransfer {
 constructor(){this.rooms=new Map();}
 open(id,a,b){if(a===b||this.rooms.has(id))return false;this.rooms.set(id,{members:[a,b],consent:new Set(),counts:new Map()});return true;}
 consent(id,recipient,allow){const r=this.rooms.get(id);if(!r?.members.includes(recipient))return false;if(allow)r.consent.add(recipient);else r.consent.delete(recipient);return true;}
 reserve(id,sender,recipient,verifiedImage){const r=this.rooms.get(id);if(!r||sender===recipient||!r.members.includes(sender)||!r.members.includes(recipient)||!r.consent.has(recipient)||verifiedImage!==true)return false;const count=r.counts.get(sender)||0;if(count>=2)return false;r.counts.set(sender,count+1);return true;}
 close(id){this.rooms.delete(id);}
}
