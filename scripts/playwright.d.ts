// Tipos mínimos: o Playwright vem pré-instalado no container (não é dependência do projeto).
declare module 'playwright' {
  export type Browser = any;
  export type Page = any;
  export const chromium: any;
}
