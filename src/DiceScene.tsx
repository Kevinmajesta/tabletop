import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { dieShape, frameRate, trayWidth, trayDepth, type DiceRoll } from '../server/dice-physics';
import type { DiceSkin, PlayerColor } from '../server/tabletop';
import { automaticDiceNumberColor, diceSkinMaterial, loadDiceSkinImage } from './dice-skins';

function diceMaterial(color: number, skin: DiceSkin) {
  const theme = diceSkinMaterial(skin);
  return new THREE.MeshStandardMaterial({
    color: theme ? new THREE.Color(color).lerp(new THREE.Color(0xffffff), .75) : color,
    flatShading: true,
    roughness: theme?.roughness ?? .32,
    metalness: theme?.metalness ?? .12,
  });
}

function createDie(die: DiceRoll['dice'][number], material: THREE.MeshStandardMaterial, skin: DiceSkin, faceInk: PlayerColor) {
  const shape = dieShape(die.sides);
  const group = new THREE.Group();
  const vertices: number[] = [], bodyUvs: number[] = [];
  const ink = new THREE.Color(faceInk);
  for (const face of shape.faces) {
    const normal = new THREE.Vector3(...face.normal);
    const center = new THREE.Vector3(...face.center);
    const u = new THREE.Vector3(...shape.vertices[face.indices[0]]).sub(center).normalize();
    const v = normal.clone().cross(u);
    const points = face.indices.map(index => {
      const point = new THREE.Vector3(...shape.vertices[index]).sub(center);
      return new THREE.Vector2(point.dot(u), point.dot(v));
    });
    const bounds = points.reduce((box, point) => box.expandByPoint(point), new THREE.Box2());
    const size = bounds.getSize(new THREE.Vector2());
    const uv = (point: THREE.Vector2) => [(point.x - bounds.min.x) / size.x, (point.y - bounds.min.y) / size.y];
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const context = canvas.getContext('2d')!;
    context.fillStyle = faceInk;
    context.textAlign = 'center'; context.textBaseline = 'middle';
    if (skin !== 'classic') {
      context.strokeStyle = ink.r * .2126 + ink.g * .7152 + ink.b * .0722 < .18 ? '#fff6e5' : '#20170f';
      context.lineJoin = 'round';
      context.lineWidth = 4;
    }
    const labels = die.sides === 4
      ? face.indices.map(index => String(shape.faces.find(other => !other.indices.includes(index))!.value))
      : [die.percentile === 'tens' ? String((face.value - 1) * 10).padStart(2, '0') : String(face.value)];
    context.font = `700 ${labels.length === 1 && labels[0].length > 1 ? 56 : labels.length === 1 ? 72 : 44}px Georgia, serif`;
    const labelPoint = points.reduce((sum, point) => sum.add(new THREE.Vector2(...uv(point))), new THREE.Vector2()).divideScalar(points.length);
    const drawLabel = (label: string, x: number, y: number) => {
      if (skin !== 'classic') context.strokeText(label, x, y);
      context.fillText(label, x, y);
    };
    if (labels.length === 1) drawLabel(labels[0], labelPoint.x * 256, (1 - labelPoint.y) * 256);
    else points.forEach((point, index) => { const [x, y] = uv(point); drawLabel(labels[index], 68 + x * 120, 68 + (1 - y) * 120); });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const positions: number[] = [], uvs: number[] = [];
    for (let i = 1; i < face.indices.length - 1; i++) for (const index of [0, i, i + 1]) {
      positions.push(...shape.vertices[face.indices[index]]);
      uvs.push(...uv(points[index]));
    }
    vertices.push(...positions);
    for (let i = 0; i < uvs.length; i += 2) {
      const x = face.value & 1 ? uvs[i + 1] : uvs[i];
      const y = face.value & 1 ? 1 - uvs[i] : uvs[i + 1];
      bodyUvs.push(face.value & 2 ? 1 - x : x, face.value & 2 ? 1 - y : y);
    }
    const labelGeometry = new THREE.BufferGeometry();
    labelGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    labelGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    const number = new THREE.Mesh(labelGeometry, new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }));
    number.position.copy(normal).multiplyScalar(.008);
    group.add(number);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(bodyUvs, 2));
  geometry.computeVertexNormals();
  const body = new THREE.Mesh(geometry, material);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  group.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 12), new THREE.LineBasicMaterial({ color: diceSkinMaterial(skin)?.palette[2] ?? 0x6b5031, transparent: true, opacity: .4 })));
  group.scale.setScalar(1.7);
  return group;
}

function applyDiceSkin(skin: DiceSkin, material: THREE.MeshStandardMaterial, render: () => void) {
  let disposed = false;
  if (skin !== 'classic') void loadDiceSkinImage(skin).then(image => {
    if (!image || disposed) return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 256, 256);
    context.globalAlpha = 1;
    context.drawImage(image, 0, 0, 256, 256);
    material.map = new THREE.CanvasTexture(canvas);
    material.map.colorSpace = THREE.SRGBColorSpace;
    const theme = diceSkinMaterial(skin);
    if (theme) {
      material.emissive.set(theme.palette[3]);
      material.emissiveIntensity = .12;
      material.emissiveMap = material.map;
    }
    material.needsUpdate = true;
    render();
  });
  return () => { disposed = true; };
}

function disposeDiceObjects(root: THREE.Object3D) {
  const materials = new Set<THREE.Material>();
  root.traverse(object => {
    if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
      object.geometry.dispose();
      (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => materials.add(material));
    }
  });
  materials.forEach(material => {
    if ('map' in material && material.map instanceof THREE.Texture) material.map.dispose();
    material.dispose();
  });
}

export function DiceAppearancePreview({ color, numberColor, skin }: { color: number; numberColor?: PlayerColor; skin: DiceSkin }) {
  const holder = useRef<HTMLDivElement>(null);
  const viewport = useRef<{ scene: THREE.Scene; draw: () => boolean } | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true }); }
    catch { return; }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, .1, 20);
    camera.position.set(2.4, 2, 6.6);
    camera.lookAt(0, 0, 0);
    const light = new THREE.DirectionalLight(0xffe6bc, 3);
    light.position.set(-5, 14, 6);
    scene.add(new THREE.HemisphereLight(0xfff3da, 0x354539, 2.4), light);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    element.appendChild(renderer.domElement);

    const draw = () => {
      if (renderer.getContext().isContextLost()) return false;
      renderer.render(scene, camera);
      return true;
    };
    const resize = () => {
      const width = Math.max(1, element.clientWidth);
      const height = Math.max(1, element.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      draw();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    viewport.current = { scene, draw };
    resize();

    const lost = (event: Event) => {
      event.preventDefault();
      setReady(false);
    };
    const restored = () => setReady(draw());
    renderer.domElement.addEventListener('webglcontextlost', lost);
    renderer.domElement.addEventListener('webglcontextrestored', restored);
    return () => {
      viewport.current = null;
      observer.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      renderer.domElement.removeEventListener('webglcontextrestored', restored);
      renderer.forceContextLoss();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  useEffect(() => {
    const active = viewport.current;
    if (!active) return;
    const material = diceMaterial(color, skin);
    const die = createDie({ sides: 20 }, material, skin, numberColor ?? automaticDiceNumberColor(color, skin));
    die.rotation.set(.15, .2, -.12);
    active.scene.add(die);
    setReady(active.draw());
    const stopLoading = applyDiceSkin(skin, material, active.draw);
    return () => {
      stopLoading();
      active.scene.remove(die);
      disposeDiceObjects(die);
    };
  }, [color, numberColor, skin]);

  return <div className={ready ? 'dice-preview-canvas is-ready' : 'dice-preview-canvas'} aria-hidden="true" ref={holder} />;
}

export default function DiceScene({ roll, onComplete, color = 0xf3e5cb, numberColor, skin = 'classic' }: { roll: DiceRoll; onComplete: () => void; color?: number; numberColor?: PlayerColor; skin?: DiceSkin }) {
  const holder = useRef<HTMLDivElement>(null);
  const complete = useRef(onComplete);
  const [failed, setFailed] = useState(false);
  complete.current = onComplete;

  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
    catch { setFailed(true); complete.current(); return; }
    const scene = new THREE.Scene();
    renderer.setClearColor(0x000000, 0);
    const camera = new THREE.PerspectiveCamera(40, 1, .1, 100);
    camera.position.set(0, 22, 0.01);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    scene.add(new THREE.HemisphereLight(0xfff3da, 0x354539, 2.4));
    const light = new THREE.DirectionalLight(0xffe6bc, 3);
    light.position.set(-5, 14, 6); light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    Object.assign(light.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 });
    light.shadow.bias = -.001;
    scene.add(light);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(trayWidth, .3, trayDepth), new THREE.ShadowMaterial({ opacity: .25 }));
    floor.position.y = -.15; floor.receiveShadow = true; scene.add(floor);
    const material = diceMaterial(color, skin);
    const faceInk = numberColor ?? automaticDiceNumberColor(color, skin);
    const dice = roll.dice.map(die => {
      const group = createDie(die, material, skin, faceInk);
      group.scale.setScalar(2);
      scene.add(group);
      return group;
    });
    const resize = () => {
      const width = Math.max(1, element.clientWidth), height = Math.max(1, element.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      const requestedRatio = Math.min(window.devicePixelRatio || 1, 2);
      const ratio = Math.min(requestedRatio, renderer.capabilities.maxTextureSize / Math.max(width, height), Math.sqrt(16000000 / (width * height)));
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      renderer.render(scene, camera);
    };
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    element.appendChild(renderer.domElement);
    const observer = new ResizeObserver(resize); observer.observe(element); resize();
    let frame = 0, done = false;
    const stopLoading = applyDiceSkin(skin, material, () => renderer.render(scene, camera));

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    const q = new THREE.Quaternion();
    const draw = (now: number) => {
      const index = reduced ? roll.frames.length - 1 : Math.max(0, Math.min(roll.frames.length - 1, (now - start) / 1000 * frameRate));
      const lower = Math.floor(index), upper = Math.min(lower + 1, roll.frames.length - 1), mix = index - lower;
      dice.forEach((die, i) => {
        const a = roll.frames[lower][i], b = roll.frames[upper][i];
        die.position.fromArray(a.p).lerp(new THREE.Vector3().fromArray(b.p), mix);
        die.quaternion.fromArray(a.q).slerp(q.fromArray(b.q), mix);
      });
      const center = new THREE.Vector3(0, 0, 0);
      const radius = Math.hypot(trayWidth / 2, trayDepth / 2) + 2;
      const verticalAngle = THREE.MathUtils.degToRad(camera.fov / 2);
      const horizontalAngle = Math.atan(Math.tan(verticalAngle) * camera.aspect);
      const distance = Math.max(9, radius / Math.sin(Math.min(verticalAngle, horizontalAngle)));
      camera.position.set(center.x, center.y + distance, center.z + 0.01);
      camera.up.set(0, 0, -1);
      camera.lookAt(center);
      renderer.render(scene, camera);
      if (index < roll.frames.length - 1) frame = requestAnimationFrame(draw);
      else if (!done) { done = true; complete.current(); }
    };
    frame = requestAnimationFrame(draw);
    const contextLost = (event: Event) => { event.preventDefault(); cancelAnimationFrame(frame); setFailed(true); complete.current(); };
    renderer.domElement.addEventListener('webglcontextlost', contextLost);
    return () => {
      stopLoading();
      cancelAnimationFrame(frame); observer.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', contextLost);
      disposeDiceObjects(scene);
      renderer.dispose(); renderer.domElement.remove();
    };
  }, [roll, color, numberColor, skin]);

  return <><div className="dice-scene" ref={holder} aria-hidden="true"/>{failed && <p className="dice-render-error">Tampilan 3D tidak tersedia. Hasil fisika server tetap ditampilkan.</p>}</>;
}
