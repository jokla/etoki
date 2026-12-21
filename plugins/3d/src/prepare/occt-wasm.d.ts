/** occt-wasm's own start of its WebAssembly, which the package exports without a type. */
declare module 'occt-wasm/dist/occt-wasm.js' {
  import type { OcctModuleFactory } from 'occt-wasm';
  const createModule: OcctModuleFactory;
  export default createModule;
}
