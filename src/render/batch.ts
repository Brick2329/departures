import { PAGE, type Atlas, type Frame } from './atlas.ts'
import { program, setCamera, TO_CLIP, type Camera } from './gpu.ts'

/** Jeden obrázek: poloha a rozměr (4× float), výřez v textuře (4× uint16), stránka a krytí (2× uint8). */
const BYTES = 28

const vertex = `#version 300 es
in vec4 aRect;
in vec4 aCut;
in vec2 aInfo;
out vec3 vUV;
flat out float vAlpha;
${TO_CLIP}
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = clip((aRect.xy + aRect.zw * corner) * uView.z + uView.xy);
  vUV = vec3(mix(aCut.xy, aCut.zw, corner) / ${PAGE}.0, aInfo.x);
  vAlpha = aInfo.y / 255.0;
}`

const fragment = `#version 300 es
precision mediump float;
precision mediump sampler2DArray;
in highp vec3 vUV;
flat in float vAlpha;
out vec4 color;
uniform sampler2DArray uPages;
void main() { color = texture(uPages, vUV) * vAlpha; }`

/** Všechny obrázky scény jedním voláním, v pořadí, v jakém se přidaly. */
export class Batch {
  count = 0
  private capacity = 0
  private bytes = new ArrayBuffer(0)
  private floats = new Float32Array(0)
  private shorts = new Uint16Array(0)
  private octets = new Uint8Array(0)
  /** Kolik místa má buffer na kartě. */
  private room = 0
  private program: WebGLProgram | null = null
  private vao: WebGLVertexArrayObject | null = null
  private buffer: WebGLBuffer | null = null

  constructor() {
    this.reserve(4096)
  }

  init(gl: WebGL2RenderingContext): void {
    const p = this.program = program(gl, vertex, fragment)
    this.vao = gl.createVertexArray()
    this.buffer = gl.createBuffer()
    this.room = 0
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    for (const [name, size, type, offset] of [['aRect', 4, gl.FLOAT, 0], ['aCut', 4, gl.UNSIGNED_SHORT, 16], ['aInfo', 2, gl.UNSIGNED_BYTE, 24]] as const) {
      const at = gl.getAttribLocation(p, name)
      gl.enableVertexAttribArray(at)
      gl.vertexAttribPointer(at, size, type, false, BYTES, offset)
      gl.vertexAttribDivisor(at, 1)
    }
  }

  private reserve(quads: number): void {
    this.capacity = Math.max(quads, this.capacity * 2)
    const old = this.octets
    this.bytes = new ArrayBuffer(this.capacity * BYTES)
    this.floats = new Float32Array(this.bytes)
    this.shorts = new Uint16Array(this.bytes)
    this.octets = new Uint8Array(this.bytes)
    this.octets.set(old)
  }

  begin(): void {
    this.count = 0
  }

  /** Přidá obrázek s počátkem v bodě světa, zrcadlí ho kolem svislé osy. */
  put(f: Frame, x: number, y: number, mirror = false, alpha = 1): void {
    if (f.w === 0) return
    if (this.count === this.capacity) this.reserve(this.count + 1)
    const at = this.count++ * BYTES
    const d = at >> 2
    const s = (at >> 1) + 8
    this.floats[d] = mirror ? x - f.x - f.w : x + f.x
    this.floats[d + 1] = y + f.y
    this.floats[d + 2] = f.w
    this.floats[d + 3] = f.h
    this.shorts[s] = mirror ? f.u1 : f.u0
    this.shorts[s + 1] = f.v0
    this.shorts[s + 2] = mirror ? f.u0 : f.u1
    this.shorts[s + 3] = f.v1
    this.octets[at + 24] = f.page
    this.octets[at + 25] = alpha * 255
  }

  /** Pošle snímek na grafickou kartu a nakreslí ho. */
  draw(gl: WebGL2RenderingContext, atlas: Atlas, camera: Camera): void {
    atlas.upload(gl)
    if (this.count === 0) return
    gl.useProgram(this.program)
    setCamera(gl, this.program!, camera)
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    // Nové místo v paměti každý snímek, aby karta nečekala, až dokreslí ten předchozí.
    this.room = Math.max(this.room, this.capacity * BYTES)
    gl.bufferData(gl.ARRAY_BUFFER, this.room, gl.STREAM_DRAW)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.octets, 0, this.count * BYTES)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count)
  }
}
