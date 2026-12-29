import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudflareIce } from '../apps/server/turn.mjs';

test('Cloudflare receives the token server-side and returns temporary ICE credentials', async () => {
  const iceServers = [
    {urls:['stun:stun.cloudflare.com:3478']},
    {urls:['turns:turn.cloudflare.com:443?transport=tcp'],username:'temporary',credential:'short-lived'}
  ];
  const result = await cloudflareIce('key-id','private-token',async (url, options) => {
    assert.equal(url,'https://rtc.live.cloudflare.com/v1/turn/keys/key-id/credentials/generate-ice-servers');
    assert.equal(options.headers.Authorization,'Bearer private-token');
    assert.deepEqual(JSON.parse(options.body),{ttl:3600});
    return Response.json({iceServers});
  });
  assert.deepEqual(result,iceServers);
  assert.doesNotMatch(JSON.stringify(result),/private-token/);
});

test('rejects a failed response or a missing relay', async () => {
  await assert.rejects(cloudflareIce('id','token',async()=>new Response(null,{status:401})),/TURN unavailable/);
  await assert.rejects(cloudflareIce('id','token',async()=>Response.json({iceServers:[]})),/TURN unavailable/);
});
