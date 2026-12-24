/** Přeloží dvojici shaderů. */
export function program(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const p = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, source)
    gl.compileShader(s)
    gl.attachShader(p, s)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(gl.getProgramInfoLog(p) || gl.getAttachedShaders(p)!.map((s) => gl.getShaderInfoLog(s)).join('\n'))
  }
  return p
}

/** Posun a přiblížení světa v bodech displeje a velikost plátna. */
export interface Camera { x: number; y: number; scale: number; width: number; height: number }

/** Převod bodu displeje na souřadnice WebGL, společný pro všechny shadery. */
export const TO_CLIP = `
uniform vec3 uView;
uniform vec2 uSize;
vec4 clip(vec2 p) { p = p / uSize * 2.0 - 1.0; return vec4(p.x, -p.y, 0.0, 1.0); }`

export function setCamera(gl: WebGL2RenderingContext, p: WebGLProgram, c: Camera): void {
  gl.uniform3f(gl.getUniformLocation(p, 'uView'), c.x, c.y, c.scale)
  gl.uniform2f(gl.getUniformLocation(p, 'uSize'), c.width, c.height)
}
