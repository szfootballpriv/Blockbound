import * as THREE from 'three';

/** How far off a health plate can be read, and over the last blocks of which it fades. */
const FAR = 28, FADE = 6;
const W = 96, H = 26;

interface Plate {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  /** What is drawn on it now. */
  drawn: string;
  /** Health as the bar shows it: it slides after the real one, with what was just lost in white. */
  bar: number;
  used: boolean;
}

/** A heart, seven pixels wide: 1 rim, 2 red, 3 shine. */
const HEART = ['0110110', '1321221', '1222221', '1222221', '0122210', '0012100', '0001000'];
const INK = ['', '#2a0606', '#e3262b', '#ff9c94'];

/**
 * Health over the heads of the wildlife: a heart, how much is left of how
 * much, and a bar that runs from green to red. One plate to an animal near
 * enough to read it; hills and trees hide it like the animal itself.
 */
export class HealthPlates {
  readonly group = new THREE.Group();
  private readonly plates = new Map<number, Plate>();
  private readonly spare: Plate[] = [];
  private eye = { x: 0, y: 0, z: 0 };

  begin(eye: { x: number; y: number; z: number }): void {
    this.eye = eye;
    for (const p of this.plates.values()) p.used = false;
  }

  /** Whose plate says what now (for the tests). */
  shown(): Map<number, string> { return new Map([...this.plates].map(([id, p]) => [id, p.drawn.split('|')[0]])); }

  show(id: number, health: number, max: number, x: number, y: number, z: number, tall: number, young = false): void {
    const d = Math.hypot(x - this.eye.x, y - this.eye.y, z - this.eye.z);
    if (d > FAR) return;
    let p = this.plates.get(id);
    if (!p) { this.plates.set(id, p = this.spare.pop() ?? this.make()); p.bar = health; p.drawn = ''; }
    p.used = true;
    p.bar = health > p.bar ? health : Math.max(health, p.bar - Math.max(0.12, (p.bar - health) * 0.06));
    this.draw(p, health, max);
    // Larger on the great ones, and a little larger from afar so it stays legible.
    const s = (0.26 + Math.min(0.16, tall * 0.03)) * (young ? 0.62 : 1) * (1 + Math.max(0, d - 6) * 0.06);
    p.sprite.scale.set(s * W / H, s, 1);
    p.sprite.position.set(x, y + s * 0.5, z);
    p.sprite.material.opacity = Math.min(1, (FAR - d) / FADE);
    p.sprite.visible = true;
  }

  end(): void {
    for (const [id, p] of this.plates) if (!p.used) { p.sprite.visible = false; this.plates.delete(id); this.spare.push(p); }
  }

  private make(): Plate {
    const canvas = document.createElement('canvas');
    canvas.width = W * 4; canvas.height = H * 4;
    const map = new THREE.CanvasTexture(canvas);
    map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.anisotropy = 4;
    map.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: true, depthWrite: false, transparent: true, fog: false }));
    sprite.renderOrder = 5;
    this.group.add(sprite);
    return { sprite, canvas, drawn: '', bar: 0, used: true };
  }

  private draw(p: Plate, health: number, max: number): void {
    const full = 90, now = Math.round(health / max * full), was = Math.round(p.bar / max * full), text = `${health}/${max}`, key = `${text}|${was}`;
    if (key === p.drawn) return;
    p.drawn = key;
    const g = p.canvas.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, p.canvas.width, p.canvas.height);
    g.scale(4, 4);
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, W, H);
    g.font = "15px 'Minecraftish', 'Monocraft', ui-monospace, 'DejaVu Sans Mono', monospace"; g.textBaseline = 'middle';
    const wide = g.measureText(text).width, x0 = Math.round((W - wide - 17) / 2);
    HEART.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '0') { g.fillStyle = INK[Number(c)]; g.fillRect(x0 + x * 2, 2 + y * 2, 2, 2); } }));
    g.fillStyle = '#3a3a3a'; g.fillText(text, x0 + 18, 10);
    g.fillStyle = '#fff'; g.fillText(text, x0 + 17, 9);
    g.fillStyle = '#000'; g.fillRect(2, 18, full + 2, 6);
    g.fillStyle = '#f4f4f4'; g.fillRect(3, 19, was, 4);
    const k = health / max;
    g.fillStyle = k > 0.6 ? '#49b83c' : k > 0.3 ? '#e2b52c' : '#d8302a'; g.fillRect(3, 19, now, 4);
    g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(3, 19, now, 1);
    p.sprite.material.map!.needsUpdate = true;
  }
}
