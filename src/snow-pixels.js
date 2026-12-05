// Convert CSS-sized snowflakes into pixels of the render target currently being drawn.
export function snowPixelRatio(renderHeight, cssHeight) {
  return Math.max(.001, renderHeight / Math.max(1, cssHeight));
}
export const snowVertexShader = `attribute float flakeSize;
uniform float uPixel;
void main(){
  vec4 p=modelViewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*p;
  float cssSize=clamp(flakeSize*650./max(-p.z,.2),1.5,11.);
  gl_PointSize=cssSize*uPixel;
}`;
