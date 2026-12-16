// Câmera orbital simples (sandbox/F0 e modo espectador livre).
import * as THREE from 'three/webgpu';

export class OrbitCam {
  yaw = 0.6; pitch = 0.35; dist = 9;
  maxDist = 60;
  target = new THREE.Vector3(0, 1, 0);
  private drag = false;
  private cam: THREE.PerspectiveCamera;
  constructor(cam: THREE.PerspectiveCamera, el: HTMLElement) {
    this.cam = cam;
    el.addEventListener('pointerdown', () => (this.drag = true));
    window.addEventListener('pointerup', () => (this.drag = false));
    window.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      this.yaw -= e.movementX * 0.005;
      this.pitch = Math.max(-0.2, Math.min(1.4, this.pitch + e.movementY * 0.004));
    });
    el.addEventListener('wheel', (e) => { this.dist = Math.max(2, Math.min(this.maxDist, this.dist * (1 + Math.sign(e.deltaY) * 0.1))); });
  }
  update() {
    const c = Math.cos(this.pitch);
    this.cam.position.set(
      this.target.x + Math.sin(this.yaw) * c * this.dist,
      this.target.y + Math.sin(this.pitch) * this.dist,
      this.target.z + Math.cos(this.yaw) * c * this.dist,
    );
    this.cam.lookAt(this.target);
  }
}
