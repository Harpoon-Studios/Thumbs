import { randomUUID } from 'node:crypto';

const lifetime = 15 * 60;
const matchLifetime = 60 * 60;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export async function handle(store, connection, message, now = Math.floor(Date.now()/1000)) {
  const { type, room, token } = message;
  if (type === 'create') {
    const entry = { room: randomUUID(), expires: now+lifetime, host: connection, hostToken: randomUUID() };
    await store.save(entry);
    return [[connection, { type:'created', room:entry.room, token:entry.hostToken }]];
  }
  if (!uuid.test(room)) throw new Error('Invalid invite');
  const entry = await store.get(room);
  if (!entry || entry.expires <= now) throw new Error('Invite expired');
  const host = entry.host === connection;
  const guest = entry.guest === connection;
  if (type === 'tutorial') {
    if (entry.guest || host) throw new Error('Room full');
    const { progress } = message;
    if (![1,2,3,'complete','skipped'].includes(progress)) throw new Error('Invalid message');
    await store.save({ ...entry, progress }, entry);
    return [[entry.host,{type:'tutorial',progress}]];
  }
  if (type === 'join') {
    if (entry.guest || host) throw new Error('Room full');
    const updated = { ...entry, guest:connection, guestToken:randomUUID(), expires:now+matchLifetime };
    await store.save(updated, entry);
    return [[connection,{type:'joined',token:updated.guestToken}], [entry.host,{type:'peer'}]];
  }
  if (type === 'resume') {
    const seat = token === entry.hostToken ? 'host' : token && token === entry.guestToken ? 'guest' : null;
    if (!seat) throw new Error('Invalid seat');
    const updated = { ...entry, [seat]:connection };
    await store.save(updated,entry);
    const messages = [[connection,{type:'resumed',host:seat==='host',paired:!!entry.guest,progress:entry.progress}]];
    if (entry.guest) messages.push([seat==='host' ? entry.guest : entry.host,{type:'peer'}]);
    return messages;
  }
  if (!host && !guest) throw new Error('Not a room member');
  const other = host ? entry.guest : entry.host;
  if (type === 'relay') {
    if (!host || !entry.guest) throw new Error('Invalid message');
    return [[other,{type:'relay'}],[connection,{type:'relay'}]];
  }
  if (!other && type !== 'leave') return [];
  if (type === 'leave') {
    await store.remove(entry);
    return other ? [[other,{type:'left'}]] : [];
  }
  if (type !== 'signal' || !message.data || typeof message.data !== 'object') throw new Error('Invalid message');
  return [[other, { type:'signal', data:message.data, relay:message.relay === true }]];
}

export function localStore() {
  const records = new Map();
  return {
    get: id => records.get(id),
    save(entry, previous) {
      if (records.get(entry.room) !== previous) throw new Error('Room changed');
      records.set(entry.room,entry);
    },
    remove(entry) {
      if (records.get(entry.room) === entry) records.delete(entry.room);
    },
    prune(now) {
      for (const entry of records.values()) if (entry.expires <= now) records.delete(entry.room);
    }
  };
}
