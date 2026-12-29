import { initial, idle, step, checksum, type Input, type Pair, type State } from '../simulation/index.ts';

export const delay = 2;
export const windowSize = 8;
const retention = 120;
export type Packet = { first: number; inputs: Input[]; ack: number; hash?: number };

function validInput(input: Input) {
  return input && [input.held, input.pressed, input.released].every(n => Number.isInteger(n) && n >= 0 && n <= 3);
}

export class Rollback {
  private local = new Map<number, Input>();
  private remote = new Map<number, Input>();
  private snapshots = new Map<number, State>();
  private current = initial();
  private received = 0;
  private acknowledged = 0;
  private dirty = Infinity;
  private hashes = new Map<number, number>();
  rollbacks = 0;
  depth = 0;

  readonly slot: 0 | 1;
  constructor(slot: 0 | 1) {
    this.slot = slot;
    for (let i = 0; i < delay; i++) this.local.set(i, idle());
    this.snapshots.set(0, this.current);
  }

  get tick() { return this.current.tick; }
  get confirmed() { return Math.min(this.received, this.tick); }
  get stalled() { return this.tick - this.confirmed >= windowSize; }
  get state() {
    return this.current.result && this.confirmed < this.tick
      ? { ...this.current, result: null } : this.current;
  }

  receive(packet: Packet) {
    const { first, inputs, ack, hash } = packet;
    if (!Number.isSafeInteger(first) || first < 0 || !Array.isArray(inputs) ||
        !inputs.length || inputs.length > 16 || first + inputs.length > this.tick + retention ||
        !Number.isSafeInteger(ack) || ack < 0 || ack > this.tick + delay ||
        !inputs.every(validInput)) throw new Error('Invalid game packet');
    if (hash !== undefined && (!Number.isInteger(hash) || hash < 0 || hash > 0xffffffff)) {
      throw new Error('Invalid checksum');
    }
    this.acknowledged = Math.max(this.acknowledged, ack);
    for (let i = 0; i < inputs.length; i++) {
      const frame = first + i;
      if (frame < this.tick - retention) continue;
      const value = inputs[i];
      const prior = this.remote.get(frame);
      if (prior) {
        if (prior.held !== value.held || prior.pressed !== value.pressed || prior.released !== value.released) {
          throw new Error('Conflicting input');
        }
        continue;
      }
      this.remote.set(frame, { ...value });
      if (frame < this.tick) {
        const predicted = this.snapshots.get(frame)!.players[1-this.slot].held;
        if (value.held !== predicted || value.pressed || value.released) {
          this.dirty = Math.min(this.dirty, frame);
        }
      }
    }
    while (this.remote.has(this.received)) this.received++;
    if (hash !== undefined && ack >= this.tick - retention) this.hashes.set(ack, hash);
  }

  private advance() {
    const frame = this.tick;
    const local = this.local.get(frame)!;
    const remote = this.remote.get(frame) ?? { ...idle(), held: this.current.players[1-this.slot].held };
    const pair: Pair = this.slot === 0 ? [local, remote] : [remote, local];
    this.current = step(this.current, pair);
    this.snapshots.set(this.tick, this.current);
  }

  update(sample: () => Input) {
    if (this.dirty < this.tick) {
      const end = this.tick;
      this.depth = end - this.dirty;
      this.rollbacks++;
      this.current = this.snapshots.get(this.dirty)!;
      this.dirty = Infinity;
      while (this.tick < end && !this.current.result) this.advance();
    }
    if (!this.stalled && !this.current.result) {
      const frame = this.tick + delay;
      if (!this.local.has(frame)) this.local.set(frame, { ...sample() });
      this.advance();
    }
    for (const [frame, hash] of this.hashes) {
      if (frame > this.confirmed) continue;
      if (checksum(this.snapshots.get(frame)!) !== hash) throw new Error('Match out of sync');
      this.hashes.delete(frame);
    }
    const oldest = this.tick - retention;
    this.snapshots.delete(oldest-1);
    this.local.delete(oldest-1);
    this.remote.delete(oldest-1);
    if (this.acknowledged < oldest) throw new Error('Input history expired');
    const end = this.tick + delay;
    const first = Math.max(0, Math.min(end - 1, Math.max(end - 16, this.acknowledged - 2)));
    const inputs = [];
    for (let i = first; i < end; i++) inputs.push(this.local.get(i)!);
    return { first, inputs, ack: this.confirmed, hash: checksum(this.snapshots.get(this.confirmed)!) };
  }
}
