import { config, idle, TAP, SLAM } from '../../packages/simulation/index.ts';

export class Controls {
  private input = idle();
  private pointer?: { id: number; x: number; y: number; tick: number; swipe: boolean };
  private keys = 0;

  private update() {
    const held = this.keys | (this.pointer ? this.pointer.swipe ? SLAM : TAP : 0);
    this.input.pressed |= held & ~this.input.held;
    this.input.released |= this.input.held & ~held;
    this.input.held = held;
  }

  key(bit: number, down: boolean, repeat = false) {
    if (repeat) return;
    this.keys = down ? this.keys | bit : this.keys & ~bit;
    this.update();
  }

  start(id: number, x: number, y: number, tick: number, slam = false) {
    if (this.pointer) return false;
    this.pointer = { id, x, y, tick, swipe: slam };
    this.update();
    return true;
  }

  move(id: number, x: number, y: number, tick: number) {
    const p = this.pointer;
    if (!p || p.id !== id || tick - p.tick >= config.tap) return;
    const dy = y - p.y;
    if (dy >= config.swipe && dy > Math.abs(x - p.x)) {
      p.swipe = true;
      this.update();
    }
  }

  end(id: number) {
    if (this.pointer?.id !== id) return;
    this.pointer = undefined;
    this.update();
  }

  clear() {
    this.pointer = undefined;
    this.keys = 0;
    this.update();
    this.input.pressed = 0;
  }

  sample() {
    const current = this.input;
    this.input = { ...idle(), held: current.held };
    return current;
  }
}
