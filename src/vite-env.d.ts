/// <reference types="vite/client" />

/** `?inline` ile içe aktarılan görseller base64 `data:` URI olarak gelir. */
declare module "*.png?inline" {
  const src: string;
  export default src;
}
