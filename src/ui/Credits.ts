import './credits.css';

/**
 * What one reads after the dragon (vanilla's End Poem and credits, in words
 * of this game's own): two who have watched all along talk about the player
 * over a sky that goes from the End's night to a morning. Holding Space, a
 * click or a finger makes it run; Escape or the button ends it.
 */
type Line = [who: 'a' | 'b' | 'h' | 't' | 'gap', text: string];
const TALK = (name: string): Line[] => [
  ['a', 'It is quiet now. Listen. That is what an island sounds like when nothing circles it.'],
  ['b', `${name} is still standing there, with ash on both hands.`],
  ['a', 'They always wait a moment. As if somebody had to tell them that it is over.'],
  ['b', 'Shall we?'],
  ['a', 'Not yet. I want to remember how it began. A meadow, and a tree, and a fist.'],
  ['b', 'And a first night in a hole in the ground, with one torch, counting the sounds outside.'],
  ['a', 'They thought it was dark in there. They had no idea how much light one torch is.'],
  ['gap', ''],
  ['b', 'Do you know what I liked best? Not the diamonds. Not even the wings.'],
  ['a', 'Tell me.'],
  ['b', 'The bridge. The one that led nowhere they had to be. They built it only to see the river from above.'],
  ['a', 'Yes. Nothing in the whole world asked for that bridge.'],
  ['b', 'That is how you can tell somebody is there.'],
  ['gap', ''],
  ['a', `Do you think ${name} knows that all of it is made of numbers?`],
  ['b', 'I think they found out early and decided that it did not matter. A song is only air, and still they stop to listen.'],
  ['a', 'The sheep was numbers. They gave it a name.'],
  ['b', 'The house was numbers. They came home to it.'],
  ['gap', ''],
  ['a', 'And the dragon?'],
  ['b', 'The dragon was a question. It was never the kind one answers with a sword.'],
  ['a', 'What did it ask?'],
  ['b', 'The same as every door. Whether they would go on without knowing what comes after.'],
  ['a', 'And here they are.'],
  ['b', 'Here they are.'],
  ['gap', ''],
  ['a', 'There is no more after this. We should say so. They have earned it.'],
  ['b', 'There is no more that somebody put there for them. That is not the same thing.'],
  ['a', 'Then say it your way.'],
  ['b', `${name}. Behind you there is a whole world that has been waiting, with everything in it the way you left it: the half wall, the chest you meant to tidy, the field that is ripe by now.`],
  ['b', 'It is not finished. It was never meant to be. It was meant to be yours.'],
  ['a', 'The sun is coming up over there.'],
  ['b', 'It does that. It does it every time.'],
  ['a', 'Go and see.'],
];
const MADE: Line[] = [
  ['h', 'BLOCKBOUND'],
  ['t', 'A world of blocks in the browser'],
  ['gap', ''],
  ['h', 'The game'],
  ['t', 'Every texture, model, map and building was made for this game'],
  ['t', 'Worlds, creatures, redstone, minigames and servers'],
  ['gap', ''],
  ['h', 'Built with'],
  ['t', 'TypeScript'], ['t', 'three.js'], ['t', 'Vite'], ['t', 'Node.js and PostgreSQL'],
  ['gap', ''],
  ['h', 'Sounds and music'],
  ['t', 'Mixed from free recordings of many people'],
  ['t', 'Each of them is named under Options, Music & Sounds, Credits'],
  ['gap', ''],
  ['h', 'Inspired by'],
  ['t', 'Minecraft: Java Edition, by Mojang Studios'],
  ['t', 'MC Championship, by Noxcrew'],
  ['t', 'BLOCKBOUND is a game of its own and not connected with either'],
  ['gap', ''],
  ['h', 'And with'],
  ['t', 'you, who came all the way here'],
];

export class CreditsScreen {
  private readonly root = document.createElement('div');
  private raf = 0;
  private done: (() => void) | null = null;
  private fast = false;
  constructor(private readonly parent: HTMLElement) {
    this.root.className = 'end-credits hidden';
    this.root.dataset.testid = 'credits';
  }
  get open(): boolean { return this.done !== null; }

  /** `talk`: with the words of the two before the names. */
  show(name: string, talk: boolean, done: () => void): void {
    this.hide();
    this.done = done;
    this.root.innerHTML = '<canvas></canvas><div class="roll"></div><button class="btn" type="button">Skip</button>';
    const roll = this.root.querySelector<HTMLElement>('.roll')!, canvas = this.root.querySelector('canvas')!;
    for (const [who, text] of [...(talk ? [...TALK(name), ['gap', ''], ['gap', '']] as Line[] : []), ...MADE]) {
      const p = document.createElement('p');
      p.className = who; p.textContent = text;
      roll.append(p);
    }
    this.root.querySelector('button')!.addEventListener('click', (e) => { e.stopPropagation(); this.end(); });
    this.root.classList.remove('hidden');
    this.parent.append(this.root);
    for (const t of ['pointerdown', 'pointerup', 'pointercancel'] as const) this.root.addEventListener(t, this.press);
    window.addEventListener('keydown', this.key, true);
    window.addEventListener('keyup', this.key, true);
    const g = canvas.getContext('2d')!, stars = Array.from({ length: 260 }, () => ({ x: Math.random(), y: Math.random(), z: 0.25 + Math.random() ** 2 * 0.75, t: Math.random() * 6.3 }));
    const blocks = Array.from({ length: 14 }, () => ({ x: Math.random(), y: Math.random() * 1.3, s: 0.5 + Math.random(), a: Math.random() * 6.3, v: (Math.random() - 0.5) * 0.0004, c: ['#8f8a63', '#a9a172', '#6d4a86', '#3e2a52', '#5c8f3f', '#8a6242'][Math.floor(Math.random() * 6)] }));
    let y = 0, last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(100, now - last) / 1000, h = this.root.clientHeight, w = this.root.clientWidth, length = roll.scrollHeight + h;
      last = now;
      // (About as quick as one reads; eight times that while held.)
      y += dt * Math.max(22, h * 0.045) * (this.fast ? 8 : 1);
      roll.style.transform = `translate(-50%, ${h - y}px)`;
      this.paint(g, canvas, w, h, Math.min(1, y / length), now / 1000, stars, blocks);
      if (y >= length + h * 0.15) { this.end(); return; }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  private paint(g: CanvasRenderingContext2D, canvas: HTMLCanvasElement, w: number, h: number, k: number, t: number, stars: { x: number; y: number; z: number; t: number }[], blocks: { x: number; y: number; s: number; a: number; v: number; c: string }[]): void {
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const mix = (a: number[], b: number[], f: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * f)).join(',')})`;
    const dawn = Math.max(0, (k - 0.35) / 0.65) ** 1.4, sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, mix([9, 6, 16], [34, 52, 104], dawn));
    sky.addColorStop(0.6, mix([22, 14, 34], [122, 104, 148], dawn));
    sky.addColorStop(1, mix([30, 18, 44], [236, 158, 104], dawn));
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    for (const s of stars) {
      const py = ((s.y - k * 1.6 * s.z) % 1 + 1) % 1, size = Math.max(1, Math.round(s.z * h / 320));
      g.globalAlpha = (1 - dawn * 0.9) * (0.45 + 0.4 * Math.sin(t * 1.3 + s.t)) * s.z;
      g.fillStyle = s.t > 5 ? '#d9b6ff' : '#fff';
      g.fillRect(Math.round(s.x * w), Math.round(py * h), size, size);
    }
    // Crumbs of the island drift up past the words.
    for (const b of blocks) {
      const side = h * 0.03 * b.s, py = (b.y - k * 2.2 * b.s) % 1.3, px = b.x < 0.5 ? b.x * 0.5 : 0.75 + (b.x - 0.5) * 0.5;
      g.save();
      g.globalAlpha = 0.5;
      g.translate(px * w, (py < -0.1 ? py + 1.3 : py) * h); g.rotate(b.a + t * b.v * 400);
      g.fillStyle = b.c; g.fillRect(-side / 2, -side / 2, side, side);
      g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(-side / 2, -side / 2, side, side * 0.28);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(-side / 2, side * 0.2, side, side * 0.3);
      g.restore();
    }
    g.globalAlpha = 1;
  }

  private readonly press = (e: Event): void => { if ((e.target as HTMLElement).tagName !== 'BUTTON') this.fast = e.type === 'pointerdown'; };
  private readonly key = (e: KeyboardEvent): void => {
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.code === 'Space') this.fast = e.type === 'keydown';
    else if (e.code === 'Escape' && e.type === 'keydown') this.end();
  };
  private end(): void { const done = this.done; this.hide(); done?.(); }
  hide(): void {
    if (!this.done) return;
    this.done = null;
    this.fast = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.key, true);
    window.removeEventListener('keyup', this.key, true);
    this.root.classList.add('hidden');
    this.root.remove();
  }
}
