/**
 * Prefer the back camera in good quality, but accept any camera. The scanner library's own
 * defaults set a minimum size, which makes simpler cameras fail to open at all.
 * Kept in one constant so a re-render does not restart the camera.
 */
export const cameraConstraints: MediaTrackConstraints = {
  facingMode: { ideal: "environment" },
  width: { ideal: 1280 },
  height: { ideal: 720 },
};
