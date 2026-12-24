import { program, setCamera, TO_CLIP, type Camera } from './gpu.ts'

const vertex = `#version 300 es
in vec2 aPosition;
in vec4 aLine;
in vec4 aColor;
out vec4 vColor;
out vec2 vEdge;
${TO_CLIP}
void main() {
  // Čára se rozšíří o bod na každou stranu, ve kterém její okraj plynule zmizí.
  float thick = aLine.z * uView.z;
  float reach = aLine.w == 0.0 ? 0.0 : thick + 1.0;
  gl_Position = clip(aPosition * uView.z + uView.xy + aLine.xy * aLine.w * reach);
  vEdge = aLine.w == 0.0 ? vec2(0.0, 8.0) : vec2(aLine.w * reach, thick);
  vColor = aColor;
}`

const fragment = `#version 300 es
precision mediump float;
in vec4 vColor;
in vec2 vEdge;
out vec4 color;
void main() {
  float a = vColor.a * clamp(vEdge.y + 0.5 - abs(vEdge.x), 0.0, 1.0);
  color = vec4(vColor.rgb * a, a);
}`

const FLOATS = 10
type Point = readonly [number, number]

/** Jednobarevné plochy a čáry: podlaha, náhledy stavby, obrysy. Do karty se nahrají jen po změně. */
export class Shapes {
  private list: number[] = []
  private count = 0
  private dirty = false
  private vao: WebGLVertexArrayObject | null = null
  private buffer: WebGLBuffer | null = null
  private program: WebGLProgram | null = null

  init(gl: WebGL2RenderingContext, shared: WebGLProgram): void {
    this.program = shared
    this.vao = gl.createVertexArray()
    this.buffer = gl.createBuffer()
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    for (const [name, size, offset] of [['aPosition', 2, 0], ['aLine', 4, 2], ['aColor', 4, 6]] as const) {
      const at = gl.getAttribLocation(shared, name)
      gl.enableVertexAttribArray(at)
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, FLOATS * 4, offset * 4)
    }
    this.dirty = true
  }

  static program(gl: WebGL2RenderingContext): WebGLProgram {
    return program(gl, vertex, fragment)
  }

  clear(): this {
    this.list.length = 0
    this.dirty = true
    return this
  }

  private vertex(p: Point, nx: number, ny: number, half: number, side: number, color: number, alpha: number): void {
    this.list.push(p[0], p[1], nx, ny, half, side, (color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, alpha)
  }

  /** Vypouklý mnohoúhelník. */
  fill(points: Point[], color: number, alpha = 1): this {
    for (let i = 2; i < points.length; i++) for (const p of [points[0], points[i - 1], points[i]]) this.vertex(p, 0, 0, 0, 0, color, alpha)
    this.dirty = true
    return this
  }

  line(points: Point[], color: number, width: number, closed = false, alpha = 1): this {
    const half = width / 2
    for (let i = closed ? 0 : 1; i < points.length; i++) {
      const a = points[(i + points.length - 1) % points.length]
      const b = points[i]
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
      const d = Math.hypot(dx, dy) || 1
      const [nx, ny] = [-dy / d, dx / d]
      for (const [p, side] of [[a, 1], [b, 1], [b, -1], [a, 1], [b, -1], [a, -1]] as const) this.vertex(p, nx, ny, half, side, color, alpha)
    }
    this.dirty = true
    return this
  }

  ellipse(x: number, y: number, rx: number, ry: number): Point[] {
    return Array.from({ length: 24 }, (_, k): Point => [x + rx * Math.cos((k / 12) * Math.PI), y + ry * Math.sin((k / 12) * Math.PI)])
  }

  draw(gl: WebGL2RenderingContext, camera: Camera): void {
    if (this.dirty) {
      this.dirty = false
      this.count = this.list.length / FLOATS
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.list), gl.STATIC_DRAW)
    }
    if (this.count === 0) return
    gl.useProgram(this.program)
    setCamera(gl, this.program!, camera)
    gl.bindVertexArray(this.vao)
    gl.drawArrays(gl.TRIANGLES, 0, this.count)
  }
}
