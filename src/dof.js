/**
 * dof.js — the focus.
 *
 * The site is a diorama: one machine on a floating island, a lamp, a night.
 * When the camera pushes in on one of them, the rest of the world should fall
 * away — that is what "looking closely" means to the eye, and it is what stops
 * a 3D scene from reading as a flat picture of a model.
 *
 * A real depth-of-field needs a depth buffer and a lens model.  What the
 * diorama actually needs is simpler: whatever is far from the thing we are
 * looking at should soften.  So this is a radial defocus — a disc blur whose
 * radius grows with the distance from the focus point in screen space, drawn
 * with separable Gaussian passes. The held product is rendered separately
 * and the background uses uniform blur while it is being examined.
 *
 * ── 2026-10-24 ──────────────────────────────────────────────────────────────
 * There is a second way to use this pass: not a focus *point*, but a focus
 * *plane*.  When the letter is held up to be read, the thing that must stay
 * sharp is the letter and nothing else — the postbox right behind it, the
 * street behind that, the whole diorama.  So the picture is blurred as one
 * piece and the letter is drawn on top of it afterwards, sharp.
 *
 * That used to be done with the letter's own outline as a mask, which had two
 * faults: the mask was the letter's bounding box rather than the letter, so a
 * ring of sharp background stayed around it, and the mask moved with every
 * turn of the letter, so the picture appeared to be re-calculating itself
 * under the visitor's hand.  A flat blur has neither fault: it does not care
 * where the letter is, and it does not care how the letter is turned.
 */

import * as THREE from 'three';

export const DofShader = {
  name: 'DofShader',
  uniforms: {
    tDiffuse: { value: null },
    /** 0 = the whole frame is sharp, 1 = the full defocus */
    uStrength: { value: 0 },
    uAxis: { value: new THREE.Vector2(1,0) },
    /** the point the camera is looking at, in screen uv */
    uFocus: { value: new THREE.Vector2(0.5, 0.5) },
    /** how far from the focus point the frame stays sharp */
    uRadius: { value: 0.20 },
    uAspect: { value: 1 },
    /** the widest the blur can get, in pixels */
    uMax: { value: 7 },
    /** the size of the picture, so a pixel offset can be turned into a uv one */
    uResolution: { value: new THREE.Vector2(1280, 720) },
    /**
     * How much of the picture falls away as one piece.
     *
     * 0 = the picture falls away from the focus point, 1 = the whole picture
     * softens by the same amount, with no focus point at all.  The two are
     * *mixed*, not switched: the picture has to change from one to the other
     * while the letter is on its way to the middle of the frame, and a switch
     * would snap the whole picture soft the moment the letter arrived.
     *
     * This is the mode used while the letter is being read: everything behind
     * the letter falls away together, and the letter itself is drawn on top
     * afterwards, so it stays sharp without anything having to measure it.
     */
    uUniform: { value: 0 },
    /** how wide the falloff is, in uv */
    uSpread: { value: 0.40 },
  },

  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,

  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uStrength;
    uniform vec2 uAxis;
    uniform vec2  uFocus;
    uniform float uRadius;
    uniform float uAspect;
    uniform float uMax;
    uniform vec2  uResolution;
    uniform float uUniform;
    uniform float uSpread;
    varying vec2 vUv;

    void main() {
      vec4 src = texture2D(tDiffuse, vUv);

      if (uStrength > 0.002) {
        float amt;

        /* the picture falls away from the point the lens is on */
        vec2 d = (vUv - uFocus) * vec2(uAspect, 1.0);
        float r = length(d);
        float radial = smoothstep(uRadius, uRadius + uSpread, r) * uStrength;

        /* or the whole picture softens by the same amount, with no focus point
           at all — and the two are mixed, so that the picture can change from
           one to the other without a step */
        amt = mix(radial, uStrength, uUniform);

        if (amt > 0.003) {
          /* the blur radius is in pixels, so it has to be turned into uv before
           * it can be added to a uv — otherwise a five-pixel blur smears the
           * picture five screen-widths sideways */
          // Two separable Gaussian passes avoid visible disk-sampling rings
          // around the bright horizontal shelf lights during full-frame blur.
          vec2 stepUV=uAxis/uResolution;
          float sigma=max(.25,amt*uMax*.4);vec3 sum=vec3(0.);float total=0.;
          for(int i=-12;i<=12;i++){
            float f=float(i),w=exp(-.5*f*f/(sigma*sigma));
            sum+=texture2D(tDiffuse,vUv+stepUV*f).rgb*w;total+=w;
          }
          src.rgb=mix(src.rgb,sum/total,min(1.,amt*1.2));
        }
      }

      gl_FragColor = src;
    }
  `,
};
