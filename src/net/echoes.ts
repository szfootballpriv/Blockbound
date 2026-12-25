/** What was heard and seen here at once comes again from the server, which tells everyone near: it must not be heard twice. */
export class Echoes {
  private all: { what: string; x: number; y: number; z: number; r: number; n: number }[] = [];

  /** This was shown already, with the player's counted message `n`; the server may see the place `r` blocks off. */
  expect(what: string, x: number, y: number, z: number, n: number, r = 0.01): void { this.all.push({ what, x, y, z, r, n }); }

  /** Is this the echo of something shown already? Then it is used up. */
  is(what: string, x: number, y: number, z: number): boolean {
    if (!this.all.length) return false;
    const i = this.all.findIndex((e) => e.what === what && Math.abs(e.x - x) <= e.r && Math.abs(e.y - y) <= e.r && Math.abs(e.z - z) <= e.r);
    if (i < 0) return false;
    this.all.splice(i, 1);
    return true;
  }

  /** The server has dealt with the first `n`: what has not come back by now never will. */
  done(n: number): void { if (this.all.length && this.all.some((e) => e.n <= n)) this.all = this.all.filter((e) => e.n > n); }
  clear(): void { this.all = []; }
}
