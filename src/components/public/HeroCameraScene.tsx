import React, { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  createRadialShadowTexture,
  createSoftParticleTexture,
  detectSoftwareWebGL,
  detectWebGLSupport,
  disposeObject3DResources,
  normalizeBlenderCameraScene,
} from '../../lib/webgl';

const MODEL_PATH = '/models/amani_camera.glb';

interface HeroCameraSceneProps {
  scrollProgressRef: React.MutableRefObject<number>;
  slideIndexRef: React.MutableRefObject<number>;
  activeSlideIndex: number;
  isInViewport: boolean;
  prefersReducedMotion: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class HeroCameraErrorBoundary extends Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

// Per-slide subtle presentation poise & rim tint so the 3D camera feels responsive
// across all hero carousel disciplines without competing with slide crossfades.
const SLIDE_POSES = [
  { yawOffset: 0.0, pitchOffset: 0.0, rimColor: '#F5B041' }, // Photography
  { yawOffset: -0.14, pitchOffset: 0.04, rimColor: '#F59E0B' }, // Videography
  { yawOffset: 0.16, pitchOffset: -0.02, rimColor: '#E8B878' }, // Events & Conferences
  { yawOffset: -0.08, pitchOffset: 0.06, rimColor: '#FBBF24' }, // Podcast Production
  { yawOffset: 0.12, pitchOffset: 0.03, rimColor: '#D4A574' }, // Creative Production
  { yawOffset: -0.18, pitchOffset: -0.02, rimColor: '#93C5FD' }, // Livestreaming
];

const _targetRimColor = new THREE.Color('#F5B041');

function StudioEnvironment() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();
    const room = new RoomEnvironment();
    const envRT = pmrem.fromScene(room, 0.04);
    scene.environment = envRT.texture;
    room.dispose();
    pmrem.dispose();

    return () => {
      scene.environment = null;
      envRT.dispose();
    };
  }, [gl, scene]);

  return null;
}

interface ParticlesProps {
  isMobile: boolean;
  prefersReduced: boolean;
  scrollProgressRef: React.MutableRefObject<number>;
  entranceRef: React.MutableRefObject<number>;
}

function StudioParticles({
  isMobile,
  prefersReduced,
  scrollProgressRef,
  entranceRef,
}: ParticlesProps) {
  const pointsRef = useRef<THREE.Points>(null);
  const materialRef = useRef<THREE.PointsMaterial>(null);

  const count = prefersReduced ? 0 : isMobile ? 34 : 84;

  const { geometry, basePositions, phases, speeds } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const basePos = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const phaseArr = new Float32Array(count);
    const speedArr = new Float32Array(count);

    const warmAmber = new THREE.Color('#F5C87A');
    const warmIvory = new THREE.Color('#F5F0E6');
    const coolSlate = new THREE.Color('#B8CDE0');
    const palette = [warmAmber, warmIvory, warmIvory, coolSlate];

    for (let i = 0; i < count; i++) {
      // Deterministic golden-ratio distribution skewed toward mid/right studio space
      const seed = (i * 0.61803398875) % 1;
      const seed2 = ((i * 0.38196601125 + 0.17) % 1);
      const seed3 = ((i * 0.7548776662 + 0.41) % 1);

      const x = isMobile ? (seed - 0.45) * 3.6 : -0.4 + seed * 4.8;
      const y = (seed2 - 0.5) * 4.1;
      const z = -2.8 + seed3 * 4.2;

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      basePos[i * 3] = x;
      basePos[i * 3 + 1] = y;
      basePos[i * 3 + 2] = z;

      const tint = palette[i % palette.length];
      colors[i * 3] = tint.r;
      colors[i * 3 + 1] = tint.g;
      colors[i * 3 + 2] = tint.b;

      phaseArr[i] = seed * Math.PI * 2;
      speedArr[i] = 0.22 + seed2 * 0.34;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    return {
      geometry: geo,
      basePositions: basePos,
      phases: phaseArr,
      speeds: speedArr,
    };
  }, [count, isMobile]);

  const spriteTex = useMemo(() => createSoftParticleTexture(), []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      spriteTex?.dispose();
    };
  }, [geometry, spriteTex]);

  useFrame((state) => {
    if (!pointsRef.current || !materialRef.current || count === 0) return;

    const p = scrollProgressRef.current;
    const stageCFade = THREE.MathUtils.clamp(1 - (p - 0.56) / 0.38, 0, 1);
    const targetOpacity = (isMobile ? 0.28 : 0.4) * entranceRef.current * stageCFade;
    materialRef.current.opacity = targetOpacity;

    const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const t = state.clock.elapsedTime;

    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      const ph = phases[i];
      const sp = speeds[i];
      arr[idx] = basePositions[idx] + Math.sin(t * sp * 0.55 + ph) * 0.14;
      arr[idx + 1] = basePositions[idx + 1] + Math.cos(t * sp * 0.45 + ph * 1.3) * 0.16;
      arr[idx + 2] = basePositions[idx + 2] + Math.sin(t * sp * 0.35 + ph * 0.7) * 0.12;
    }
    posAttr.needsUpdate = true;
  });

  if (count === 0) return null;

  return (
    <points ref={pointsRef} geometry={geometry} frustumCulled={false}>
      <pointsMaterial
        ref={materialRef}
        map={spriteTex ?? undefined}
        size={isMobile ? 0.085 : 0.072}
        sizeAttenuation
        vertexColors
        transparent
        opacity={0}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

interface RigProps {
  scrollProgressRef: React.MutableRefObject<number>;
  slideIndexRef: React.MutableRefObject<number>;
  containerRef: React.RefObject<HTMLDivElement | null>;
  isSoftwareGl: boolean;
  isMobile: boolean;
  prefersReduced: boolean;
}

function CameraStageRig({
  scrollProgressRef,
  slideIndexRef,
  containerRef,
  isSoftwareGl,
  isMobile,
  prefersReduced,
}: RigProps) {
  const gltf = useGLTF(MODEL_PATH);
  const { viewport } = useThree();

  const pivotRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const rimLightRef = useRef<THREE.DirectionalLight>(null);

  // Smooth mutable animation values (never triggers React re-renders)
  const entranceRef = useRef(prefersReduced ? 1 : 0);
  const dampedScrollRef = useRef(0);
  const dampedSlideYawRef = useRef(0);
  const dampedSlidePitchRef = useRef(0);
  const dampedRimColorRef = useRef(new THREE.Color('#F5B041'));

  const clonedScene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const metrics = useMemo(
    () =>
      normalizeBlenderCameraScene(clonedScene, {
        targetWidth: 2.85,
        enableShadows: !isSoftwareGl && !isMobile,
      }),
    [clonedScene, isSoftwareGl, isMobile]
  );

  const shadowTexture = useMemo(() => createRadialShadowTexture(), []);

  useEffect(() => {
    return () => {
      disposeObject3DResources(clonedScene);
      shadowTexture?.dispose();
    };
  }, [clonedScene, shadowTexture]);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;

    // Stage A: smooth entrance settle without blocking hero readability
    if (prefersReduced) {
      entranceRef.current = 1;
    } else if (entranceRef.current < 0.999) {
      entranceRef.current = THREE.MathUtils.damp(entranceRef.current, 1, 3.6, delta);
    } else {
      entranceRef.current = 1;
    }

    // Smooth scroll synchronization (forward & backward scrubbing with physical weight)
    const rawScroll = THREE.MathUtils.clamp(scrollProgressRef.current, 0, 1);
    dampedScrollRef.current = prefersReduced
      ? rawScroll
      : THREE.MathUtils.damp(dampedScrollRef.current, rawScroll, 7.5, delta);
    const p = dampedScrollRef.current;

    // Stage B (0 -> 0.65): Hero showcase orbit & angle shift
    const stageB = THREE.MathUtils.smoothstep(p, 0, 0.68);
    // Stage C (0.62 -> 1.0): Transition out into About Us
    const stageC = THREE.MathUtils.smoothstep(p, 0.58, 0.98);

    // Subtle slide-specific pose & lighting cue
    const poseIdx = Math.abs(slideIndexRef.current) % SLIDE_POSES.length;
    const pose = SLIDE_POSES[poseIdx];
    dampedSlideYawRef.current = prefersReduced
      ? 0
      : THREE.MathUtils.damp(dampedSlideYawRef.current, pose.yawOffset, 2.2, delta);
    dampedSlidePitchRef.current = prefersReduced
      ? 0
      : THREE.MathUtils.damp(dampedSlidePitchRef.current, pose.pitchOffset, 2.2, delta);
    _targetRimColor.set(pose.rimColor);
    dampedRimColorRef.current.lerp(_targetRimColor, Math.min(1, delta * 2.5));

    // Responsive positioning: right ~42-45% on desktop, lower balanced placement on mobile
    const desktopScale = Math.min(1.02, Math.max(0.74, viewport.width / 8.0));
    const baseScale = isMobile ? Math.min(0.68, viewport.width / 3.9) : desktopScale;

    const baseX = isMobile ? 0.14 : Math.min(1.88, viewport.width * 0.235);
    const baseY = isMobile ? -0.48 : 0.14;
    const baseZ = isMobile ? -0.45 : 0.05;

    // Idle breathing motion (restrained, cinema-ad composure)
    const idleFactor = prefersReduced ? 0 : (1 - stageC * 0.85);
    const idleFloatY = Math.sin(t * 0.7) * 0.042 * idleFactor;
    const idleYaw = Math.sin(t * 0.42) * 0.055 * idleFactor;
    const idlePitch = Math.cos(t * 0.34) * 0.022 * idleFactor;
    const idleRoll = Math.sin(t * 0.29) * 0.012 * idleFactor;

    // Stage A subtle entrance offset
    const enterEase = 1 - Math.pow(1 - entranceRef.current, 3);
    const entranceOffsetY = (1 - enterEase) * -0.22;
    const entranceYawOffset = (1 - enterEase) * 0.24;
    const entranceScaleMult = 0.92 + 0.08 * enterEase;

    if (pivotRef.current) {
      // Position across Stage A + B + C
      pivotRef.current.position.set(
        baseX - stageB * (isMobile ? 0.12 : 0.28) - stageC * (isMobile ? 0 : 0.18),
        baseY + idleFloatY + entranceOffsetY + stageB * 0.06 - stageC * 0.78,
        baseZ + stageB * 0.38 - stageC * 1.35
      );

      // Smooth three-quarter cinema pose rotating cleanly to reveal top dials, lens barrel & mount
      pivotRef.current.rotation.set(
        0.12 + idlePitch + dampedSlidePitchRef.current + stageB * 0.14 + stageC * 0.12,
        -0.54 +
          idleYaw +
          entranceYawOffset +
          dampedSlideYawRef.current +
          stageB * 0.88 +
          stageC * 0.36,
        -0.03 + idleRoll - stageB * 0.04
      );

      const finalScale = baseScale * entranceScaleMult * (1 - stageC * 0.18);
      pivotRef.current.scale.setScalar(finalScale);
    }

    if (shadowRef.current) {
      const shadowMat = shadowRef.current.material as THREE.MeshBasicMaterial;
      shadowMat.opacity = 0.36 * enterEase * (1 - stageC);
      shadowRef.current.position.set(
        baseX - stageB * (isMobile ? 0.1 : 0.22),
        (isMobile ? -1.16 : -1.08) - stageC * 0.5,
        baseZ - 0.15
      );
      shadowRef.current.scale.setScalar(baseScale * (1 - stageC * 0.2));
    }

    // Subtle scroll & slide studio lighting sweep
    if (keyLightRef.current) {
      keyLightRef.current.position.set(
        4.2 - stageB * 2.4,
        4.6 + stageB * 0.8,
        4.8 - stageB * 1.2
      );
      keyLightRef.current.intensity = 2.15 + stageB * 0.35;
    }

    if (rimLightRef.current) {
      rimLightRef.current.color.copy(dampedRimColorRef.current);
      rimLightRef.current.position.set(
        -3.6 + stageB * 2.1,
        2.8 + stageB * 0.6,
        -4.2
      );
    }

    // Compositor-only Stage A entrance & Stage C fade-out on the Canvas host
    // (avoids transparency depth-sorting glitches across 480 complex sub-meshes)
    if (containerRef.current) {
      const fadeOut = 1 - THREE.MathUtils.smoothstep(p, 0.64, 0.96);
      const opacity = THREE.MathUtils.clamp(enterEase * fadeOut, 0, 1);
      containerRef.current.style.opacity = opacity.toFixed(3);
    }
  });

  const offsetPosition: [number, number, number] = [
    -metrics.center.x * metrics.scaleFactor,
    -metrics.center.y * metrics.scaleFactor,
    -metrics.center.z * metrics.scaleFactor,
  ];

  return (
    <>
      <StudioEnvironment />

      {/* 3-Point Cinema Studio Lighting Rig */}
      <hemisphereLight args={['#CAD8EE', '#1A1816', 0.85]} />

      {/* Warm Key Light */}
      <directionalLight
        ref={keyLightRef}
        color="#FFF0D8"
        intensity={2.2}
        position={[4.2, 4.6, 4.8]}
        castShadow={!isSoftwareGl && !isMobile}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={0.5}
        shadow-camera-far={18}
        shadow-camera-left={-3.5}
        shadow-camera-right={3.5}
        shadow-camera-top={3.5}
        shadow-camera-bottom={-3.5}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />

      {/* Cool Controlled Fill Light */}
      <directionalLight color="#B7CCE6" intensity={0.95} position={[-4.8, 1.4, 3.6]} />

      {/* Warm Amber Studio Rim Light separating chassis from dark backdrop */}
      <directionalLight
        ref={rimLightRef}
        color="#F5B041"
        intensity={2.65}
        position={[-3.6, 2.8, -4.2]}
      />

      {/* Subtle Top Specular Catchlight for Sapphire / Violet Lens Coatings */}
      <pointLight color="#FFF8EC" intensity={4.5} distance={14} decay={1.6} position={[1.8, 2.4, 4.2]} />

      {/* Floating Studio Depth Particles */}
      <StudioParticles
        isMobile={isMobile}
        prefersReduced={prefersReduced}
        scrollProgressRef={scrollProgressRef}
        entranceRef={entranceRef}
      />

      {/* Soft Radial Grounding Shadow */}
      {shadowTexture && (
        <mesh
          ref={shadowRef}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[1.6, -1.08, 0]}
          renderOrder={1}
        >
          <planeGeometry args={[3.4, 2.4]} />
          <meshBasicMaterial
            map={shadowTexture}
            transparent
            opacity={0.35}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Centered, Normalized Blender Camera Assembly */}
      <group ref={pivotRef}>
        <primitive
          object={clonedScene}
          position={offsetPosition}
          scale={metrics.scaleFactor}
        />
      </group>
    </>
  );
}

export default function HeroCameraScene({
  scrollProgressRef,
  slideIndexRef,
  activeSlideIndex,
  isInViewport,
  prefersReducedMotion,
}: HeroCameraSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [contextLost, setContextLost] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );

  const webglSupported = useMemo(() => detectWebGLSupport(), []);
  const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);

  useEffect(() => {
    slideIndexRef.current = activeSlideIndex;
  }, [activeSlideIndex, slideIndexRef]);

  useEffect(() => {
    const onResize = () => {
      setIsMobile(window.innerWidth < 1024);
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (!webglSupported || contextLost) {
    return null;
  }

  return (
    <HeroCameraErrorBoundary>
      <div
        ref={containerRef}
        aria-hidden="true"
        className="w-full h-full pointer-events-none select-none will-change-transform"
        style={{ opacity: prefersReducedMotion ? 1 : 0 }}
      >
        <Canvas
          dpr={isSoftwareGl ? 1 : isMobile ? [1, 1.35] : [1, 2]}
          frameloop={isInViewport ? 'always' : 'never'}
          shadows={!isSoftwareGl && !isMobile}
          camera={{ position: [0, 0.22, 7.6], fov: 34, near: 0.1, far: 50 }}
          gl={{
            antialias: !isSoftwareGl,
            alpha: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.15,
            outputColorSpace: THREE.SRGBColorSpace,
          }}
          onCreated={({ gl }) => {
            const canvas = gl.domElement;
            const handleLost = (e: Event) => {
              e.preventDefault();
              setContextLost(true);
            };
            const handleRestored = () => {
              setContextLost(false);
            };
            canvas.addEventListener('webglcontextlost', handleLost, false);
            canvas.addEventListener('webglcontextrestored', handleRestored, false);
          }}
        >
          <Suspense fallback={null}>
            <CameraStageRig
              scrollProgressRef={scrollProgressRef}
              slideIndexRef={slideIndexRef}
              containerRef={containerRef}
              isSoftwareGl={isSoftwareGl}
              isMobile={isMobile}
              prefersReduced={prefersReducedMotion}
            />
          </Suspense>
        </Canvas>
      </div>
    </HeroCameraErrorBoundary>
  );
}
