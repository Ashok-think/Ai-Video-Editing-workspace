/** Vite inlines the file's text at build time (used for the built-in skill). */
declare module "*?raw" {
  const text: string;
  export default text;
}
