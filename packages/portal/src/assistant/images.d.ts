// A picture imported by the portal's own code (Claire's portrait): Next gives its metadata, Vite
// (the tests) its address.
declare module '*.png' {
  const image: string | { src: string; width: number; height: number }
  export default image
}
