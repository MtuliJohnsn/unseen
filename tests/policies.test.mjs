import test from 'node:test';
import assert from 'node:assert/strict';
import {reservePhoto,validPhotoType} from '../photo-policy.js';
test('photo consent and quota',async()=>{const data=new Map();const storage={transaction:fn=>fn({get:k=>data.get(k),put:(k,v)=>data.set(k,v)})};const p={conversationId:'chat1',senderId:'a',recipientId:'b',consent:true,moderated:true};assert.equal(await reservePhoto(storage,{...p,consent:false}),false);assert.equal(await reservePhoto(storage,p),true);assert.equal(await reservePhoto(storage,p),true);assert.equal(await reservePhoto(storage,p),false);assert.equal(await reservePhoto(storage,{...p,conversationId:'chat2'}),true);assert.equal(validPhotoType('image/svg+xml',100),false);});
