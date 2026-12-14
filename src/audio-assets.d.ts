declare module '*?url&no-inline' {
  const url: string
  export default url
}
declare module '*.wasm?url&inline' {
  const url: string
  export default url
}
