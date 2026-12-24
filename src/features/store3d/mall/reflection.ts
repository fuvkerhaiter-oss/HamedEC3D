/**
 * Reflections of the mall: a small picture of a bright glass-roofed hall that brass, lacquer and glass mirror
 * (rendered once from a few glowing panels, nothing to download), and real mirror images in the polished floors on
 * computers that keep up (switched off for good when they don't, and never used on phones).
 */
import * as THREE from "three";

/** Reflection picture for the kit's materials: glass roof and sky above, warm lit walls and shop fronts, pale floor. */
export function hallEnvironment(gl: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const made: { dispose(): void }[] = [];
  const panel = (w: number, h: number, x: number, y: number, z: number, color: string, k: number) => {
    const g = new THREE.PlaneGeometry(w, h);
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide });
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.lookAt(0, y === 0 || Math.abs(y) < 3 ? y : 0, 0);
    scene.add(o);
    made.push(g, m);
  };
  const g = new THREE.BoxGeometry(40, 12, 18);
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color("#d8c7a8").multiplyScalar(0.62), side: THREE.BackSide });
  const room = new THREE.Mesh(g, m);
  room.position.y = 4;
  scene.add(room);
  made.push(g, m);
  panel(38, 7, 0, 9.6, 0, "#cfe6ff", 4.2); // glass roof
  for (const s of [-1, 1]) {
    panel(38, 0.5, 0, 6.2, s * 8.6, "#ffe2ae", 5); // light line under the gallery
    for (let i = -3; i <= 3; i++) panel(3.2, 3, i * 5.4, 1.6, s * 8.7, "#fff0d8", 1.9); // lit shop windows
    panel(38, 1.2, 0, -1.2, s * 8.5, "#2b4a3c", 0.8);
  }
  panel(16, 9, 19.5, 4, 0, "#fff1da", 1.3);
  panel(16, 9, -19.5, 4, 0, "#fff1da", 1.3);
  const pmrem = new THREE.PMREMGenerator(gl);
  const rt = pmrem.fromScene(scene, 0.012, 0.1, 60);
  pmrem.dispose();
  made.forEach((d) => d.dispose());
  return rt.texture;
}

/** Mirror image of the hall in the floor plane, sampled by the floor materials (see `polish`). */
export class FloorMirror {
  readonly uniforms = { mirrorMap: { value: null as THREE.Texture | null }, mirrorMatrix: { value: new THREE.Matrix4() }, mirrorOn: { value: 0 } };
  private rt: THREE.WebGLRenderTarget | null = null;
  private cam = new THREE.PerspectiveCamera();
  private slow = 0;
  private odd = false;
  /** Off for the rest of the visit once this computer turned out to be too slow for it. */
  private off = false;
  private readonly v = { eye: new THREE.Vector3(), at: new THREE.Vector3(), up: new THREE.Vector3(), clip: new THREE.Vector4(), q: new THREE.Vector4(), plane: new THREE.Plane(), size: new THREE.Vector2(), rot: new THREE.Matrix4() };

  constructor(private readonly y: number) {}

  /**
   * Called once per frame before the picture is drawn. `without`: the floors themselves and things too small to make
   * out in a soft reflection. The image is renewed every other frame (it is looked up by place on the floor, so a
   * picture one frame old still sits right).
   */
  update(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, dt: number, wanted: boolean, without: readonly THREE.Object3D[]) {
    if (this.off || !wanted) {
      this.uniforms.mirrorOn.value = 0;
      return;
    }
    // Under ~38 pictures a second for two seconds in a row: give the time back.
    this.slow = dt > 0.026 && dt < 0.2 ? this.slow + dt : Math.max(0, this.slow - dt * 2);
    if (this.slow > 2) {
      this.off = true;
      this.dispose();
      return;
    }
    this.odd = !this.odd;
    if (this.odd && this.rt && this.uniforms.mirrorOn.value) return;
    const { v, cam } = this;
    gl.getDrawingBufferSize(v.size);
    const w = Math.max(1, Math.round(v.size.x * 0.45));
    const h = Math.max(1, Math.round(v.size.y * 0.45));
    if (!this.rt) {
      this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 0 });
      this.uniforms.mirrorMap.value = this.rt.texture;
    } else if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);

    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    v.eye.set(e[12]!, 2 * this.y - e[13]!, e[14]!);
    v.at.set(e[12]! - e[8]!, 2 * this.y - (e[13]! - e[9]!), e[14]! - e[10]!);
    v.up.set(-e[4]!, e[5]!, -e[6]!);
    cam.position.copy(v.eye);
    cam.up.copy(v.up);
    cam.lookAt(v.at);
    cam.near = camera.near;
    cam.far = Math.min(camera.far, 90);
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    this.uniforms.mirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // Slanted near plane exactly on the floor: nothing below it shows up in the reflection.
    v.plane.normal.set(0, 1, 0);
    v.plane.constant = -this.y;
    v.plane.applyMatrix4(cam.matrixWorldInverse);
    v.clip.set(v.plane.normal.x, v.plane.normal.y, v.plane.normal.z, v.plane.constant);
    const p = cam.projectionMatrix.elements;
    v.q.set((Math.sign(v.clip.x) + p[8]!) / p[0]!, (Math.sign(v.clip.y) + p[9]!) / p[5]!, -1, (1 + p[10]!) / p[14]!);
    v.clip.multiplyScalar(2 / v.clip.dot(v.q));
    p[2] = v.clip.x;
    p[6] = v.clip.y;
    p[10] = v.clip.z + 1 - 0.003;
    p[14] = v.clip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

    const was = without.map((f) => f.visible);
    without.forEach((f) => (f.visible = false));
    const target = gl.getRenderTarget();
    const shadows = gl.shadowMap.needsUpdate;
    gl.shadowMap.needsUpdate = false;
    this.uniforms.mirrorOn.value = 0;
    gl.setRenderTarget(this.rt);
    gl.clear();
    gl.render(scene, cam);
    gl.setRenderTarget(target);
    gl.shadowMap.needsUpdate = shadows;
    without.forEach((f, i) => (f.visible = was[i]!));
    this.uniforms.mirrorOn.value = 1;
  }

  /** Makes a floor material show the mirror image: faint straight down, strong towards the horizon. */
  polish(m: THREE.MeshStandardMaterial) {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nuniform mat4 mirrorMatrix;\nvarying vec4 vMirror;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvMirror = mirrorMatrix * modelMatrix * vec4(transformed, 1.0);");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D mirrorMap;\nuniform float mirrorOn;\nvarying vec4 vMirror;")
        .replace(
          "#include <opaque_fragment>",
          `if (mirrorOn > 0.5) {
            float up = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
            float f = 0.07 + 0.72 * pow(1.0 - up, 3.6);
            // The stone's own veins disturb the image a touch, as hand-laid slabs do.
            vec2 uv = vMirror.xy / vMirror.w + (diffuseColor.rg - 0.7) * 0.004;
            vec3 img = textureLod(mirrorMap, uv, 1.1).rgb * 0.6 + textureLod(mirrorMap, uv, 2.6).rgb * 0.4;
            outgoingLight = mix(outgoingLight, img, f);
          }
          #include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => "mall-floor";
  }

  dispose() {
    this.rt?.dispose();
    this.rt = null;
    this.uniforms.mirrorMap.value = null;
    this.uniforms.mirrorOn.value = 0;
  }
}
