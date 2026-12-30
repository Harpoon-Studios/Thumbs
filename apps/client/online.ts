import { colors } from './skins';
import { checksum, initial, type Input } from '@thumbs/simulation';
import { Rollback, type Packet } from '../../packages/rollback/index.ts';

const protocol = `thumbs-2-${checksum(initial())}`;
const signaling = import.meta.env.VITE_SIGNAL_URL || 'ws://127.0.0.1:8787';

const storageKey = 'thumbs-seat';

function inviteRoom() {
  return new URLSearchParams(location.hash.slice(1)).get('room');
}

export function hasSeat() {
  try {
    return !!sessionStorage.getItem(storageKey + inviteRoom());
  } catch {
    return false;
  }
}

export function tutorialReporter() {
  const room = inviteRoom();
  const socket = new WebSocket(signaling);
  let latest: string | undefined;
  socket.onopen = () => {
    if (latest) socket.send(latest);
  };
  return (progress: number | 'complete' | 'skipped') => {
    const update = JSON.stringify({type:'tutorial',room,progress});
    if (update === latest) return;
    latest = update;
    if (socket.readyState === WebSocket.OPEN) socket.send(latest);
    if (typeof progress === 'string') socket.close();
  };
}

type Message = {
  progress?: number | 'complete' | 'skipped';
  type:string;
  room?:string;
  token?:string;
  host?:boolean;
  paired?:boolean;
  message?:string;
  data?: { description?:RTCSessionDescriptionInit; candidate?:RTCIceCandidateInit };
  iceServers?: RTCIceServer[];
  relay?: boolean;
};

export class Online {
  private socket?: WebSocket;
  private peer?: RTCPeerConnection;
  private channel?: RTCDataChannel;
  private control?: RTCDataChannel;
  private session?: Rollback;
  private inbox: Packet[] = [];
  private candidates: RTCIceCandidateInit[] = [];
  private host = false;
  private ready = false;
  private announced = false;
  private finished = false;
  private round = 0;
  private localSkin?: number;
  remoteSkin?: number;
  offer: 'none' | 'sent' | 'received' | 'declined' = 'none';
  get paired() { return this.ready && this.announced && !this.closed && !this.requestingRelay; }
  get locked() { return this.localSkin !== undefined; }
  private timeout?: number;
  private lastPacket = 0;
  private lastSend = 0;
  private room = inviteRoom();
  private relay = false;
  private requestingRelay = false;
  private negotiation = Promise.resolve();
  private reconnectTimer?: number;
  private closed = false;
  private retries = 0;
  private status: (text:string) => void;
  private onStart: () => void;
  private onLobby: () => void;
  private onInvite: (url:string) => void;

  constructor(status:(text:string)=>void, onStart:()=>void, onInvite:(url:string)=>void, onLobby:()=>void) {
    this.status = status;
    this.onStart = onStart;
    this.onInvite = onInvite;
    this.onLobby = onLobby;
    this.connect();
  }

  private connect() {
    this.status('Connecting…');
    const socket = this.socket = new WebSocket(signaling);
    socket.onopen = () => {
      const token = this.room && sessionStorage.getItem(storageKey+this.room);
      this.send(token ? {type:'resume',token} : {type:this.room ? 'join' : 'create'});
    };
    socket.onmessage = event => {
      const message: Message = JSON.parse(event.data);
      this.negotiation = this.negotiation.then(()=>this.handle(message)).catch(error=>this.fail(error.message));
    };
    socket.onclose = () => {
      if (this.closed || this.ready || this.socket !== socket) return;
      if (++this.retries > 3) return this.fail('Could not reach the match server');
      this.reconnectTimer = window.setTimeout(()=>this.connect(),1000);
    };
  }

  private send(message:object) {
    this.socket?.send(JSON.stringify({...message,room:this.room}));
  }

  private waitingForGuest = false;

  private waiting(progress: Message['progress']) {
    this.waitingForGuest = true;
    const lesson = typeof progress === 'number' && ['Tap','Slam','Escape'][progress-1];
    const detail = lesson ? `Tutorial ${progress}/3 · ${lesson}` :
      progress === 'complete' ? 'Tutorial complete' : progress === 'skipped' ? 'Tutorial skipped' : '';
    this.status(detail ? `Waiting for friend · ${detail}` : 'Waiting for your opponent');
  }

  private async handle(message: Message) {
    if (this.closed) return;
    if (message.type === 'error' || message.type === 'left') {
      this.fail(message.message || 'Opponent left the match');
      return;
    }
    if (message.type === 'tutorial' && this.waitingForGuest) {
      this.waiting(message.progress);
      return;
    }
    if (message.type === 'relay') {
      if (!message.iceServers) return this.fail('Relay unavailable');
      await this.negotiate(message.iceServers);
      return;
    }
    if (message.type === 'created' || message.type === 'joined' || message.type === 'resumed') {
      this.room = message.room ?? this.room;
      this.retries = 0;
      this.host = message.type === 'created' || !!message.host;
      if (message.token) sessionStorage.setItem(storageKey+this.room,message.token);
      if (this.host && !message.paired) {
        window.history.replaceState(null,'',location.pathname+location.search+'#room='+this.room);
        this.onInvite(`${location.origin}${location.pathname}#room=${this.room}`);
        this.waiting(message.progress);
        return;
      }
      await this.negotiate();
    } else if (message.type === 'peer') {
      await this.negotiate();
    } else if (message.type === 'signal' && this.peer && message.data) {
      if (!!message.relay !== this.relay || this.requestingRelay) return;
      const {candidate,description} = message.data;
      if (description) {
        await this.peer.setRemoteDescription(description);
        for (const ice of this.candidates) await this.peer.addIceCandidate(ice);
        this.candidates = [];
        if (description.type === 'offer') await this.sendOffer();
      } else if (candidate) {
        if (this.peer.remoteDescription) await this.peer.addIceCandidate(candidate);
        else this.candidates.push(candidate);
      }
    }
  }

  private async sendOffer() {
    const peer = this.peer!;
    await peer.setLocalDescription();
    this.send({type:'signal',relay:this.relay,data:{description:peer.localDescription}});
  }

  private requestRelay() {
    if (this.closed || this.session || this.requestingRelay || this.relay) return;
    this.requestingRelay = true;
    this.status('Direct connection unavailable. Trying relay…');
    clearTimeout(this.timeout);
    this.timeout = window.setTimeout(()=>this.fail('Relay unavailable'),15000);
    this.send({type:'relay'});
  }

  private async negotiate(servers?: RTCIceServer[]) {
    this.relay = !!servers;
    this.requestingRelay = false;
    if (!servers && this.host && new URLSearchParams(location.search).has('relay')) {
      this.requestRelay();
      return;
    }
    this.status(this.relay ? 'Connecting via relay…' : 'Connecting directly…');
    clearTimeout(this.timeout);
    this.timeout = window.setTimeout(()=>{
      if (this.host && !this.relay) this.requestRelay();
      else this.fail('Connection timed out. Rejoin to try again.');
    }, this.relay ? 20000 : this.host ? 8000 : 30000);
    this.round = 0;
    this.announced = false;
    this.ready = false;
    this.resetRound();
    this.channel = this.control = undefined;
    this.candidates = [];
    this.peer?.close();
    this.waitingForGuest = false;
    const peer = this.peer = new RTCPeerConnection({
      iceServers:servers ?? [{urls:'stun:stun.cloudflare.com:3478'}],
      iceTransportPolicy:this.relay ? 'relay' : 'all'
    });
    peer.onicecandidate = event => {
      if (event.candidate && this.peer === peer) this.send({type:'signal',relay:this.relay,data:{candidate:event.candidate}});
    };
    peer.onconnectionstatechange = () => {
      if (this.peer !== peer || this.closed) return;
      if (peer.connectionState !== 'failed') return;
      if (!this.ready && !this.relay) {
        if (this.host) this.requestRelay();
      } else this.fail('Connection lost. Rejoin to start a new match.');
    };
    peer.ondatachannel = event => { if (this.peer === peer) this.bind(event.channel); };
    if (this.host) {
      this.bind(peer.createDataChannel('control'));
      this.bind(peer.createDataChannel('inputs',{ordered:false,maxRetransmits:0}));
      await this.sendOffer();
    }
  }

  private bind(channel: RTCDataChannel) {
    if (channel.label === 'inputs') {
      this.channel = channel;
      channel.onmessage = event => {
        if (this.channel !== channel || this.closed) return;
        if (this.finished) return;
        if (this.inbox.length > 120 || event.data.length > 4096) return this.fail('Invalid input stream');
        try {
          const {round, packet} = JSON.parse(event.data);
          if (round !== this.round) return;
          this.inbox.push(packet);
        }
        catch { this.fail('Invalid input stream'); }
        this.lastPacket = performance.now();
      };
    } else {
      this.control = channel;
      channel.onmessage = event => {
        if (this.control !== channel || this.closed) return;
        if (event.data.startsWith('ready:')) {
          const skin = Number(event.data.slice(6));
          if (!this.ready || this.remoteSkin !== undefined || !Number.isInteger(skin) || skin < 0 || skin >= colors.length) {
            return this.fail('Invalid ready message');
          }
          this.remoteSkin = skin;
          this.start();
          return;
        }
        if (event.data === 'rematch' || event.data === 'reject') {
          if (!this.session) return this.fail('Invalid rematch');
          if (event.data === 'reject') this.offer = 'declined';
          else if (this.offer === 'sent') this.resetRound();
          else this.offer = 'received';
          return;
        }
        if (event.data.startsWith('final:')) {
          try { this.inbox.push(JSON.parse(event.data.slice(6))); }
          catch { this.fail('Invalid final input'); }
          return;
        }
        if (event.data !== protocol) return this.fail('Game versions differ. Reload both phones.');
        this.ready = true;
        if (this.announced) clearTimeout(this.timeout);
        this.start();
      };
    }
    channel.onclose = () => {
      if (!this.closed && this.ready && (this.channel === channel || this.control === channel)) {
        this.fail('Opponent disconnected');
      }
    };
    channel.onopen = () => {
      if (!this.announced && this.channel?.readyState === 'open' && this.control?.readyState === 'open') {
        this.announced = true;
        if (this.ready) clearTimeout(this.timeout);
        this.control.send(protocol);
        this.start();
      }
    };
  }

  private resetRound() {
    this.round++;
    this.localSkin = this.remoteSkin = undefined;
    this.offer = 'none';
    this.finished = false;
    this.session = undefined;
    this.inbox = [];
    this.onLobby();
  }

  choose(skin: number) {
    if (!this.paired || this.locked) return;
    this.localSkin = skin;
    this.control!.send('ready:'+skin);
    this.start();
  }

  rematch(accept: boolean) {
    if (!this.finished || !this.paired || this.offer === 'declined' || this.offer === 'sent') return;
    this.control!.send(accept ? 'rematch' : 'reject');
    if (!accept) this.offer = 'declined';
    else if (this.offer === 'received') this.resetRound();
    else this.offer = 'sent';
  }

  private start() {
    if (!this.locked || this.remoteSkin === undefined) return;
    if (this.requestingRelay || !this.ready || this.session || this.channel?.readyState !== 'open' || this.control?.readyState !== 'open') return;
    clearTimeout(this.timeout);
    this.session = new Rollback(this.host ? 0 : 1);
    this.lastPacket = performance.now();
    this.onStart();
  }

  get active() { return !!this.session; }
  get slot() { return this.host ? 0 : 1; }
  get summary() {
    const s = this.session;
    return s ? `P${this.slot+1} · ${s.stalled ? 'Waiting' : this.relay ? 'Relay' : 'Direct'} · ${s.rollbacks} corrections` : '';
  }

  update(sample:()=>Input) {
    const session = this.session;
    if (!session || this.closed) return;
    if (this.finished) return session.state;
    try {
      if (performance.now()-this.lastPacket > 10000) throw new Error('Opponent disconnected');
      for (const packet of this.inbox) session.receive(packet);
      this.inbox = [];
      const packet = session.update(sample);
      // Keep retrying lost inputs during a stall without flooding a paused peer.
      const now = performance.now();
      const retryDue = now - this.lastSend >= 100;
      if ((!session.stalled || retryDue) && this.channel?.readyState === 'open' && this.channel.bufferedAmount < 32768) {
        this.channel.send(JSON.stringify({round:this.round, packet}));
        this.lastSend = now;
      }
      if (session.state.result) {
        this.control?.send('final:'+JSON.stringify(packet));
        this.finished = true;
      }
      return session.state;
    } catch (error) {
      this.fail(error instanceof Error ? error.message : 'Match interrupted');
    }
  }

  private fail(message:string) {
    this.close(false);
    this.status(message);
  }

  close(leave=true) {
    this.closed = true;
    clearTimeout(this.timeout);
    clearTimeout(this.reconnectTimer);
    if (leave && this.socket?.readyState === WebSocket.OPEN) this.send({type:'leave'});
    if (leave) sessionStorage.removeItem(storageKey+this.room);
    this.session = undefined;
    this.peer?.close();
    this.socket?.close();
  }
}
