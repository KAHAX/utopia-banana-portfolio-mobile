import * as THREE from 'three';

// A growing stroke keeps the route already drawn, including reversals and loops.
// Resample by distance, not by pointer-event/frame count; retain a live tail.
export function createFlowerStroke(anchor,{spacing=.025,maxLength=5.4}={}){
 const fixed=[anchor.clone()],tail=anchor.clone(),points=[anchor.clone(),anchor.clone()];
 const spline=new THREE.CatmullRomCurve3(points,false,'centripetal');spline.arcLengthDivisions=320;
 let fixedLength=0,length=0,dirty=true;
 const delta=new THREE.Vector3();
 function rebuild(){
  points.length=0;for(const p of fixed)points.push(p);
  if(tail.distanceToSquared(fixed[fixed.length-1])>1e-12)points.push(tail);
  if(points.length===1)points.push(tail);
  spline.updateArcLengths();length=spline.getLength();dirty=false;
 }
 return {
  append(p){
   if(fixedLength>=maxLength)return false;
   const last=fixed[fixed.length-1];delta.subVectors(p,last);let distance=delta.length();
   if(distance<1e-7)return false;delta.multiplyScalar(1/distance);
   distance=Math.min(distance,maxLength-fixedLength);
   while(distance>=spacing){const next=fixed[fixed.length-1].clone().addScaledVector(delta,spacing);fixed.push(next);fixedLength+=spacing;distance-=spacing;}
   tail.copy(fixed[fixed.length-1]).addScaledVector(delta,distance);dirty=true;return true;
  },
  get length(){if(dirty)rebuild();return length;},
  point(distance,out){if(dirty)rebuild();if(length<1e-8)return out.copy(anchor);return spline.getPointAt(THREE.MathUtils.clamp(distance/length,0,1),out);},
  get samples(){return fixed.length;}
 };
}
