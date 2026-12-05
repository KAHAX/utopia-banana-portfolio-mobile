/**
 * overlaypass.js — things that are drawn on top of the finished picture.
 *
 * Two things in this site are not part of the street: the letter that is held
 * up to be read, and the chalk notes that tell you what to do.  Both have to
 * stay sharp while the picture around them falls away — a letter you cannot
 * read is not a letter, and an instruction you cannot read is not an
 * instruction — so they are drawn after the focus, on top of the blur.
 *
 * The pass draws a scene into the picture that is already in the read buffer.
 * It does not swap buffers: what it adds goes straight onto the picture, and
 * the bloom and the tone mapping still see it, exactly as if it had been part
 * of the street all along.
 */

import { Pass } from 'three/addons/postprocessing/Pass.js';

export class OverlayPass extends Pass {
  /**
   * @param {THREE.Scene} scene  what to draw
   * @param {THREE.Camera} camera the eye
   * @param {number|null} layer  narrow the eye down to this layer, or null to
   *                             draw the whole scene given
   */
  constructor(scene, camera, layer = null) {
    super();
    /* the picture is already in the read buffer; this pass adds to it */
    this.needsSwap = false;
    this.scene = scene;
    this.camera = camera;
    this.layer = layer;
    this.enabled = false;
  }

  render(renderer, writeBuffer, readBuffer) {
    const cam = this.camera;
    const mask = cam.layers.mask;
    const bg = this.scene.background;

    /* Narrow the eye down to the layer this pass is for, so the postbox and
       the street are not drawn a second time on top of the picture. */
    if (this.layer !== null) cam.layers.set(this.layer);

    /* A scene with a colour background makes three clear the colour buffer,
       which would wipe the picture this pass is supposed to sit on.  So the
       background is put aside for the length of the draw. */
    this.scene.background = null;

    renderer.setRenderTarget(readBuffer);
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    /* the depth of the picture underneath is of no use to what is drawn here */
    renderer.clearDepth();
    renderer.render(this.scene, cam);

    renderer.autoClear = autoClear;
    this.scene.background = bg;
    cam.layers.mask = mask;
  }
}
