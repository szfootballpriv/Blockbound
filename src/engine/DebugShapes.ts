import * as THREE from 'three';

export interface ShownBox { x: number; y: number; z: number; halfWidth: number; height: number; /** Of the eyes above the feet, and where it looks. */ eye?: number; yaw?: number; pitch?: number; colour?: number }

/**
 * Lines drawn into the world for those who want to see how it is made up:
 * the box of everything that moves (vanilla F3+B) and the borders of the
 * chunks about one (F3+G).
 */
export class DebugShapes {
  readonly group = new THREE.Group();
  hitboxes = false;
  chunks = false;
  private readonly material = new THREE.LineBasicMaterial({ vertexColors: true });
  private readonly boxes = new THREE.LineSegments(new THREE.BufferGeometry(), this.material);
  private readonly grid = new THREE.LineSegments(new THREE.BufferGeometry(), this.material);
  private at = '';
  private pos: number[] = [];
  private col: number[] = [];
  constructor() { this.boxes.frustumCulled = this.grid.frustumCulled = false; this.group.add(this.boxes, this.grid); this.group.visible = false; }

  private line(ax: number, ay: number, az: number, bx: number, by: number, bz: number, c: number): void {
    const r = (c >> 16 & 255) / 255, g = (c >> 8 & 255) / 255, b = (c & 255) / 255;
    this.pos.push(ax, ay, az, bx, by, bz); this.col.push(r, g, b, r, g, b);
  }
  private box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number): void {
    for (const y of [y0, y1]) { this.line(x0, y, z0, x1, y, z0, c); this.line(x1, y, z0, x1, y, z1, c); this.line(x1, y, z1, x0, y, z1, c); this.line(x0, y, z1, x0, y, z0, c); }
    for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) this.line(x, y0, z, x, y1, z, c);
  }
  private fill(mesh: THREE.LineSegments, ox: number, oy: number, oz: number): void {
    mesh.geometry.dispose();
    const g = mesh.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos.map((v, i) => v - [ox, oy, oz][i % 3]), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    mesh.position.set(ox, oy, oz);
    this.pos = []; this.col = [];
  }

  /** Once a picture; `things` are asked for only when they are shown. */
  update(x: number, y: number, z: number, minY: number, maxY: number, things: () => Iterable<ShownBox>): void {
    this.group.visible = this.hitboxes || this.chunks;
    this.boxes.visible = this.hitboxes; this.grid.visible = this.chunks;
    const ox = Math.floor(x), oy = Math.floor(y), oz = Math.floor(z);
    if (this.hitboxes) {
      for (const t of things()) {
        const w = t.halfWidth;
        this.box(t.x - w, t.y, t.z - w, t.x + w, t.y + t.height, t.z + w, t.colour ?? 0xffffff);
        if (t.eye === undefined) continue;
        const e = t.y + t.eye;
        this.box(t.x - w, e - 0.01, t.z - w, t.x + w, e + 0.01, t.z + w, 0xff0000);
        const c = Math.cos(t.pitch ?? 0) * 2;
        this.line(t.x, e, t.z, t.x - Math.sin(t.yaw ?? 0) * c, e + Math.sin(t.pitch ?? 0) * 2, t.z - Math.cos(t.yaw ?? 0) * c, 0x0000ff);
      }
      this.fill(this.boxes, ox, oy, oz);
    }
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16), at = `${cx},${cz},${minY}`;
    if (this.chunks && at !== this.at) {
      // vanilla ChunkBorderRenderer: this chunk in yellow, its sections in blue, the corners of those about it in red.
      this.at = at;
      const X = cx * 16, Z = cz * 16;
      for (let i = -16; i <= 32; i += 16) for (let j = -16; j <= 32; j += 16) this.line(X + i, minY, Z + j, X + i, maxY, Z + j, 0xff0000);
      for (let i = 2; i < 16; i += 2) for (const [ax, az] of [[X + i, Z], [X + i, Z + 16], [X, Z + i], [X + 16, Z + i]]) this.line(ax, minY, az, ax, maxY, az, i % 4 ? 0xffff00 : 0x009b9b);
      for (let h = minY; h <= maxY; h += 2) {
        const c = h % 16 === 0 ? 0x4040ff : h % 8 === 0 ? 0x009b9b : 0xffff00;
        this.line(X, h, Z, X + 16, h, Z, c); this.line(X + 16, h, Z, X + 16, h, Z + 16, c); this.line(X + 16, h, Z + 16, X, h, Z + 16, c); this.line(X, h, Z + 16, X, h, Z, c);
      }
      this.fill(this.grid, X, oy, Z);
    }
  }
  dispose(): void { this.boxes.geometry.dispose(); this.grid.geometry.dispose(); this.material.dispose(); }
}
