import type { Cloud } from "./sample";
import { FRAGMENT_SHADER, VERTEX_SHADER } from "./shaders";
import { multiply, perspective, rotateX, rotateY, translate } from "./mat4";

export interface FrameState {
  time: number;
  from: number;
  to: number;
  progress: number;
  seed: number;
  yaw: number;
  pitch: number;
  /** pointer x, y in clip space and its velocity */
  pointer: [number, number, number, number];
  /** drift line: point x, y and unit normal x, y */
  line: [number, number, number, number];
  /** wind direction x, y (unit) and strength */
  wind: [number, number, number];
  fade: number;
  /** 0..1: how much of the sand is blowing away at any moment. */
  drift?: number;
  /** Shift the picture on screen, in world units (x right, y up), e.g. to make room for text. */
  offset?: [number, number];
}

interface GpuCloud {
  count: number;
  pos: WebGLBuffer;
  col: WebGLBuffer;
}

const FOV = (34 * Math.PI) / 180;
/** World-space grain diameter. */
const GRAIN = 0.0062;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error("Could not create shader");
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile failed: ${log}`);
  }
  return sh;
}

/** Draws sand clouds with WebGL2. Owns every GPU resource it creates; call dispose() when done. */
export class SandRenderer {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private clouds: GpuCloud[] = [];
  private cache = new Map<Cloud, GpuCloud>();
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private width = 1;
  private height = 1;
  private bound: [number, number] = [-1, -1];

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      powerPreference: "high-performance",
    });
    if (!gl) throw new Error("WebGL2 is not available");
    this.gl = gl;

    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    const program = gl.createProgram();
    if (!program) throw new Error("Could not create program");
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`Program link failed: ${log}`);
    }
    this.program = program;

    for (const name of [
      "uViewProj", "uTime", "uProgress", "uSeed", "uLine", "uWind", "uDrift",
      "uPointer", "uAspect", "uPointPx", "uGain", "uFade",
    ]) {
      this.uniforms[name] = gl.getUniformLocation(program, name);
    }

    const vao = gl.createVertexArray();
    if (!vao) throw new Error("Could not create vertex array");
    this.vao = vao;
    gl.bindVertexArray(vao);
    for (let loc = 0; loc < 4; loc++) gl.enableVertexAttribArray(loc);
    gl.bindVertexArray(null);

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE); // grains add light, like glowing sand on black
    gl.clearColor(0, 0, 0, 1);
  }

  /**
   * Set the clouds to draw. They must all have the same grain count. A cloud already on the GPU
   * (the same object as before) keeps its buffers; new ones are uploaded and dropped ones freed.
   */
  setClouds(clouds: Cloud[]): void {
    const gl = this.gl;
    if (clouds.some((c) => c.count !== clouds[0]?.count)) throw new Error("All clouds need the same grain count");
    const keep = new Map<Cloud, GpuCloud>();
    for (const c of clouds) {
      if (keep.has(c)) continue;
      let g = this.cache.get(c);
      if (!g) {
        const pos = gl.createBuffer();
        const col = gl.createBuffer();
        if (!pos || !col) throw new Error("Could not create buffer");
        gl.bindBuffer(gl.ARRAY_BUFFER, pos);
        gl.bufferData(gl.ARRAY_BUFFER, c.positions, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, col);
        gl.bufferData(gl.ARRAY_BUFFER, c.colors, gl.STATIC_DRAW);
        g = { count: c.count, pos, col };
      }
      keep.set(c, g);
    }
    for (const [c, g] of this.cache) {
      if (!keep.has(c)) {
        gl.deleteBuffer(g.pos);
        gl.deleteBuffer(g.col);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.cache = keep;
    this.clouds = clouds.map((c) => keep.get(c) as GpuCloud);
    this.bound = [-1, -1];
  }

  get cloudCount(): number {
    return this.clouds.length;
  }

  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    const canvas = this.gl.canvas as HTMLCanvasElement;
    const w = Math.max(1, Math.round(cssWidth * dpr));
    const h = Math.max(1, Math.round(cssHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    this.width = w;
    this.height = h;
  }

  private bindPair(from: number, to: number): void {
    if (this.bound[0] === from && this.bound[1] === to) return;
    const gl = this.gl;
    const a = this.clouds[from];
    const b = this.clouds[to];
    const attach = (loc: number, buf: WebGLBuffer) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    };
    attach(0, a.pos);
    attach(1, b.pos);
    attach(2, a.col);
    attach(3, b.col);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.bound = [from, to];
  }

  render(f: FrameState): void {
    const gl = this.gl;
    gl.viewport(0, 0, this.width, this.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!this.clouds.length || gl.isContextLost()) return;

    const from = Math.min(f.from, this.clouds.length - 1);
    const to = Math.min(f.to, this.clouds.length - 1);
    const count = this.clouds[from].count;

    const aspect = this.width / this.height;
    // Fit a picture of radius ~1 in the shorter side, with a margin.
    const fit = 1.12 / Math.tan(FOV / 2);
    const distance = aspect >= 1 ? fit : fit / aspect;
    const proj = perspective(FOV, aspect, 0.1, 50);
    const [ox, oy] = f.offset ?? [0, 0];
    const view = multiply(translate(ox, oy, -distance), multiply(rotateX(f.pitch), rotateY(f.yaw)));
    const viewProj = multiply(proj, view);
    const pixelsPerUnit = (this.height / 2) / Math.tan(FOV / 2);

    // Keep total light roughly constant whatever the grain count and canvas size.
    const area = (this.width * this.height) / (1400 * 900);
    const gain = 0.55 * Math.sqrt(131072 / count) * Math.min(1.6, Math.max(0.5, Math.sqrt(area)));

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    this.bindPair(from, to);
    const u = this.uniforms;
    gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
    gl.uniform1f(u.uTime, f.time);
    gl.uniform1f(u.uProgress, from === to ? 0 : f.progress);
    gl.uniform1f(u.uSeed, f.seed);
    gl.uniform4f(u.uLine, ...f.line);
    gl.uniform3f(u.uWind, ...f.wind);
    gl.uniform1f(u.uDrift, Math.min(1, Math.max(0, f.drift ?? 0.25)));
    gl.uniform4f(u.uPointer, ...f.pointer);
    gl.uniform1f(u.uAspect, aspect);
    gl.uniform1f(u.uPointPx, GRAIN * pixelsPerUnit);
    gl.uniform1f(u.uGain, gain);
    gl.uniform1f(u.uFade, f.fade);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.bindVertexArray(null);
  }

  private deleteClouds(): void {
    const gl = this.gl;
    for (const c of this.cache.values()) {
      gl.deleteBuffer(c.pos);
      gl.deleteBuffer(c.col);
    }
    this.cache.clear();
    this.clouds = [];
  }

  dispose(): void {
    const gl = this.gl;
    this.deleteClouds();
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}
