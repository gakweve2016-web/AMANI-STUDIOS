import * as THREE from 'three';

let cachedWebGLSupport: boolean | null = null;
let cachedSoftwareGl: boolean | null = null;

/**
 * Checks whether the browser can acquire a WebGL2 or WebGL rendering context,
 * releasing the temporary probe context immediately so we never exhaust GPU context limits.
 */
export function detectWebGLSupport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  if (cachedWebGLSupport !== null) {
    return cachedWebGLSupport;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      cachedWebGLSupport = false;
      return false;
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedWebGLSupport = true;
    return true;
  } catch {
    cachedWebGLSupport = false;
    return false;
  }
}

/**
 * Detects software WebGL renderers (SwiftShader, llvmpipe, WARP) via GPU renderer string
 * so we can reduce pixel ratio / shadow passes without altering scene geometry or layout.
 */
export function detectSoftwareWebGL(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return true;
  }
  if (cachedSoftwareGl !== null) {
    return cachedSoftwareGl;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ||
      canvas.getContext('webgl')) as WebGLRenderingContext | WebGL2RenderingContext | null;
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

export interface NormalizedModelMetrics {
  center: THREE.Vector3;
  size: THREE.Vector3;
  scaleFactor: number;
  hiddenBackdropNodes: number;
  meshCount: number;
}

const STAGE_BACKDROP_NAME_RE = /\b(infinite studio floor|studio floor|studio backdrop)\b/i;

/**
 * Prepares the imported Blender GLB camera scene non-destructively for hero presentation:
 * - Hides the 200x200 Blender studio floor & backdrop planes so Amani Studio's hero photography remains visible
 *   and bounding-box centering reflects only the physical camera assembly.
 * - Preserves all original camera meshes, materials, clearcoat, and optical coatings while tuning shadows
 *   and studio IBL intensity.
 */
export function normalizeBlenderCameraScene(
  root: THREE.Object3D,
  options: { targetWidth?: number; enableShadows?: boolean } = {}
): NormalizedModelMetrics {
  const { targetWidth = 2.75, enableShadows = true } = options;

  let hiddenBackdropNodes = 0;
  let meshCount = 0;

  root.updateMatrixWorld(true);

  root.traverse((child) => {
    const name = child.name || '';
    if (STAGE_BACKDROP_NAME_RE.test(name)) {
      child.visible = false;
      hiddenBackdropNodes += 1;
      return;
    }

    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.visible = true;
      mesh.castShadow = enableShadows;
      mesh.receiveShadow = enableShadows;
      meshCount += 1;

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat) continue;
        if ('envMapIntensity' in mat && typeof mat.envMapIntensity === 'number') {
          mat.envMapIntensity = 1.25;
        }
        mat.needsUpdate = true;
      }
    }
  });

  const box = new THREE.Box3();
  const meshBox = new THREE.Box3();
  root.updateMatrixWorld(true);

  root.traverse((child) => {
    if (!child.visible) return;
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) {
        if (!mesh.geometry.boundingBox) {
          mesh.geometry.computeBoundingBox();
        }
        if (mesh.geometry.boundingBox) {
          meshBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
          box.union(meshBox);
        }
      }
    }
  });

  const center = new THREE.Vector3();
  const size = new THREE.Vector3(1, 1, 1);

  if (!box.isEmpty()) {
    box.getCenter(center);
    box.getSize(size);
  }

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scaleFactor = targetWidth / maxDim;

  return {
    center,
    size,
    scaleFactor,
    hiddenBackdropNodes,
    meshCount,
  };
}

/**
 * Generates a soft circular radial particle sprite texture in memory (zero network requests).
 */
export function createSoftParticleTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.28, 'rgba(255, 244, 224, 0.72)');
  grad.addColorStop(0.65, 'rgba(255, 228, 184, 0.18)');
  grad.addColorStop(1, 'rgba(255, 228, 184, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a soft elliptical studio contact shadow texture in memory for subtle grounding.
 */
export function createRadialShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(4, 4, 6, 0.72)');
  grad.addColorStop(0.45, 'rgba(4, 4, 6, 0.34)');
  grad.addColorStop(0.78, 'rgba(4, 4, 6, 0.08)');
  grad.addColorStop(1, 'rgba(4, 4, 6, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Disposes geometries, materials, and texture maps on a detached Three.js subtree.
 */
export function disposeObject3DResources(root: THREE.Object3D | null | undefined): void {
  if (!root) return;
  const texturesToDispose = new Set<THREE.Texture>();
  const materialsToDispose = new Set<THREE.Material>();

  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat) continue;
        materialsToDispose.add(mat);
        for (const value of Object.values(mat)) {
          if (value && (value as THREE.Texture).isTexture) {
            texturesToDispose.add(value as THREE.Texture);
          }
        }
      }
    }
  });

  texturesToDispose.forEach((tex) => tex.dispose());
  materialsToDispose.forEach((mat) => mat.dispose());
}
