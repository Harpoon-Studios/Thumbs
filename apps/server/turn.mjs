export async function cloudflareIce(keyId, token, request = fetch) {
  const url = `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`;
  const response = await request(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ttl: 3600}),
    signal: AbortSignal.timeout(4000),
    redirect: 'error'
  });
  if (!response.ok) throw new Error('TURN unavailable');
  const {iceServers} = await response.json();
  if (!Array.isArray(iceServers) || !iceServers.some(server =>
    server.username && server.credential && [server.urls].flat().some(url => /^turns?:/.test(url)))) {
    throw new Error('TURN unavailable');
  }
  return iceServers;
}
