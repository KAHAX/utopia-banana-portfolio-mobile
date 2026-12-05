// A failing ballast: irregular dropouts, sputters, then a slower recovery.
export const LAMP_DURATION=2.35;
export const LAMP_SPARKS=[[0,.09],[.18,.055],[.31,.15],[.77,.07],[.91,.18],[1.43,.10],[1.59,.065],[1.88,.16]];
export function lampLevel(t) {
  if(t<0 || t>=LAMP_DURATION)return 1;
  const keys=[[0,1],[.025,.04],[.095,.38],[.13,.12],[.18,.8],[.205,.05],[.26,.06],[.31,.55],[.34,.02],[.56,.02],[.65,.72],[.77,.14],[.82,.9],[.91,.08],[1.05,.24],[1.12,.03],[1.32,.03],[1.43,.68],[1.46,.12],[1.59,.94],[1.61,.07],[1.75,.35],[1.88,.08],[2.04,.72],[2.35,1]];
  for(let i=1;i<keys.length;i++){
    if(t<=keys[i][0]){
      const [a,x]=keys[i-1],[b,y]=keys[i],u=(t-a)/(b-a),e=u*u*(3-2*u);
      return x+(y-x)*e;
    }
  }
  return 1;
}
