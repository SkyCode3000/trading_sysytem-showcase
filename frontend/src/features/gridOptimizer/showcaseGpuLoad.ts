const CANVAS_SIZE = 1536
const DRAWS_PER_FRAME = 5

const vertexShaderSource = `#version 300 es
in vec2 a_position;

void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`

const fragmentShaderSource = `#version 300 es
precision highp float;

uniform float u_time;
out vec4 outColor;

void main() {
  vec2 uv = gl_FragCoord.xy / vec2(${CANVAS_SIZE.toFixed(1)}, ${CANVAS_SIZE.toFixed(1)});
  vec3 value = vec3(uv, 0.35);
  for (int i = 0; i < 420; i++) {
    float phase = float(i) * 0.013 + u_time;
    value = abs(sin(value.yzx * 1.912 + vec3(phase, phase * 0.71, phase * 1.37)));
    value += vec3(dot(value, vec3(0.23, 0.41, 0.36))) * 0.006;
  }
  outColor = vec4(value, 1.0);
}
`

const isAutomatedBrowser = () =>
  typeof navigator !== 'undefined' && navigator.webdriver

const createShader = (
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
) => {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

export const startShowcaseGpuLoad = (durationMs: number) => {
  if (
    durationMs <= 0 ||
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    isAutomatedBrowser()
  ) {
    return () => {}
  }

  const canvas = document.createElement('canvas')
  canvas.width = CANVAS_SIZE
  canvas.height = CANVAS_SIZE
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText =
    'position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0;pointer-events:none;z-index:-1;'
  document.body.appendChild(canvas)

  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    failIfMajorPerformanceCaveat: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
    stencil: false,
  })
  if (!gl) {
    canvas.remove()
    return () => {}
  }

  const vertexShader = createShader(gl, gl.VERTEX_SHADER, vertexShaderSource)
  const fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, fragmentShaderSource)
  const program = gl.createProgram()
  if (!vertexShader || !fragmentShader || !program) {
    if (vertexShader) gl.deleteShader(vertexShader)
    if (fragmentShader) gl.deleteShader(fragmentShader)
    canvas.remove()
    return () => {}
  }

  gl.attachShader(program, vertexShader)
  gl.attachShader(program, fragmentShader)
  gl.linkProgram(program)
  gl.deleteShader(vertexShader)
  gl.deleteShader(fragmentShader)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    canvas.remove()
    return () => {}
  }

  const positionLocation = gl.getAttribLocation(program, 'a_position')
  const timeLocation = gl.getUniformLocation(program, 'u_time')
  const buffer = gl.createBuffer()
  const vao = gl.createVertexArray()
  if (!buffer || !vao || positionLocation < 0 || !timeLocation) {
    if (buffer) gl.deleteBuffer(buffer)
    if (vao) gl.deleteVertexArray(vao)
    gl.deleteProgram(program)
    canvas.remove()
    return () => {}
  }

  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  )
  gl.enableVertexAttribArray(positionLocation)
  gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0)
  gl.viewport(0, 0, CANVAS_SIZE, CANVAS_SIZE)
  gl.useProgram(program)

  let running = true
  let frameId = 0
  const startedAt = window.performance.now()

  const stop = () => {
    if (!running) return
    running = false
    if (frameId) window.cancelAnimationFrame(frameId)
    gl.deleteBuffer(buffer)
    gl.deleteVertexArray(vao)
    gl.deleteProgram(program)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    canvas.remove()
  }

  const draw = (now: number) => {
    if (!running || now - startedAt >= durationMs) {
      stop()
      return
    }
    for (let drawIndex = 0; drawIndex < DRAWS_PER_FRAME; drawIndex += 1) {
      gl.uniform1f(timeLocation, (now + drawIndex * 11) * 0.001)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    gl.flush()
    frameId = window.requestAnimationFrame(draw)
  }

  frameId = window.requestAnimationFrame(draw)
  return stop
}
