import { BufferGeometry, Color, Float32BufferAttribute, Matrix4, Vector3 } from 'three';

export const KIND = { plain: 0, windows: 1, emissive: 2, rock: 3, glow: 4, plant: 5 } as const;
type V3 = [number, number, number];

/** Collects flat-shaded, vertex-coloured faces into one draw call. */
export class GeoBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private colr: number[] = [];
  private data: number[] = [];
  private stack = [new Matrix4()];
  private flips = [false]; // whether each matrix mirrors, which turns triangles inside out
  color = new Color(1, 1, 1);
  kind: number = KIND.plain;
  seed = 0;

  paint(hex: string, strength = 1, kind: number = KIND.plain, seed = 0) {
    this.color.set(hex).multiplyScalar(strength);
    this.kind = kind;
    this.seed = seed;
    return this;
  }

  with(m: Matrix4, fn: () => void) {
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m));
    this.flips.push(this.stack[this.stack.length - 1].determinant() < 0);
    fn();
    this.flips.pop();
    this.stack.pop();
  }

  /** `normals` overrides flat shading for round parts. */
  tri(a: V3, b: V3, c: V3, normals?: [V3, V3, V3]) {
    // plain numbers instead of vector objects: the city calls this tens of thousands of times at startup
    const m = this.stack[this.stack.length - 1].elements;
    const flip = this.flips[this.flips.length - 1];
    if (flip) [b, c] = [c, b];
    const { pos, nor } = this;
    const at = pos.length;
    for (const [x, y, z] of [a, b, c]) {
      pos.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
    }
    const ux = pos[at + 3] - pos[at], uy = pos[at + 4] - pos[at + 1], uz = pos[at + 5] - pos[at + 2];
    const vx = pos[at + 6] - pos[at], vy = pos[at + 7] - pos[at + 1], vz = pos[at + 8] - pos[at + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l < 1e-6) {
      pos.length = at; // no surface
      return;
    }
    nx /= l;
    ny /= l;
    nz /= l;
    const { r, g, b: blue } = this.color;
    for (let i = 0; i < 3; i++) {
      if (normals) {
        const [x, y, z] = normals[flip && i ? 3 - i : i];
        const qx = m[0] * x + m[4] * y + m[8] * z, qy = m[1] * x + m[5] * y + m[9] * z, qz = m[2] * x + m[6] * y + m[10] * z;
        const q = Math.sqrt(qx * qx + qy * qy + qz * qz) || 1;
        nor.push(qx / q, qy / q, qz / q);
      } else nor.push(nx, ny, nz);
      this.colr.push(r, g, blue);
      this.data.push(this.kind, this.seed);
    }
  }

  quad(a: V3, b: V3, c: V3, d: V3) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }

  /** Box by centre and size; `taper` scales the top. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, taper = 1) {
    const [a, b, e] = [w / 2, h / 2, d / 2];
    const [ta, te] = [a * taper, e * taper];
    const p = (sx: number, sy: number, sz: number): V3 =>
      sy > 0 ? [x + sx * ta, y + b, z + sz * te] : [x + sx * a, y - b, z + sz * e];
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1));
    this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1));
    this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1));
    this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1));
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1));
    this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1));
  }

  /** Triangle whose winding is chosen so that it faces away from `inside`. */
  private outward(inside: V3, a: V3, b: V3, c: V3) {
    const n = new Vector3(...b).sub(new Vector3(...a)).cross(new Vector3(...c).sub(new Vector3(...a)));
    const d = new Vector3(...a).add(new Vector3(...b)).add(new Vector3(...c)).divideScalar(3).sub(new Vector3(...inside));
    if (n.dot(d) >= 0) this.tri(a, b, c);
    else this.tri(a, c, b);
  }

  /** Skin between convex cross-sections that share a point count. */
  loft(sections: V3[][], caps = true, shade?: (section: number, side: number) => void) {
    const n = sections[0].length;
    const centre = (pts: V3[]): V3 => [0, 1, 2].map((k) => pts.reduce((t, p) => t + p[k], 0) / pts.length) as V3;
    for (let s = 0; s < sections.length - 1; s++) {
      const inside = centre([...sections[s], ...sections[s + 1]]);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        shade?.(s, i);
        this.outward(inside, sections[s][i], sections[s][j], sections[s + 1][j]);
        this.outward(inside, sections[s][i], sections[s + 1][j], sections[s + 1][i]);
      }
    }
    if (!caps) return;
    const middle = centre(sections.flat());
    for (const end of [sections[0], sections[sections.length - 1]]) {
      for (let i = 1; i < n - 1; i++) this.outward(middle, end[0], end[i], end[i + 1]);
    }
  }

  /** Surface of revolution around Y from [radius, height] points (outside is on the right going up). */
  lathe(profile: [number, number][], segments: number, shade?: (row: number) => void) {
    for (let r = 0; r < profile.length - 1; r++) {
      shade?.(r);
      for (let i = 0; i < segments; i++) {
        const [a, b] = [(i / segments) * Math.PI * 2, ((i + 1) / segments) * Math.PI * 2];
        const p = (k: number, t: number): V3 => [Math.sin(t) * profile[k][0], profile[k][1], Math.cos(t) * profile[k][0]];
        const dr = profile[r + 1][0] - profile[r][0];
        const dh = profile[r + 1][1] - profile[r][1];
        const nr = (t: number): V3 => [Math.sin(t) * dh, -dr, Math.cos(t) * dh];
        this.tri(p(r, a), p(r, b), p(r + 1, b), [nr(a), nr(b), nr(b)]);
        this.tri(p(r, a), p(r + 1, b), p(r + 1, a), [nr(a), nr(b), nr(a)]);
      }
    }
  }

  build(outline = false) {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.colr, 3));
    g.setAttribute('aData', new Float32BufferAttribute(this.data, 2));
    if (outline) g.setAttribute('aSmooth', new Float32BufferAttribute(this.smoothNormals(), 3));
    return g;
  }

  /** Averages normals of coincident points, otherwise the ink hull tears open at hard edges. */
  private smoothNormals() {
    const sum = new Map<number, V3>();
    // millimetres, 17 bits per axis packed into one number
    const mm = (v: number) => Math.round(v * 1000) + 65536;
    const key = (i: number) => (mm(this.pos[i]) * 131072 + mm(this.pos[i + 1])) * 131072 + mm(this.pos[i + 2]);
    for (let i = 0; i < this.pos.length; i += 3) {
      const s = sum.get(key(i)) ?? [0, 0, 0];
      for (let k = 0; k < 3; k++) s[k] += this.nor[i + k];
      sum.set(key(i), s);
    }
    const out: number[] = [];
    for (let i = 0; i < this.pos.length; i += 3) {
      const s = sum.get(key(i))!;
      const l = Math.hypot(...s) || 1;
      out.push(s[0] / l, s[1] / l, s[2] / l);
    }
    return out;
  }
}
