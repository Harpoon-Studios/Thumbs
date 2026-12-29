import { WebSocketServer } from 'ws';
import { randomUUID } from 'node:crypto';
import { handle, localStore } from './rooms.mjs';

const store = localStore();
const sockets = new Map();
const server = new WebSocketServer({host:'127.0.0.1',port:8787,maxPayload:32768});
setInterval(()=>store.prune(Date.now()/1000),60000).unref();
server.on('connection', socket => {
  const id = randomUUID();
  sockets.set(id,socket);
  socket.on('close',()=>sockets.delete(id));
  socket.on('error',()=>socket.close());
  socket.on('message', async raw => {
    try {
      const messages = await handle(store,id,JSON.parse(raw));
      for (const [to, message] of messages) sockets.get(to)?.send(JSON.stringify(message));
    } catch (error) {
      socket.send(JSON.stringify({type:'error',message:error.message}));
    }
  });
});
