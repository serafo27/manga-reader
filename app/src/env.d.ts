/** Versione dell'app, da package.json (vite.config.ts) */
declare const __APP_VERSION__: string;

// La versione leggera di hls.js (senza sottotitoli e DRM) ha la stessa interfaccia di quella completa
declare module "hls.js/light" {
  export * from "hls.js";
  export { default } from "hls.js";
}
