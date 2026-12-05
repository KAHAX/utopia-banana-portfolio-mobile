// A broad aperture spans both cabinets. Their shadow casters carve out the
// dark silhouettes inside it. Coordinates are constant along each sun ray.
export const SUN_APERTURE_GLSL = `
uniform vec3 uSunApertureDirection;
float sunOpening(vec3 position){
 vec3 across=normalize(cross(vec3(0.,1.,0.),uSunApertureDirection));
 vec3 up=cross(uSunApertureDirection,across);
 vec3 offset=position-vec3(.30,1.22,.18);
 vec2 uv=vec2(dot(offset,across),dot(offset,up));
 float window=1.-smoothstep(.70,1.18,length(uv/vec2(2.05,1.50)));
 float band=uv.x+.18*uv.y+.055*sin(2.1*uv.y);
 float centralGap=1.-smoothstep(.10,.42,abs(band-.30));
 float leftGap=1.-smoothstep(.16,.56,abs(band+.99));
 float rightGap=1.-smoothstep(.09,.38,abs(band-1.06));
 return window*(.40+.60*max(centralGap,max(.88*leftGap,.76*rightGap)));
}
`;
