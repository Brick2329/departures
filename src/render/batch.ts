import { Buffer, BufferUsage, Geometry, GlProgram, Mesh, Shader, Texture, UniformGroup, type TextureSource } from 'pixi.js'
import type { Atlas, Frame } from './atlas.ts'

/** Kolik stránek atlasu umí shader najednou, víc textur prohlížeče nezaručují. */
export const MAX_PAGES = 16
const FLOATS = 6

const vertex = `#version 300 es
in vec2 aPosition;
in vec2 aUV;
in vec2 aInfo;
out vec2 vUV;
flat out int vPage;
out float vAlpha;
uniform vec3 uView;
uniform vec2 uSize;
void main() {
  vec2 p = (aPosition * uView.z + uView.xy) / uSize * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  vUV = aUV;
  vPage = int(aInfo.x + 0.5);
  vAlpha = aInfo.y;
}`

const fragment = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUV;
flat in int vPage;
in float vAlpha;
out vec4 color;
${Array.from({ length: MAX_PAGES }, (_, i) => `uniform sampler2D uPage${i};`).join('\n')}
void main() {
  vec2 dx = dFdx(vUV);
  vec2 dy = dFdy(vUV);
  vec4 c;
  ${Array.from({ length: MAX_PAGES }, (_, i) => `${i ? 'else ' : ''}if (vPage == ${i}) c = textureGrad(uPage${i}, vUV, dx, dy);`).join('\n  ')}
  color = c * vAlpha;
}`

/**
 * Všechny obrázky scény jedním voláním, v pořadí, v jakém se přidaly. Obecné sprity PixiJS by se při
 * každé změně pořadí skládaly znovu, tady se jen přepíše jedno pole čísel.
 */
export class Batch {
  readonly mesh: Mesh<Geometry, Shader>
  count = 0
  private data = new Float32Array(0)
  private capacity = 0
  private readonly vertices: Buffer
  private readonly geometry: Geometry
  private readonly indices: Buffer
  private readonly view = new UniformGroup({
    uView: { value: new Float32Array([0, 0, 1]), type: 'vec3<f32>' },
    uSize: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
  })
  private readonly shader: Shader
  private pages = 0

  constructor() {
    this.vertices = new Buffer({ data: new Float32Array(4), usage: BufferUsage.VERTEX | BufferUsage.COPY_DST, shrinkToFit: false })
    this.indices = new Buffer({ data: new Uint32Array(6), usage: BufferUsage.INDEX | BufferUsage.COPY_DST, shrinkToFit: false })
    const stride = FLOATS * 4
    this.geometry = new Geometry({
      attributes: {
        aPosition: { buffer: this.vertices, format: 'float32x2', stride, offset: 0 },
        aUV: { buffer: this.vertices, format: 'float32x2', stride, offset: 8 },
        aInfo: { buffer: this.vertices, format: 'float32x2', stride, offset: 16 },
      },
      indexBuffer: this.indices,
    })
    const resources: Record<string, TextureSource | UniformGroup> = { view: this.view }
    for (let i = 0; i < MAX_PAGES; i++) resources[`uPage${i}`] = Texture.EMPTY.source
    this.shader = new Shader({ glProgram: GlProgram.from({ vertex, fragment, name: 'departures' }), resources })
    this.mesh = new Mesh({ geometry: this.geometry, shader: this.shader })
    this.reserve(4096)
  }

  private reserve(quads: number): void {
    if (quads <= this.capacity) return
    this.capacity = Math.max(quads, this.capacity * 2)
    const data = new Float32Array(this.capacity * FLOATS * 4)
    data.set(this.data)
    this.data = data
    const index = new Uint32Array(this.capacity * 6)
    for (let i = 0; i < this.capacity; i++) index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6)
    this.indices.data = index
    this.vertices.data = data
  }

  begin(): void {
    this.count = 0
  }

  /** Přidá obrázek s počátkem v bodě světa, zrcadlí ho kolem svislé osy. */
  put(f: Frame, x: number, y: number, mirror = false, alpha = 1): void {
    if (f.w === 0) return
    if (this.count === this.capacity) this.reserve(this.count + 1)
    const d = this.data
    let o = this.count++ * FLOATS * 4
    const left = mirror ? x - f.x - f.w : x + f.x
    const right = left + f.w
    const top = y + f.y
    const bottom = top + f.h
    const u0 = mirror ? f.u1 : f.u0
    const u1 = mirror ? f.u0 : f.u1
    d[o++] = left; d[o++] = top; d[o++] = u0; d[o++] = f.v0; d[o++] = f.page; d[o++] = alpha
    d[o++] = right; d[o++] = top; d[o++] = u1; d[o++] = f.v0; d[o++] = f.page; d[o++] = alpha
    d[o++] = right; d[o++] = bottom; d[o++] = u1; d[o++] = f.v1; d[o++] = f.page; d[o++] = alpha
    d[o++] = left; d[o++] = bottom; d[o++] = u0; d[o++] = f.v1; d[o++] = f.page; d[o] = alpha
  }

  /** Pošle hotový snímek na grafickou kartu. */
  end(atlas: Atlas, x: number, y: number, scale: number, width: number, height: number): void {
    atlas.upload()
    for (; this.pages < Math.min(MAX_PAGES, atlas.pages.length); this.pages++) {
      this.shader.resources[`uPage${this.pages}`] = atlas.pages[this.pages].source
    }
    const v = this.view.uniforms.uView as Float32Array
    v[0] = x
    v[1] = y
    v[2] = scale
    const s = this.view.uniforms.uSize as Float32Array
    s[0] = width
    s[1] = height
    this.view.update()
    // Nahrát i kreslit jen zaplněnou část.
    this.vertices.update(this.count * FLOATS * 16)
    this.geometry.indexCount = this.count * 6
    this.mesh.visible = this.count > 0
  }
}
