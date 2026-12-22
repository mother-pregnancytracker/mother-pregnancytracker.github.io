import {test} from 'node:test';
import assert from 'node:assert/strict';
import {takeSession, sendLink, confirmDeletion} from '../delete-account-form.mjs';

const config = {enabled:true,supabaseUrl:'https://nilvxwqeeyibdegnkvpb.supabase.co',
  publishableKey:'sb_publishable_syntheticfixture123456'};
test('removes fragment before using a magic-link token', () => {
  let cleared = false;
  const token = takeSession({hash:'#access_token=synthetic&type=magiclink',pathname:'/delete-account.html'},
    {replaceState:(_,__,path)=>{cleared=path==='/delete-account.html';}});
  assert.equal(token,'synthetic'); assert.equal(cleared,true);
  assert.equal(takeSession({hash:'#access_token=x&type=recovery',pathname:'/'},{replaceState(){}}),null);
});
test('disabled or wrong project never sends credentials', async () => {
  const noNetwork = ()=>{throw Error('unexpected request');};
  assert.equal(await confirmDeletion('synthetic',{...config,enabled:false},noNetwork),false);
  assert.equal(await confirmDeletion('synthetic',{...config,supabaseUrl:'https://other.invalid'},noNetwork),false);
  await sendLink('invalid',config,noNetwork);
});
test('explicit confirmation verifies identity, submits without owner id, and signs out locally', async () => {
  const calls=[];
  const fetcher=async (url,options)=>{
    calls.push([url,options]);
    return {ok:true,json:async()=>({requested:true,deleted:false,
      request_id:'20000000-0000-4000-8000-000000000001'})};
  };
  assert.equal(await confirmDeletion('synthetic',config,fetcher),true);
  assert.equal(calls.length,3);
  assert.match(calls[0][0],/auth\/v1\/user$/);
  assert.match(calls[1][0],/request_foundation_deletion$/);
  assert.equal(calls[1][1].body,'{}');
  assert.match(calls[2][0],/scope=local$/);
});
test('email request cannot create users or redirect elsewhere', async () => {
  let call;
  await sendLink('synthetic@example.invalid',config,async(url,options)=>{call=[url,options];});
  assert.equal(call[0].searchParams.get('redirect_to'),
    'https://mother-pregnancytracker.github.io/delete-account.html');
  assert.equal(JSON.parse(call[1].body).create_user,false);
});
