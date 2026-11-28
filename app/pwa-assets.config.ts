import { defineConfig, minimal2023Preset } from "@vite-pwa/assets-generator/config";

// Le icone "maskable" (Android) e Apple hanno uno sfondo pieno: lo facciamo scuro come l'app,
// così l'icona si fonde col bordo invece di avere un riquadro bianco intorno
const dark = { background: "#141518" };

export default defineConfig({
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, padding: 0.05, resizeOptions: dark },
    apple: { ...minimal2023Preset.apple, resizeOptions: dark },
  },
  images: ["public/icon.svg"],
});
