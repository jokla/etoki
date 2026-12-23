/** The recipe ray-marched on the graphics card (WebGL2), and turned into a mesh: on the processor, and with WebGPU compute. */
import { expression, flat, packed, type Recipe } from './part.ts';

// The DOM types have WebGPU's interfaces but not its flags.
declare const GPUBufferUsage: Record<'STORAGE' | 'COPY_DST' | 'COPY_SRC' | 'VERTEX' | 'INDEX' | 'MAP_READ', number>;
declare const GPUShaderStage: { COMPUTE: number };
declare const GPUMapMode: { READ: number };

const GLSL_PRISM = (n: number) => `uniform vec4 P[${2 * n}];
float prism(vec3 q, int i){ vec4 a=P[2*i], b=P[2*i+1]; vec2 e=abs(q.xy-a.xy)-a.zw+b.x; float s=length(max(e,0.))+min(max(e.x,e.y),0.)-b.x; vec2 k=vec2(s, abs(q.z-.5*(b.y+b.z))-.5*(b.z-b.y)); return min(max(k.x,k.y),0.)+length(max(k,0.)); }`;

/** `shadow`: a second march towards the light for each pixel, which is what a mesh gets from a shadow map. */
export function fragment(r: Recipe, shadow: boolean): string {
  return `#version 300 es
precision highp float; out vec4 colour; uniform vec2 size; uniform vec3 eye, target, base; uniform float rough, metal;
${GLSL_PRISM(flat(r).length)}
float map(vec3 q){ return ${expression(r)}; }
vec3 normalAt(vec3 q){ vec2 h=vec2(1,-1)*.01; return normalize(h.xyy*map(q+h.xyy)+h.yyx*map(q+h.yyx)+h.yxy*map(q+h.yxy)+h.xxx*map(q+h.xxx)); }
bool box(vec3 o, vec3 d, out float a, out float b){ vec3 lo=vec3(-P[0].z,-P[0].w,0)-.5, hi=vec3(P[0].z,P[0].w,P[1].z)+.5; vec3 t0=(lo-o)/d,t1=(hi-o)/d; vec3 m=min(t0,t1),n=max(t0,t1); a=max(max(m.x,m.y),max(m.z,0.)); b=min(n.x,min(n.y,n.z)); return a<b; }
float march(vec3 o, vec3 d, float t, float end){ for(int i=0;i<160;i++){ float s=map(o+d*t); if(s<.004) return t; t+=s; if(t>end) return -1.; } return t; }
void main(){
  vec3 f=normalize(target-eye), s=normalize(cross(f,vec3(0,0,1))), u=cross(s,f); vec2 v=(2.*gl_FragCoord.xy-size)/size.y*tan(radians(17.5));
  vec3 d=normalize(f+v.x*s+v.y*u); colour=vec4(.93,.94,.95,1.); float a,b; if(!box(eye,d,a,b)) return;
  float t=march(eye,d,a,b); if(t<0.) return; vec3 q=eye+d*t, n=normalAt(q), l=normalize(vec3(.4,-.6,1.)), h=normalize(l-d);
  float lit=max(dot(n,l),0.); ${shadow ? 'float a2,b2; if(lit>0.){ box(q+n*.05,l,a2,b2); if(march(q+n*.05,l,.05,b2)>0.) lit=0.; }' : ''}
  float r2=rough*rough, nh=max(dot(n,h),0.), nv=max(dot(n,-d),.001), k=(rough+1.)*(rough+1.)/8., D=r2*r2/(3.14159*pow(nh*nh*(r2*r2-1.)+1.,2.));
  vec3 F0=mix(vec3(.04),base,metal), F=F0+(1.-F0)*pow(1.-max(dot(h,-d),0.),5.); float G=1./((nv*(1.-k)+k)*(max(dot(n,l),.001)*(1.-k)+k)*4.);
  vec3 c=3.*lit*((1.-metal)*base/3.14159+D*F*G)+base*(.35+.2*n.z); colour=vec4(pow(c,vec3(1./2.2)),1.);
}`;
}

export class Marcher {
  readonly gl: WebGL2RenderingContext;
  private program: WebGLProgram | undefined;
  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
    if (gl === null) throw new Error('no WebGL2');
    this.gl = gl;
  }
  /** Compiles the recipe; gives how long until it can draw, in ms. */
  compile(r: Recipe, shadow: boolean): number {
    const { gl } = this;
    const start = performance.now();
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0,1); }'], [gl.FRAGMENT_SHADER, fragment(r, shadow)]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link');
    this.program = program;
    this.draw(r, [130, -150, 130]);
    this.finish();
    return performance.now() - start;
  }
  draw(r: Recipe, eye: number[], look = { base: [0.05, 0.3, 0.6], rough: 0.4, metal: 0 }): void {
    const { gl, program } = this;
    const at = (name: string) => gl.getUniformLocation(program!, name);
    gl.useProgram(program!);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform4fv(at('P'), packed(r));
    gl.uniform2f(at('size'), this.canvas.width, this.canvas.height);
    gl.uniform3fv(at('eye'), eye);
    gl.uniform3fv(at('target'), [0, 0, 8]);
    gl.uniform3fv(at('base'), look.base);
    gl.uniform1f(at('rough'), look.rough);
    gl.uniform1f(at('metal'), look.metal);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  finish(): void { this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, new Uint8Array(4)); }
}

export interface Grid { n: [number, number, number]; cell: number; origin: [number, number, number] }
export function gridFor(r: Recipe, longest: number): Grid {
  const { hx, hy, z1 } = r.add[0]!;
  const cell = (2 * Math.max(hx, hy, z1 / 2)) / (longest - 4);
  const n = [2 * hx, 2 * hy, z1].map((s) => Math.ceil(s / cell) + 4) as Grid['n'];
  return { n, cell, origin: [-hx - 1.6 * cell, -hy - 1.6 * cell, -1.6 * cell] };
}

/** Surface nets on the processor. Every value of the field is worked out: no tree, no pruning, as in most web demos. */
export function meshOnCpu(r: Recipe, longest: number): { positions: Float32Array; indices: Uint32Array } {
  const grid = gridFor(r, longest);
  const { n: [nx, ny, nz], cell, origin } = grid;
  const field = new Function('P', 'O', 'c', 'nx', 'ny', 'nz', `
    const max=Math.max, min=Math.min, abs=Math.abs, sqrt=Math.sqrt; let qx=0,qy=0,qz=0; const q=0;
    function prism(q,i){ const o=8*i, r=P[o+4], ex=abs(qx-P[o])-P[o+2]+r, ey=abs(qy-P[o+1])-P[o+3]+r, mx=max(ex,0), my=max(ey,0);
      const s=sqrt(mx*mx+my*my)+min(max(ex,ey),0)-r, k=abs(qz-.5*(P[o+5]+P[o+6]))-.5*(P[o+6]-P[o+5]), a=max(s,0), b=max(k,0); return min(max(s,k),0)+sqrt(a*a+b*b); }
    const out=new Float32Array(nx*ny*nz); let i=0;
    for(let z=0;z<nz;z++){ qz=O[2]+z*c; for(let y=0;y<ny;y++){ qy=O[1]+y*c; for(let x=0;x<nx;x++){ qx=O[0]+x*c; out[i++]=${expression(r)}; } } }
    return out;`)(packed(r), origin, cell, nx, ny, nz) as Float32Array;
  const id = new Int32Array(field.length).fill(-1);
  const positions: number[] = [];
  const indices: number[] = [];
  const [sx, sy, sz] = [1, nx, nx * ny];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const at = x + sy * y + sz * z;
    let count = 0, px = 0, py = 0, pz = 0;
    for (let e = 0; e < 12; e++) {
      const axis = e >> 2, u = e & 1, v = (e >> 1) & 1;
      const o = axis === 0 ? [0, u, v] : axis === 1 ? [u, 0, v] : [u, v, 0];
      const a = field[at + o[0]! + o[1]! * sy + o[2]! * sz]!;
      const b = field[at + o[0]! + o[1]! * sy + o[2]! * sz + [sx, sy, sz][axis]!]!;
      if (a < 0 === b < 0) continue;
      const t = a / (a - b);
      px += o[0]! + (axis === 0 ? t : 0); py += o[1]! + (axis === 1 ? t : 0); pz += o[2]! + (axis === 2 ? t : 0); count++;
    }
    if (count === 0) continue;
    id[at] = positions.length / 3;
    positions.push(origin[0] + (x + px / count) * cell, origin[1] + (y + py / count) * cell, origin[2] + (z + pz / count) * cell);
  }
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const at = x + sy * y + sz * z;
    const inside = field[at]! < 0;
    for (const [step, b, c] of [[sx, sy, sz], [sy, sz, sx], [sz, sx, sy]] as const) {
      if (inside === field[at + step]! < 0) continue;
      const [i, j, k, l] = [id[at]!, id[at - b]!, id[at - b - c]!, id[at - c]!];
      if (inside) indices.push(i, j, k, i, k, l); else indices.push(i, k, j, i, l, k);
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

/** The same surface nets in WebGPU compute: three passes (field, a vertex per crossed cell, two triangles per crossed edge). */
export class GpuMesher {
  private buffers: Record<'P' | 'G' | 'F' | 'I' | 'V' | 'T' | 'C' | 'read', GPUBuffer>;
  private pipelines: GPUComputePipeline[] = [];
  private group!: GPUBindGroup;
  private grid: Grid;
  constructor(readonly device: GPUDevice, r: Recipe, readonly longest: number) {
    this.grid = gridFor(r, longest);
    // Room for the Part to grow in any direction without new buffers.
    const cells = longest ** 3;
    const S = GPUBufferUsage.STORAGE, D = GPUBufferUsage.COPY_DST, R = GPUBufferUsage.COPY_SRC;
    const make = (size: number, usage: number) => device.createBuffer({ size, usage });
    const surface = 12 * longest ** 2;
    this.buffers = { P: make(flat(r).length * 32, S | D), G: make(32, S | D), F: make(cells * 4, S), I: make(cells * 4, S), V: make(surface * 16, S | R | GPUBufferUsage.VERTEX), T: make(surface * 24, S | R | GPUBufferUsage.INDEX), C: make(8, S | D | R), read: make(8, D | GPUBufferUsage.MAP_READ) };
  }
  /** Milliseconds until the three pipelines are ready. */
  async compile(r: Recipe): Promise<number> {
    const { device, buffers: b } = this;
    const start = performance.now();
    const code = `
struct Grid { n: vec4<u32>, o: vec4<f32> };
@group(0) @binding(0) var<storage, read_write> P: array<vec4<f32>>; @group(0) @binding(1) var<storage, read_write> G: Grid;
@group(0) @binding(2) var<storage, read_write> F: array<f32>; @group(0) @binding(3) var<storage, read_write> I: array<u32>;
@group(0) @binding(4) var<storage, read_write> V: array<vec4<f32>>; @group(0) @binding(5) var<storage, read_write> T: array<u32>;
@group(0) @binding(6) var<storage, read_write> C: array<atomic<u32>, 2>;
fn prism(q: vec3<f32>, i: i32) -> f32 { let a=P[2*i]; let b=P[2*i+1]; let e=abs(q.xy-a.xy)-a.zw+b.x; let s=length(max(e,vec2(0.)))+min(max(e.x,e.y),0.)-b.x; let k=vec2(s, abs(q.z-.5*(b.y+b.z))-.5*(b.z-b.y)); return min(max(k.x,k.y),0.)+length(max(k,vec2(0.))); }
fn at(c: vec3<u32>) -> u32 { return c.x+G.n.x*(c.y+G.n.y*c.z); }
@compute @workgroup_size(4,4,4) fn field(@builtin(global_invocation_id) c: vec3<u32>) { if(any(c>=G.n.xyz)){return;} let q=G.o.xyz+vec3<f32>(c)*G.o.w; F[at(c)]=${expression(r)}; }
@compute @workgroup_size(4,4,4) fn vertices(@builtin(global_invocation_id) c: vec3<u32>) {
  if(any(c+1>=G.n.xyz)){return;} var s=vec3(0.); var n=0.;
  for(var e=0u;e<12u;e++){ let ax=e>>2u; let u=e&1u; let v=(e>>1u)&1u; var o=vec3(u,v,0u); if(ax==0u){o=vec3(0u,u,v);} if(ax==1u){o=vec3(u,0u,v);} var d=vec3(0u); d[ax]=1u;
    let a=F[at(c+o)]; let b=F[at(c+o+d)]; if((a<0.)==(b<0.)){continue;} s+=vec3<f32>(o)+vec3<f32>(d)*(a/(a-b)); n+=1.; }
  if(n==0.){return;} let i=atomicAdd(&C[0],1u); I[at(c)]=i; if(i<arrayLength(&V)){V[i]=vec4(G.o.xyz+(vec3<f32>(c)+s/n)*G.o.w,1.);} }
@compute @workgroup_size(4,4,4) fn triangles(@builtin(global_invocation_id) c: vec3<u32>) {
  if(any(c<vec3(1u))||any(c+1>=G.n.xyz)){return;} let here=at(c); let inside=F[here]<0.; let step=vec3(1u,G.n.x,G.n.x*G.n.y);
  for(var a=0u;a<3u;a++){ if(inside==(F[here+step[a]]<0.)){continue;} let b=step[(a+1u)%3u]; let d=step[(a+2u)%3u];
    let i=I[here]; var j=I[here-b]; let k=I[here-b-d]; var l=I[here-d]; if(!inside){let m=j;j=l;l=m;}
    let t=atomicAdd(&C[1],6u); if(t+5u<arrayLength(&T)){T[t]=i;T[t+1u]=j;T[t+2u]=k;T[t+3u]=i;T[t+4u]=k;T[t+5u]=l;} } }`;
    const layout = device.createBindGroupLayout({ entries: [0, 1, 2, 3, 4, 5, 6].map((binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' as const } })) });
    const module = device.createShaderModule({ code });
    this.pipelines = await Promise.all(['field', 'vertices', 'triangles'].map((entryPoint) => device.createComputePipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }), compute: { module, entryPoint } })));
    this.group = device.createBindGroup({ layout, entries: [b.P, b.G, b.F, b.I, b.V, b.T, b.C].map((buffer, binding) => ({ binding, resource: { buffer } })) });
    return performance.now() - start;
  }
  run(r: Recipe): void {
    const { device, buffers: b } = this;
    const { n, cell, origin } = (this.grid = gridFor(r, this.longest));
    device.queue.writeBuffer(b.P, 0, packed(r) as Float32Array<ArrayBuffer>);
    device.queue.writeBuffer(b.G, 0, new Uint32Array([...n, 0]));
    device.queue.writeBuffer(b.G, 16, new Float32Array([...origin, cell]));
    device.queue.writeBuffer(b.C, 0, new Uint32Array(2));
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setBindGroup(0, this.group);
    for (const pipeline of this.pipelines) { pass.setPipeline(pipeline); pass.dispatchWorkgroups(...(n.map((k) => Math.ceil(k / 4)) as [number, number, number])); }
    pass.end();
    device.queue.submit([encoder.finish()]);
  }
  /** The mesh, read back; only to look at it and count it. */
  async read(): Promise<{ positions: Float32Array; indices: Uint32Array }> {
    const { device, buffers: b } = this;
    const get = async (from: GPUBuffer, size: number) => {
      const to = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const encoder = device.createCommandEncoder();
      encoder.copyBufferToBuffer(from, 0, to, 0, size);
      device.queue.submit([encoder.finish()]);
      await to.mapAsync(GPUMapMode.READ);
      return to.getMappedRange().slice(0);
    };
    const [vertices, indices] = new Uint32Array(await get(b.C, 8)) as unknown as [number, number];
    const four = new Float32Array(await get(b.V, vertices * 16));
    return { positions: Float32Array.from({ length: vertices * 3 }, (_, i) => four[Math.floor(i / 3) * 4 + (i % 3)]!), indices: new Uint32Array(await get(b.T, indices * 4)) };
  }
}
