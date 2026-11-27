import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls, RoundedBox } from '@react-three/drei';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef, RefObject } from 'react';
import { Group, Path, Shape, Vector3 } from 'three';
import type { MeshStandardMaterial } from 'three';
import { COLUMNS } from '../game';
import type { Side } from '../game';
import CloudOverlay from './CloudOverlay';
import { DISC } from './sceneTypes';
import type { CloudState, SceneProps } from './sceneTypes';

const unit = .76;
const xFor = (col: number) => (col - 4) * unit;
const yFor = (row: number) => 5.08 - row * .70;
const plateDepth = .13;
const plateBevel = .045;
const rearZ = -.51;
const discFaceZ = .12;
// Plane at the center of the open channel, not on the front of the board.
const channelZ = (rearZ + plateDepth) / 2;
const puffs = [[-.93, -.06, 0, .59], [-.49,.26,.03,.77], [.05,.50,.02,.86], [.68,.23,0,.69], [1.02,-.09,.06,.51], [.24,-.18,.26,.76], [-.46,-.21,.28,.65]];

function SceneSettings({ busy, onFallback }: { busy: boolean; onFallback: () => void }) {
  const { gl, camera, size, invalidate } = useThree();
  useEffect(() => {
    const canvas = gl.domElement;
    const lost = (e: Event) => { e.preventDefault(); onFallback(); };
    canvas.addEventListener('webglcontextlost', lost);
    return () => canvas.removeEventListener('webglcontextlost', lost);
  }, [gl, onFallback]);
  useEffect(() => {
    if ('zoom' in camera) { camera.zoom = Math.min(size.width / (size.width < 700 ? 11.8 : 13.8), size.height / 8.5); camera.updateProjectionMatrix(); invalidate(); }
  }, [camera, size.width, size.height, invalidate]);
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(invalidate, 1000 / 24);
    return () => clearInterval(timer);
  }, [busy, invalidate]);
  return null;
}
type Portal = RefObject<HTMLDivElement>;
function Cloud({ cloud, reduced, portal, onCloudAnchor }: { cloud: CloudState; reduced: boolean; portal: Portal; onCloudAnchor: SceneProps['onCloudAnchor'] }) {
  const group = useRef<Group>(null);
  const body = useRef<Group>(null);
  const face = useRef<Group>(null);
  const mouth = useRef<Group>(null);
  const gust = useRef(0);
  const waiting = useRef(0);
  const anchor = useMemo(() => new Vector3(), []);
  useEffect(() => { if (cloud.gust) gust.current = 1; }, [cloud.gust]);
  const sign = cloud.side === 'X' ? -1 : 1;
  const storm = cloud.mood === 'panicking' ? '#737792' : cloud.mood === 'nervous' ? '#aebccc' : cloud.mood === 'confident' ? '#fffdf2' : cloud.side === 'X' ? '#ffe9c6' : '#dce8ff';
  useFrame(({ clock, pointer }, delta) => {
    if (!group.current || !body.current || reduced) return;
    const t = clock.elapsedTime;
    gust.current = Math.max(0, gust.current - delta * 1.55);
    waiting.current = cloud.busy && !cloud.thinking ? waiting.current + delta : 0;
    group.current.position.y = 3.03 + Math.sin(t * 1.7 + sign) * .12;
    body.current.rotation.z = Math.sin(t * (cloud.thinking || cloud.loading !== undefined ? 4 : 1.4)) * .039 + Math.sin(gust.current * Math.PI) * sign * .41;
    body.current.scale.set(cloud.seat === 'gemma' ? 1.13 : .99, cloud.thinking ? 1.09 : 1, 1);
    body.current.children.forEach((mesh, i) => {
      const puff = puffs[i];
      mesh.position.x = puff[0] * (1 + Math.sin(gust.current * Math.PI) * 1.2) + Math.sin(t * (cloud.thinking ? 4 : 1.6) + i) * .035;
      mesh.position.y = puff[1] + Math.sin(gust.current * Math.PI) * Math.sin(i * 8) * .65;
    });
    if (face.current) {
      face.current.position.x = cloud.seat === 'human' ? pointer.x * .12 : cloud.mood === 'nervous' ? Math.sin(t * 12) * .051 : 0;
      face.current.position.y = cloud.seat === 'human' ? pointer.y * .11 : 0;
    }
    if (mouth.current) mouth.current.scale.y = waiting.current > 4 && waiting.current < 5.3 ? 1 + 2.1 * Math.sin((waiting.current - 4) / 1.3 * Math.PI) : 1;
  });
  useFrame(({ camera, size }) => {
    if (!group.current) return;
    group.current.localToWorld(anchor.set(0, -.63, 1.05)).project(camera);
    onCloudAnchor(cloud.side, (anchor.x + 1) * size.width / 2, (1 - anchor.y) * size.height / 2);
  });
  return <group ref={group} position={[sign * 4.55, 3.03, .3]} rotation={[0, -sign * .13, 0]}>
    <group ref={body}>
      {puffs.map(([x,y,z,r], i) => <mesh key={i} position={[x,y,z]} scale={cloud.loading !== undefined ? .72 + cloud.loading / 370 : 1}>
        <sphereGeometry args={[r, 20, 14]} />
        <meshStandardMaterial color={i === 0 && cloud.side === 'X' && !cloud.mood ? '#ffdfb3' : storm} roughness={.79} transparent={cloud.loading !== undefined} opacity={cloud.loading !== undefined ? .35 + cloud.loading / 160 : 1} />
      </mesh>)}
    </group>
    <group ref={face}>
      {[-.31,.31].map(x => <group key={x} position={[x,.025,.99]}>
        {cloud.seat === 'lfm' && <mesh><torusGeometry args={[.21,.023,8,26]} /><meshStandardMaterial color="#454b59" /></mesh>}
        <mesh scale={[1, cloud.mood === 'smug' ? .42 : 1.3, .6]}>
          <sphereGeometry args={[.077,12,8]} /><meshStandardMaterial color="#343443" />
        </mesh>
        <mesh position={[.022,.032,.045]}><sphereGeometry args={[.022,8,6]} /><meshBasicMaterial color="white" /></mesh>
      </group>)}
      {cloud.seat === 'lfm' && <RoundedBox args={[.24,.045,.04]} radius={.02} position={[0,.05,.99]}><meshStandardMaterial color="#454b59" /></RoundedBox>}
      {cloud.seat === 'gemma' && <mesh position={[.04,.52,.94]} rotation={[0,0,.12]} scale={[.85,1.2,.54]}><octahedronGeometry args={[.19]} /><meshStandardMaterial color="#9a7cfa" emissive="#5b39a8" emissiveIntensity={.24} /></mesh>}
      <group position={[0,-.18,1.016]} ref={mouth}><mesh rotation={[0,0,Math.PI]}><torusGeometry args={[.108,.021,8,16,Math.PI]} /><meshStandardMaterial color="#454253" /></mesh></group>
      {[-.52,.52].map(x => <mesh key={x} position={[x,-.15,.93]} scale={[1.4,.6,.42]}><sphereGeometry args={[.097,10,7]} /><meshStandardMaterial color={cloud.side === 'X' ? '#f7b08e' : '#c1aff0'} /></mesh>)}
    </group>
    <Html portal={portal} center position={[0,-.06,1.1]} zIndexRange={[5,2]}><CloudOverlay cloud={cloud} /></Html>
  </group>;
}

function Disc({ side, col, row, drop, win, ghost, reduced, speed, above }: {
  side: Side; col: number; row: number; drop?: boolean; win?: boolean; ghost?: boolean; reduced: boolean; speed: number; above?: boolean;
}) {
  const mesh = useRef<Group>(null), age = useRef(0);
  const eyes = useRef<Group>(null);
  const discSurface = useRef<MeshStandardMaterial>(null);
  const discRim = useRef<MeshStandardMaterial>(null);
  const fade = useRef(0);
  const falling = useRef(drop);
  const initialY = useRef(drop && !reduced ? 5.65 : above ? 5.47 : yFor(row));
  const target = above ? 5.47 : yFor(row);
  useFrame((state, delta) => {
    if (!mesh.current) return;
    if (reduced) {
      if (falling.current && fade.current < 1) {
        fade.current = Math.min(1, fade.current + delta * 6);
        if (discSurface.current) discSurface.current.opacity = fade.current;
        if (discRim.current) discRim.current.opacity = fade.current;
      }
      return;
    }
    age.current += Math.min(delta, .06) * speed;
    const t = age.current, flight = Math.min(1, t / .68), bounce = t - .68;
    const hop = bounce > 0 && bounce < .25 ? Math.sin(bounce / .25 * Math.PI) * .31 : 0;
    mesh.current.position.y = target + (above ? Math.sin(state.clock.elapsedTime * 4) * .075 : falling.current ? (5.65 - target) * (1 - flight ** 2) + hop : 0);
    if (win) {
      mesh.current.position.y += Math.max(0, Math.sin(state.clock.elapsedTime * 5 + col * .25)) * .19;
      mesh.current.rotation.y = Math.sin(state.clock.elapsedTime * 3 + col * .22) * .10;
    }
    const squeeze = falling.current && bounce >= 0 && bounce < .1 ? Math.sin(bounce * Math.PI / .1) * .14 : 0;
    mesh.current.scale.set(1 + squeeze, 1 - squeeze, 1);
    if (eyes.current) eyes.current.scale.y = (state.clock.elapsedTime + .61 * col + row * .27) % 6.3 < .14 ? .14 : 1;
  });
  return <group position={[xFor(col), reduced ? target : ghost ? target : initialY.current, channelZ]} ref={mesh}>
    <mesh rotation={[Math.PI / 2,0,0]}><cylinderGeometry args={[.30,.30,.21,32]} />
      <meshStandardMaterial ref={discSurface} color={DISC[side]} transparent={ghost || (reduced && falling.current)} opacity={ghost ? .46 : reduced && falling.current ? fade.current : 1} roughness={.31} />
    </mesh>
    <mesh position={[0,0,.11]}><torusGeometry args={[.246,.014,7,30]} /><meshStandardMaterial ref={discRim} color={side === 'X' ? '#ffe1a0' : '#dee3ff'} transparent={ghost || (reduced && falling.current)} opacity={ghost ? .42 : reduced && falling.current ? fade.current : 1} /></mesh>
    {!ghost && <><mesh position={[0,-.047,discFaceZ]} rotation={[0,0,Math.PI]}><torusGeometry args={[.05,.009,5,10,Math.PI]} /><meshBasicMaterial color="#554663" /></mesh>
      <group ref={eyes}>{[-.082,.082].map(x => <mesh key={x} position={[x,.028,discFaceZ]}><sphereGeometry args={[.022,7,6]} /><meshBasicMaterial color="#554663" /></mesh>)}</group></>}
  </group>;
}

function Board({ game, canDrop, onDrop, winner, legal, reduced, speed, aim, drop, portal }: SceneProps & { portal: Portal }) {
  const [hover, setHover] = useState<number>();
  const frameGroup = useRef<Group>(null), winTime = useRef(0);
  useEffect(() => { winTime.current = 0; if (frameGroup.current) frameGroup.current.rotation.z = 0; }, [!!winner]);
  useFrame((_, delta) => {
    if (!winner || reduced || !frameGroup.current) return;
    winTime.current += delta;
    frameGroup.current.rotation.z = Math.sin(winTime.current * 13) * .08 * Math.exp(-4 * winTime.current);
  });
  const hovered = aim?.column ?? (canDrop ? hover : undefined);
  const landing = hovered ? game.landing(hovered) : null;
  const previewSide = aim?.side ?? game.side;
  const frame = useMemo(() => {
    const s = new Shape();
    s.moveTo(-2.7,.42); s.lineTo(2.7,.42); s.quadraticCurveTo(2.95,.42,2.95,.68);
    s.lineTo(2.95,4.91); s.quadraticCurveTo(2.95,5.16,2.7,5.16);
    s.lineTo(-2.7,5.16); s.quadraticCurveTo(-2.95,5.16,-2.95,4.91);
    s.lineTo(-2.95,.68); s.quadraticCurveTo(-2.95,.42,-2.7,.42);
    for (const col of COLUMNS) for (let row = 1; row <= 6; row++) {
      const hole = new Path(); hole.absarc(xFor(col),yFor(row),.305,0,Math.PI * 2,true); s.holes.push(hole);
    }
    return s;
  }, []);
  return <group ref={frameGroup}>
    {[0,rearZ].map((z, i) => <mesh key={z} position={[0,0,z]}>
      <extrudeGeometry args={[frame, { depth: plateDepth, bevelEnabled: true, bevelSize: .022, bevelThickness: plateBevel, bevelSegments: 2, curveSegments: 11, steps: 1 }]} />
      <meshStandardMaterial color={i ? '#387872' : '#54a79a'} roughness={.36} metalness={.045} />
    </mesh>)}
    {[-2.78,2.78].map(x => <group key={x}>
      <RoundedBox args={[.25,4.87,.69]} radius={.08} position={[x,2.69,-.15]}><meshStandardMaterial color="#3d8b81" /></RoundedBox>
      <RoundedBox args={[.57,.25,1.45]} radius={.09} position={[x,.32,-.08]}><meshStandardMaterial color="#438d81" /></RoundedBox>
    </group>)}
    {COLUMNS.slice(0,-1).map(col => <mesh key={col} position={[xFor(col) + unit / 2,2.85,channelZ]}>
      <boxGeometry args={[.07,4.65,.29]} /><meshStandardMaterial color="#397f75" roughness={.55} />
    </mesh>)}
    {[.075,-.45].map(z => <RoundedBox key={z} args={[5.85,.48,.22]} radius={.075} position={[0,4.99,z]}><meshStandardMaterial color={z > 0 ? '#5eb0a1' : '#438e83'} roughness={.34} /></RoundedBox>)}
    {COLUMNS.map(col => <group key={col}>
      <Html portal={portal} center position={[xFor(col),4.993,.222]} zIndexRange={[4,1]}>
        <button tabIndex={0} aria-label={`Drop in column ${col}`} aria-disabled={!canDrop || game.landing(col) === null}
          className={`column-number ${legal ? game.landing(col) ? 'allowed' : 'blocked' : ''} ${aim?.column === col ? 'aimed' : ''}`}
          onPointerEnter={() => setHover(col)} onPointerLeave={() => setHover(undefined)} onFocus={() => setHover(col)} onBlur={() => setHover(undefined)}
          onClick={() => canDrop && onDrop(col)}>{col}</button>
      </Html>
      <mesh position={[xFor(col),2.75,.51]} onPointerOver={() => setHover(col)} onPointerOut={() => setHover(undefined)}
        onClick={e => { if (canDrop && e.delta < 5) onDrop(col); }}>
        <planeGeometry args={[.76,4.55]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>)}
    {game.grid.map((row,r) => row.map((side,c) => {
      if (!side) return null;
      const fresh = drop?.row === r+1 && drop.column === c+1;
      return <Disc key={`${r}-${c}`} side={side} col={c+1} row={r+1} reduced={reduced} speed={speed} drop={fresh}
        win={winner?.cells.some(([rr,cc]) => r+1 === rr && c+1 === cc)} />;
    }))}
    {hovered && landing !== null && <>
      <Disc key={`${hovered}-${landing}`} side={previewSide} col={hovered} row={1} speed={speed} reduced={reduced} above />
      <Disc side={previewSide} col={hovered} row={landing} speed={speed} reduced={reduced} ghost />
    </>}
  </group>;
}

function SetPiece() {
  return <group>
    <mesh position={[0,-.19,0]} scale={[1,.42,.43]}><cylinderGeometry args={[6.02,5.71,1.28,64]} />
      <meshStandardMaterial color="#dda973" roughness={.78} /></mesh>
    <mesh position={[0,.095,0]} scale={[1,1,.43]}><cylinderGeometry args={[6.03,6.03,.17,64]} />
      <meshStandardMaterial color="#f6d4a1" roughness={.68} /></mesh>
    {[4.37,4.67,-4.64].map((x,i) => <mesh key={x} position={[x,.255,1.12+i*.19]} rotation={[.07,0,i*.21]}>
      <cylinderGeometry args={[.27,.27,.14,29]} /><meshStandardMaterial color={i===2 ? '#ffc56c' : '#a9baff'} />
    </mesh>)}
    <mesh position={[0,.189,.69]} rotation={[-Math.PI/2,0,0]} scale={[3.24,.8,1]}><circleGeometry args={[1,40]} /><meshBasicMaterial color="#503328" transparent opacity={.11} depthWrite={false} /></mesh>
  </group>;
}
function CameraRig({ clouds, reduced, winner }: Pick<SceneProps, 'clouds' | 'reduced' | 'winner'>) {
  const control = useRef<ComponentRef<typeof OrbitControls>>(null);
  const baseY = useThree(state => state.size.width < 700 ? 1.5 : 2.4);
  const age = useRef(0);
  useEffect(() => { age.current = 0; }, [!!winner]);
  useFrame(({ camera, clock }, delta) => {
    if (!control.current || reduced) return;
    age.current += delta;
    const active = clouds.find(cloud => cloud.active);
    const target = control.current.target;
    const focus = active?.thinking ? (active.side === 'X' ? -1 : 1) * .47 : 0;
    const shake = active?.mood === 'panicking' ? .035 * Math.sin(clock.elapsedTime * 39) : 0;
    const next = target.x + (focus + shake - target.x) * Math.min(delta * 4, 1);
    camera.position.x += next - target.x;
    target.x = next;
    const lift = winner && age.current < 1.1 ? .15 * Math.sin(age.current / 1.1 * Math.PI) : 0;
    const nextY = target.y + (baseY + lift - target.y) * Math.min(delta * 4, 1);
    camera.position.y += nextY - target.y; target.y = nextY;
  });
  return <OrbitControls ref={control} target={[0,baseY,0]} enablePan={false} enableRotate={!reduced}
    autoRotate={!clouds.some(cloud => cloud.busy) && !reduced} autoRotateSpeed={.28} minAzimuthAngle={-.24} maxAzimuthAngle={.24}
    minPolarAngle={1.12} maxPolarAngle={1.49} minZoom={15} maxZoom={168} />;
}

export default function SkyScene(props: SceneProps) {
  const busy = props.clouds.some(cloud => cloud.busy);
  const portal = useRef<HTMLDivElement>(null!);
  return <><div className="scene-overlays" ref={portal} /><Canvas orthographic dpr={[1,1.45]} frameloop={busy ? 'demand' : 'always'} camera={{ position: [.55,6.15,17], near: .1, far: 100 }}
    gl={{ antialias: true, powerPreference: 'low-power' }} fallback={<button onClick={props.onFallback}>Open Simple view</button>}>
    <SceneSettings busy={busy} onFallback={props.onFallback} />
    <ambientLight intensity={1.42} color="#fff9ef" />
    <directionalLight position={[-4,8,6]} intensity={2.2} color="#fff4e0" />
    <directionalLight position={[5,4,-4]} intensity={1.35} color="#b0cdff" />
    <SetPiece />
    <Board {...props} portal={portal} />
    {props.clouds.map(cloud => <Cloud key={cloud.side} cloud={cloud} reduced={props.reduced} portal={portal} onCloudAnchor={props.onCloudAnchor} />)}
    <CameraRig {...props} />
  </Canvas></>;
}
