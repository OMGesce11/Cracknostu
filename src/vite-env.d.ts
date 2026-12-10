/// <reference types="vite/client" />

/** Vite tarafından gömülür; tarih ilk denetlemede değil, derlemede sabitlenir. */
declare const __CRACKNOSTU_BUILD__: {
  version: string;
  buildId: string;
  builtAt: string;
  commit: string;
};

/** `?inline` ile içe aktarılan görseller base64 `data:` URI olarak gelir. */
declare module "*.png?inline" {
  const src: string;
  export default src;
}
