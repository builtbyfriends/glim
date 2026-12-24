// Lower the buffer cost after sustained misses. Keep the simulation clock and
// the logical layout intact. A recovery needs eight clean seconds to avoid flapping.
export class PixelBudget {
  level = 0;
  slow = 0;
  fast = 0;
  cooldown = 0;

  get fraction(): number {
    return [1, 0.82, 0.67][this.level]!;
  }

  sample(fps: number): boolean {
    if (this.cooldown) {
      this.cooldown--;
      return false;
    }
    this.slow = fps < 43 ? this.slow + 1 : 0;
    this.fast = fps >= 57 ? this.fast + 1 : 0;
    const change = this.slow >= 2 && this.level < 2 ? 1 : this.fast >= 8 && this.level > 0 ? -1 : 0;
    if (!change) return false;
    this.level += change;
    this.slow = this.fast = 0;
    this.cooldown = change > 0 ? 5 : 2;
    return true;
  }
}
