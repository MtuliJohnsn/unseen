import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedCountry,isPlus} from '../membership.js';
import {reservePhoto,validPhotoType} from '../photo-policy.js';
test('free country restrictions',()=>{assert.equal(allowedCountry('US',false),true);assert.equal(allowedCountry('JP',false),false);assert.equal(allowedCountry('JP',true),true);assert.equal(allowedCountry('invalid',true),false);});
test('subscription must be active and match price',()=>{assert.equal(isPlus({status:'active',items:{data:[{price:{id:'price_test'}}]}},'price_test'),true);assert.equal(isPlus({status:'canceled'},'price_test'),false);});
test('photo consent and quota',async()=>{const data=new Map();const storage={transaction:fn=>fn({get:k=>data.get(k),put:(k,v)=>data.set(k,v)})};const p={conversationId:'chat1',senderId:'a',recipientId:'b',senderPlus:true,recipientPlus:true,consent:true,moderated:true};assert.equal(await reservePhoto(storage,{...p,consent:false}),false);assert.equal(await reservePhoto(storage,{...p,senderPlus:false}),false);assert.equal(await reservePhoto(storage,p),true);assert.equal(await reservePhoto(storage,p),true);assert.equal(await reservePhoto(storage,p),false);assert.equal(await reservePhoto(storage,{...p,conversationId:'chat2'}),true);assert.equal(validPhotoType('image/svg+xml',100),false);});
