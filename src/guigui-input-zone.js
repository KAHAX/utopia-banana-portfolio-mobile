// Island-local bounds include the pipe exit and the normal departure waypoint.
// A small hysteresis band prevents flicker as the robot crosses the boundary.
export function createCameraVisitInputGate() {
  let locked = false;
  return {
    update(cameraVisit, position) {
      const radius = locked ? 3.12 : 3.36;
      const top = locked ? 4.32 : 4.56;
      locked = !!cameraVisit && (Math.hypot(position.x, position.z) > radius || position.y > top);
      return locked;
    },
    reset() { locked = false; },
    get locked() { return locked; },
  };
}
