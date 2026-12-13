import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  isKayKitModelKind,
  resolveKayKitTemplateKey,
  selectKayKitClips,
  computeKayKitNormalization,
  computeKayKitWalkTimeScale,
  computeArcaneOrbFlightPose,
  computeCrossbowBoltFlightPose,
  computeWeaponSpawnOrigin,
  computeWorldProjectilePoint,
  isDedicatedRangedClip,
  selectLightningTargets,
  computeUnitSpellModifiers,
  isBlenderWidgetObject,
  stripRootMotionPositionTracks,
  stripRootMotionPositionAndScaleTracks,
  stripAllPositionAndScaleTracks,
  selectBabyDragonClips,
  computeBabyDragonNormalization,
  selectClassicSkeletonClips,
  findRigifyBoneByNameOrPrefix,
  RIGIFY_STONE_GOLEM_BONES,
  FREEZE_TINT_HEX,
  POISON_TINT_HEX,
  RAGE_TINT_HEX,
  KAYKIT_SCALE_FACTOR,
  CLASSIC_SKELETON_SCALE_FACTOR,
  STONE_GOLEM_SCALE_FACTOR,
  STONE_GOLEM_STRIDE_MULT,
  KAYKIT_WEAPON_SCALE,
  ARCANE_ORB_SCALE_FACTOR,
  ARCANE_IMPACT_BASE_SCALE,
  BABY_DRAGON_SCALE_FACTOR,
  BABY_DRAGON_FLIGHT_Y,
  DRAGON_FIREBALL_SCALE_FACTOR,
  DRAGON_FIRE_IMPACT_BASE_SCALE,
  ROYAL_KNIGHT_SCALE_FACTOR,
  selectRoyalKnightClips,
  VOLCANIC_TITAN_SCALE_FACTOR,
  VOLCANIC_TITAN_FLIGHT_Y,
  selectVolcanicTitanClips,
  SPINY_CHESTNUT_SCALE_FACTOR,
  selectSpinyChestnutClips,
  BALLISTA_BOLT_LENGTH_RATIO,
  selectBallistaClip,
  computeBallistaNormalization,
  MAGMA_COLOSSUS_SCALE_FACTOR,
  selectMagmaColossusClips,
  computeMagmaColossusNormalization,
  stripMagmaColossusClipTracks,
  type KayKitTemplateKey
} from './kaykitHelpers';

const _spellFreezeColor = new THREE.Color(FREEZE_TINT_HEX);
const _spellRageColor = new THREE.Color(RAGE_TINT_HEX);
const _spellPoisonColor = new THREE.Color(POISON_TINT_HEX);
const _burnEmissiveColor = new THREE.Color(0xf97316);
const _stoneWarmEmissive = new THREE.Color(0xfbbf24);
const _stoneWarmTint = new THREE.Color(0xffe4b5);

export type ModelKind = 'fbx' | 'runic' | 'zombie' | 'classic_skeleton' | 'stone_golem' | 'royal_knight' | 'volcanic_titan' | 'magma_colossus' | 'spiny_chestnut' | 'fungus' | 'baby_dragon' | 'ballista' | 'skeletonguard' | 'skeleton_warrior' | 'skeleton_mage' | 'skeleton_rogue' | 'skeleton_minion';
type UnitMeshMaterial = THREE.MeshStandardMaterial | THREE.MeshToonMaterial;

export interface ArenaViewMetrics {
  cssW: number;
  cssH: number;
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
}

export interface TowerSyncInput {
  id: number;
  x: number;
  y: number;
  alive: boolean;
  spriteKey: string;
  size: number;
  anchorY: number;
  recoilX?: number;
  recoilY?: number;
}

export interface UnitSyncInput {
  id: number;
  cardId: string;
  modelKind?: ModelKind;
  team: 'blue' | 'red';
  isGolemite: boolean;
  ix: number;
  iy: number;
  recoilX: number;
  recoilY: number;
  dx: number;
  dy: number;
  isMoving: boolean;
  walkDist: number;
  speed: number;
  dropOffsetY: number;
  dropAlpha: number;
  dropLanded: boolean;
  stompShakeTimer: number;
  flashMs: number;
  stunned: boolean;
  frozen?: boolean;
  chilled?: boolean;
  burning?: boolean;
  raged?: boolean;
  poisoned?: boolean;
  attackProgress: number; // -1 when not attacking, else 0..1
  attackHand?: 1 | -1; // +1 = Left hook, -1 = Right hook
  targetDx?: number;
  targetDy?: number;
  volcanicShieldActive?: boolean;
  volcanicShieldCast?: boolean;
  hp?: number;
  maxHp?: number;
  isDying?: boolean;
  deathProgress?: number;
}

export interface ArcaneProjectileSync {
  id: number;
  shooterId?: number;
  kind?: 'arcane_orb' | 'crossbow_bolt' | 'dragon_fireball' | 'ballista_bolt';
  team: 'blue' | 'red';
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
  targetIsAir: boolean;
}

export interface SpellZoneSync {
  id: number;
  kind: 'freeze' | 'rage' | 'poison' | 'magma';
  team: 'blue' | 'red';
  x: number;
  y: number;
  radius: number;
  elapsed: number;
  duration: number;
}

export interface SyncRenderPayload {
  view: ArenaViewMetrics;
  arenaW: number;
  shakeX: number;
  shakeY: number;
  dt: number;
  time: number;
  towers: TowerSyncInput[];
  units: UnitSyncInput[];
  projectiles?: ArcaneProjectileSync[];
  zones?: SpellZoneSync[];
  structureSprites: Record<string, HTMLCanvasElement | HTMLImageElement | undefined>;
}

interface BoneRestEntry {
  bone: THREE.Bone;
  restQuat: THREE.Quaternion;
  side: -1 | 0 | 1; // -1 = right, 0 = center, +1 = left
}

interface AttackBoneRig {
  spines: BoneRestEntry[];
  shoulders: BoneRestEntry[];
  upperArms: BoneRestEntry[];
  forearms: BoneRestEntry[];
}

interface RockUniformBundle {
  uTeamColor: { value: THREE.Color };
  uGlowBoost: { value: number };
  uFlashAmount: { value: number };
  uTime: { value: number };
  uBboxMin: { value: THREE.Vector3 };
  uBboxSize: { value: THREE.Vector3 };
}

interface RunicBoneHandle {
  bone: THREE.Bone;
  initialQuaternion: THREE.Quaternion;
  // Permanent inward closing offset ONLY for upper-half lateral arm bones (_l / _r); identity for all others
  baseOffsetQuat: THREE.Quaternion;
  // Saved reference baseRotation = initialQuaternion * baseOffsetQuat
  baseRotation: THREE.Quaternion;
  // Smoothly interpolated scalar relative angles (THREE.MathUtils.lerp each frame)
  curX: number;
  curY: number;
  curZ: number;
  currentDeltaQuat: THREE.Quaternion;
  hasClipRotation: boolean;
  isCentral: boolean;
  // Model-space XYZ axes converted into this bone's bind-pose local space for clean relative rotations
  localAxisX: THREE.Vector3;
  localAxisY: THREE.Vector3;
  localAxisZ: THREE.Vector3;
}

interface RunicBoneRig {
  allHandles: RunicBoneHandle[];
  // Central bones (root, pelvis, spine, body, neck, head, or |x| ≈ 0) — strictly locked facing straight ahead
  centralHandles: RunicBoneHandle[];
  legL: RunicBoneHandle | null;
  legR: RunicBoneHandle | null;
  kneeL: RunicBoneHandle | null;
  kneeR: RunicBoneHandle | null;
  footL: RunicBoneHandle | null;
  footR: RunicBoneHandle | null;
  // Strictly the 4 upper-half lateral arm bones (_l / _r): upperarm/shoulder L&R + lowerarm/hand L&R
  shoulderL: RunicBoneHandle | null;
  shoulderR: RunicBoneHandle | null;
  handL: RunicBoneHandle | null;
  handR: RunicBoneHandle | null;
}

interface RunicUniformBundle {
  uGlowBoost: { value: number };
  uFlashAmount: { value: number };
  uRedTint: { value: number };
  uRedIntensity: { value: number };
  uRedColor: { value: THREE.Color };
}

interface RunicSwipeUniforms {
  uColor: { value: THREE.Color };
  uCoreColor: { value: THREE.Color };
  uHead: { value: number };
  uTailLen: { value: number };
  uOpacity: { value: number };
}

interface ZombieArmHandle {
  bone: THREE.Bone;
  localAxisX: THREE.Vector3;
  localAxisY: THREE.Vector3;
  localAxisZ: THREE.Vector3;
  curX: number;
  curY: number;
  curZ: number;
}

interface ZombieArmRig {
  clavicleL: ZombieArmHandle | null;
  clavicleR: ZombieArmHandle | null;
  armL: ZombieArmHandle | null;
  armR: ZombieArmHandle | null;
}

interface FungusRightArmRig {
  clavicleR: ZombieArmHandle | null;
  upperArmR: ZombieArmHandle | null;
  forearmR: ZombieArmHandle | null;
}

interface RogueArmRig {
  upperArmR: THREE.Bone | null;
  lowerArmR: THREE.Bone | null;
  wristR: THREE.Bone | null;
  upperArmL: THREE.Bone | null;
  lowerArmL: THREE.Bone | null;
  chest: THREE.Bone | null;
  head: THREE.Bone | null;
}

interface StoneGolemBoneHandle {
  bone: THREE.Bone;
  restRotation: THREE.Quaternion;
  restPosition: THREE.Vector3;
  restScale: THREE.Vector3;
  localAxisX: THREE.Vector3;
  localAxisY: THREE.Vector3;
  localAxisZ: THREE.Vector3;
  curPitchX: number;
  curYawY: number;
  curRollZ: number;
}

interface StoneGolemBoneRig {
  thighL: StoneGolemBoneHandle | null;
  shinL: StoneGolemBoneHandle | null;
  thighR: StoneGolemBoneHandle | null;
  shinR: StoneGolemBoneHandle | null;
  shoulderL: StoneGolemBoneHandle | null;
  upperArmL: StoneGolemBoneHandle | null;
  forearmL: StoneGolemBoneHandle | null;
  handL: StoneGolemBoneHandle | null;
  shoulderR: StoneGolemBoneHandle | null;
  upperArmR: StoneGolemBoneHandle | null;
  forearmR: StoneGolemBoneHandle | null;
  handR: StoneGolemBoneHandle | null;
  spine001: StoneGolemBoneHandle | null;
  spine002: StoneGolemBoneHandle | null;
  neck: StoneGolemBoneHandle | null;
  head: StoneGolemBoneHandle | null;
  defNeckLower: StoneGolemBoneHandle | null;
  orgNeckLower: StoneGolemBoneHandle | null;
  defNeckUpper: StoneGolemBoneHandle | null;
  orgNeckUpper: StoneGolemBoneHandle | null;
  defHead: StoneGolemBoneHandle | null;
  orgHead: StoneGolemBoneHandle | null;
}

interface JuiceDustEntry {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  baseScale: number;
  elapsed: number;
  duration: number;
}

interface JuiceElixirEntry {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  baseScale: number;
  elapsed: number;
  duration: number;
}

interface JuiceRingEntry {
  active: boolean;
  mesh: THREE.Mesh | null;
  mat: THREE.MeshBasicMaterial | null;
  x: number;
  y: number;
  z: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  elapsed: number;
  duration: number;
}

interface StoneGravelEntry {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  scale: number;
  groundY: number;
  gravity: number;
}

interface StoneDustMoteEntry {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  baseScale: number;
  elapsed: number;
  duration: number;
}

interface ZombieClawFxEntry {
  active: boolean;
  x: number;
  y: number;
  yaw: number;
  slapSide: 1 | -1;
  team: 'blue' | 'red';
  scaleMult: number;
  elapsed: number;
  duration: number;
}

interface ChestnutSpikeEntry {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  elapsed: number;
  duration: number;
}

interface ActiveUnitEntry {
  modelKind: ModelKind;
  root: THREE.Group;
  rig: THREE.Group;
  model: THREE.Object3D;
  materials: UnitMeshMaterial[];
  outlineMaterials: THREE.MeshBasicMaterial[];
  uniformsList: RockUniformBundle[];
  runicUniformsList: RunicUniformBundle[];
  swipeTrailMesh: THREE.Mesh | null;
  swipeTrailMat: THREE.ShaderMaterial | null;
  swipeTrailUniforms: RunicSwipeUniforms | null;
  mixer: THREE.AnimationMixer | null;
  walkAction: THREE.AnimationAction | null;
  idleAction: THREE.AnimationAction | null;
  attackAction: THREE.AnimationAction | null;
  activeAnimState: 'idle' | 'walk' | 'attack';
  animSpeedJitter: number;
  walkWeight: number;
  attackBlend: number;
  bones: AttackBoneRig;
  runicBones: RunicBoneRig | null;
  zombieArms: ZombieArmRig | null;
  fungusArms: FungusRightArmRig | null;
  hasSkinnedMesh?: boolean;
  fungusBones?: FungusBoneRig | null;
  rogueArms?: RogueArmRig | null;
  hasDedicatedAttackClip?: boolean;
  rogueAimBlend?: number;
  stoneGolemRig?: StoneGolemBoneRig | null;
  weaponObject?: THREE.Object3D | null;
  rightHandBone?: THREE.Bone | null;
  yaw: number;
  team: 'blue' | 'red';
  isGolemite: boolean;
  baseTeamColor: THREE.Color;
  landedTimer: number;
  wasLanded: boolean;
  flashRemainingMs: number;
  lastInputFlashMs: number;
  punchSide: 1 | -1;
  prevAttackProgress: number;
  curRigPitchX: number;
  curRigYawY: number;
  curRigRollZ: number;
  curRigBobY: number;
  curRigLungeZ: number;
  walkTime: number;
  curSx: number;
  curSy: number;
  curSz: number;
  gravelTimer?: number;
  gravelImpactFired?: boolean;
  lastFootHalfStep?: number;
  punchFlashTimer?: number;
  royalAuraMats?: Array<{
    mat: THREE.MeshBasicMaterial | THREE.SpriteMaterial;
    baseOpacity: number;
    isWeapon?: boolean;
  }>;
  walkVariationAction?: THREE.AnimationAction | null;
  shieldAction?: THREE.AnimationAction | null;
  deathAction?: THREE.AnimationAction | null;
  walkCycleCount?: number;
  usingWalkVariation?: boolean;
  lastWalkLoopTime?: number;
  volcanicShieldPlaying?: boolean;
  volcanicDeathStarted?: boolean;
  volcanicShieldMesh?: THREE.Mesh | null;
  volcanicShieldWireMesh?: THREE.Mesh | null;
  volcanicShieldMat?: THREE.MeshBasicMaterial | null;
  volcanicShieldWireMat?: THREE.MeshBasicMaterial | null;
  volcanicEmitterBones?: THREE.Bone[];
  volcanicEmberAccum?: number;
  volcanicSmokeAccum?: number;
  dragonAttackTiltTimer?: number;
  babyDragonWingRoots?: THREE.Bone[];
  babyDragonWingTips?: THREE.Bone[];
  babyDragonFlapOffset?: number;
  magmaDeathStarted?: boolean;
  magmaHpSprite?: THREE.Sprite | null;
  magmaHpTexture?: THREE.CanvasTexture | null;
  magmaHpCanvas?: HTMLCanvasElement | null;
  magmaHpCtx?: CanvasRenderingContext2D | null;
  magmaHpLastKey?: string;
}

interface DyingUnitEntry {
  modelKind: ModelKind;
  root: THREE.Group;
  rig: THREE.Group;
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  materials: UnitMeshMaterial[];
  outlineMaterials: THREE.MeshBasicMaterial[];
  swipeTrailMat: THREE.ShaderMaterial | null;
  royalAuraMats?: Array<{
    mat: THREE.MeshBasicMaterial | THREE.SpriteMaterial;
    baseOpacity: number;
    isWeapon?: boolean;
  }>;
  volcanicShieldMat?: THREE.MeshBasicMaterial | null;
  volcanicShieldWireMat?: THREE.MeshBasicMaterial | null;
  magmaHpSprite?: THREE.Sprite | null;
  magmaHpTexture?: THREE.CanvasTexture | null;
  uniformsList: RockUniformBundle[];
  runicUniformsList: RunicUniformBundle[];
  baseTeamColor: THREE.Color;
  baseScale: number;
  elapsed: number;
  duration: number;
}

interface TowerOccluderEntry {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  spriteKey: string;
}

interface FbxNormalization {
  scale: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return /swiftshader|llvmpipe|software|mesa offscreen|angle.*swiftshader/i.test(rendererStr);
  } catch {
    return false;
  }
}

function wrapAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

const CAM_PITCH_RAD = (48 * Math.PI) / 180;
const SIN_PITCH = Math.sin(CAM_PITCH_RAD);
const COS_PITCH = Math.cos(CAM_PITCH_RAD);
const TAN_PITCH = Math.tan(CAM_PITCH_RAD);
const CAM_DIST = 900;

// Arena-style dark volcanic stone + selective electric cyan / magma red veins & shoulder crystals
const ROCK_COLOR = 0x282a30;
const ROCK_ROUGHNESS = 0.88;
const ROCK_METALNESS = 0.12;
const BLUE_VEIN_COLOR = 0x00e5ff;
const RED_VEIN_COLOR = 0xff2200;
const OUTLINE_COLOR = 0x111318;

const DEATH_BLUE_CORE = new THREE.Color(0x99f6ff);
const DEATH_RED_CORE = new THREE.Color(0xffb470);

// Pre-allocated math helpers outside the per-frame render loop (zero GC)
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);
const _qDeltaX = new THREE.Quaternion();
const _qDeltaZ = new THREE.Quaternion();
const _qTarget = new THREE.Quaternion();
const _qRunicX = new THREE.Quaternion();
const _qRunicY = new THREE.Quaternion();
const _qRunicZ = new THREE.Quaternion();
const _fxPos = new THREE.Vector3();
const _fxDir = new THREE.Vector3();
const _fxUp = new THREE.Vector3(0, 1, 0);
const _fxEuler = new THREE.Euler();
const _fxQuat = new THREE.Quaternion();
const _fxScale = new THREE.Vector3();
const _fxMat = new THREE.Matrix4();
const _fxColor = new THREE.Color();
const _zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);

const ZOMBIE_CLAW_BLUE_COLOR = new THREE.Color(0x00e5ff);
const ZOMBIE_CLAW_RED_COLOR = new THREE.Color(0xff3322);
const MAX_ZOMBIE_CLAW_FX = 32;
const MAX_ZOMBIE_ARM_DELTA_RAD = 0.42;
const MAX_JUICE_DUST = 96;
const MAX_JUICE_ELIXIR = 100;
const MAX_JUICE_RINGS = 24;
const MAX_STONE_GRAVEL = 96;
const MAX_STONE_DUST_MOTES = 96;
const MAX_CHESTNUT_SPIKES = 72;
const CHESTNUT_SPIKE_COLORS = [
  new THREE.Color(0x84cc16),
  new THREE.Color(0xfacc15)
];
const ELIXIR_DROP_COLOR_A = new THREE.Color(0xe040fb);
const ELIXIR_DROP_COLOR_B = new THREE.Color(0xea80fc);
const DUST_COLOR_A = new THREE.Color(0xf5f0e1);
const DUST_COLOR_B = new THREE.Color(0xe7dec8);
const DUST_COLOR_C = new THREE.Color(0xffffff);
const STONE_FOOT_DUST_A = new THREE.Color(0x9c9284);
const STONE_FOOT_DUST_B = new THREE.Color(0x78716c);
const STONE_GRAVEL_COLORS = [
  new THREE.Color(0x5c5346),
  new THREE.Color(0x78716c),
  new THREE.Color(0x5c5346),
  new THREE.Color(0x6b6359)
];
const STONE_DUST_MOTE_COLORS = [
  new THREE.Color(0x78716c),
  new THREE.Color(0x5c5346),
  new THREE.Color(0x9a9186)
];

function classifySide(name: string): -1 | 0 | 1 {
  const lower = name.toLowerCase();
  if (lower.includes('left') || lower.endsWith('_l') || lower.includes('.l')) return 1;
  if (lower.includes('right') || lower.endsWith('_r') || lower.includes('.r')) return -1;
  return 0;
}

function collectAttackBones(root: THREE.Object3D): AttackBoneRig {
  const spines: BoneRestEntry[] = [];
  const shoulders: BoneRestEntry[] = [];
  const upperArms: BoneRestEntry[] = [];
  const forearms: BoneRestEntry[] = [];

  root.traverse((obj) => {
    if (!(obj as THREE.Bone).isBone) return;
    const bone = obj as THREE.Bone;
    const n = bone.name.toLowerCase();
    const side = classifySide(bone.name);

    if (n.includes('spine') || n.includes('body_top')) {
      spines.push({ bone, restQuat: bone.quaternion.clone(), side: 0 });
    } else if (n.includes('shoulder') || n.includes('clavicle')) {
      shoulders.push({ bone, restQuat: bone.quaternion.clone(), side });
    } else if (
      n.includes('upperarm') ||
      (n.includes('arm') && (n.includes('top') || n.includes('up'))) ||
      (/^.*(left|right)_?arm$/.test(n) && !n.includes('fore') && !n.includes('bot') && !n.includes('hand'))
    ) {
      upperArms.push({ bone, restQuat: bone.quaternion.clone(), side });
    } else if (n.includes('forearm') || (n.includes('arm') && (n.includes('bot') || n.includes('low')))) {
      forearms.push({ bone, restQuat: bone.quaternion.clone(), side });
    }
  });

  return { spines, shoulders, upperArms, forearms };
}

// Hard upper bound for relative procedural bone rotations during walk (smooth human pendulum swing)
const MAX_RUNIC_WALK_DELTA_RAD = 0.28;
// Hard upper bound for relative shoulder rotations during attack
const MAX_RUNIC_BONE_DELTA_RAD = 0.35;
// Wide lateral sweeping slap cap for detached rigid fist bones (hand_L / hand_R) — never stretches torso skin
const MAX_RUNIC_SLAP_RAD = 0.85;
// Additional 20% more compact than previous 0.75 scale (0.75 * 0.80 = 0.60) so it fits cleanly on bridges & by towers
const RUNIC_SCALE_FACTOR = 0.60;
// Compact light-troop height for Zombie Horde (~21% of full Golem reference height, matching 45-50% arena scale reduction)
const ZOMBIE_SCALE_FACTOR = 0.21;
// Soft reddish tint applied directly to standard material.color for enemy (Red) zombies (no custom shader)
const ZOMBIE_RED_TINT_HEX = 0xff7777;
// Medium-tall troop height for Espectro Fúngico (~75% of full Golem height)
const FUNGUS_SCALE_FACTOR = 0.75;
const FUNGUS_ROUGHNESS = 0.72;
const FUNGUS_METALNESS = 0.1;
const FUNGUS_BLUE_COLOR = 0xffffff;
const FUNGUS_BLUE_EMISSIVE = 0x0088ff;
const FUNGUS_BLUE_EMISSIVE_INTENSITY = 0.18;
const FUNGUS_RED_COLOR = 0xff6666;
const FUNGUS_RED_EMISSIVE = 0xaa1100;
const FUNGUS_RED_EMISSIVE_INTENSITY = 0.3;
const MAX_FUNGUS_ARM_DELTA_RAD = 0.62;

function makeRunicBoneHandle(
  bone: THREE.Bone,
  invRootQuat: THREE.Quaternion,
  clipRotTargets: Set<string>,
  isCentral: boolean,
  baseRollZ = 0,
  baseYawY = 0,
  basePitchX = 0
): RunicBoneHandle {
  const boneWorldQ = new THREE.Quaternion();
  bone.getWorldQuaternion(boneWorldQ);
  const boneModelQ = invRootQuat.clone().multiply(boneWorldQ);
  const invBoneModelQ = boneModelQ.clone().invert();

  const localAxisX = new THREE.Vector3(1, 0, 0).applyQuaternion(invBoneModelQ).normalize();
  const localAxisY = new THREE.Vector3(0, 1, 0).applyQuaternion(invBoneModelQ).normalize();
  const localAxisZ = new THREE.Vector3(0, 0, 1).applyQuaternion(invBoneModelQ).normalize();

  const initialQuaternion = bone.quaternion.clone();
  const baseOffsetQuat = new THREE.Quaternion();
  // Central bones (root/pelvis/spine/neck/head or |x| ≈ 0) NEVER receive any closing offset or lateral rotation
  if (!isCentral) {
    if (Math.abs(baseRollZ) > 1e-5) {
      baseOffsetQuat.multiply(_qRunicZ.setFromAxisAngle(localAxisZ, baseRollZ));
    }
    if (Math.abs(baseYawY) > 1e-5) {
      baseOffsetQuat.multiply(_qRunicY.setFromAxisAngle(localAxisY, baseYawY));
    }
    if (Math.abs(basePitchX) > 1e-5) {
      baseOffsetQuat.multiply(_qRunicX.setFromAxisAngle(localAxisX, basePitchX));
    }
  }

  // Save the closed-arm tucked posture as the permanent reference baseRotation (identity offset for central bones)
  const baseRotation = initialQuaternion.clone().multiply(baseOffsetQuat);
  bone.quaternion.copy(baseRotation);

  const sanitized = THREE.PropertyBinding.sanitizeNodeName(bone.name);
  const hasClipRotation = clipRotTargets.has(bone.name) || clipRotTargets.has(sanitized);

  return {
    bone,
    initialQuaternion,
    baseOffsetQuat,
    baseRotation,
    curX: 0,
    curY: 0,
    curZ: 0,
    currentDeltaQuat: new THREE.Quaternion(),
    hasClipRotation,
    isCentral,
    localAxisX,
    localAxisY,
    localAxisZ
  };
}

/**
 * Extracts the real skeletal bones from golem2.glb's SkinnedMesh (skeleton.bones),
 * saving each bone's initialQuaternion and checking which bones are animated by Take 001.
 * NEVER modifies bone.position or bone.scale.
 */
function collectRunicBones(
  clone: THREE.Object3D,
  rawHeight: number,
  clip: THREE.AnimationClip | null
): RunicBoneRig {
  clone.updateMatrixWorld(true);
  const rootWorldQ = new THREE.Quaternion();
  clone.getWorldQuaternion(rootWorldQ);
  const invRootQ = rootWorldQ.clone().invert();
  const invRootMat = clone.matrixWorld.clone().invert();

  const clipRotTargets = new Set<string>();
  if (clip) {
    for (const track of clip.tracks) {
      if (track.name.endsWith('.quaternion')) {
        const nodeName = track.name.slice(0, -'.quaternion'.length);
        clipRotTargets.add(nodeName);
        clipRotTargets.add(THREE.PropertyBinding.sanitizeNodeName(nodeName));
      }
    }
  }

  const boneSet = new Set<THREE.Bone>();
  clone.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const sm = obj as THREE.SkinnedMesh;
      if (sm.skeleton && Array.isArray(sm.skeleton.bones)) {
        for (const b of sm.skeleton.bones) {
          if (b) boneSet.add(b);
        }
      }
    }
    if ((obj as THREE.Bone).isBone) {
      boneSet.add(obj as THREE.Bone);
    }
  });

  const infoList: Array<{ bone: THREE.Bone; pos: THREE.Vector3; lower: string; isCentral: boolean }> = [];
  const tmpV = new THREE.Vector3();
  const centralNameRegex = /(^|[^a-z])(root|pelvis|spine|body_1|body_2|chest|neck|head)/i;
  const centralXThreshold = rawHeight * 0.05;

  for (const bone of boneSet) {
    bone.getWorldPosition(tmpV);
    tmpV.applyMatrix4(invRootMat);
    const lower = bone.name.toLowerCase();
    // Explicitly exclude ALL central bones (root, pelvis, spine_*, body_*, neck_*, head, or initial X ≈ 0)
    const isCentral = centralNameRegex.test(lower) || Math.abs(tmpV.x) < centralXThreshold;
    infoList.push({ bone, pos: tmpV.clone(), lower, isCentral });
  }

  const pickLateral = (pred: (item: { bone: THREE.Bone; pos: THREE.Vector3; lower: string; isCentral: boolean }) => boolean): THREE.Bone | null => {
    const found = infoList.find((item) => !item.isCentral && pred(item));
    return found ? found.bone : null;
  };

  const hasLeftTag = (n: string) => /_l($|[^a-z])|\.l$|left/i.test(n);
  const hasRightTag = (n: string) => /_r($|[^a-z])|\.r$|right/i.test(n);
  const upperHalfMinY = rawHeight * 0.35;

  // Filter STRICTLY the 4 upper-half lateral arm bones (_l / _r, non-central, upper half of model)
  const shoulderLBone = pickLateral(
    (i) =>
      hasLeftTag(i.lower) &&
      i.pos.y > upperHalfMinY &&
      (i.lower.includes('upperarm') || i.lower.includes('shoulder') || i.lower.includes('clavicle'))
  );
  const shoulderRBone = pickLateral(
    (i) =>
      hasRightTag(i.lower) &&
      i.pos.y > upperHalfMinY &&
      (i.lower.includes('upperarm') || i.lower.includes('shoulder') || i.lower.includes('clavicle'))
  );
  const handLBone = pickLateral(
    (i) =>
      hasLeftTag(i.lower) &&
      i.pos.y > upperHalfMinY &&
      (i.lower.includes('lowerarm') || i.lower.includes('forearm') || i.lower.includes('hand')) &&
      !i.lower.includes('thumb') &&
      !i.lower.includes('finger') &&
      !i.lower.includes('index') &&
      !i.lower.includes('middle') &&
      !i.lower.includes('pinky')
  );
  const handRBone = pickLateral(
    (i) =>
      hasRightTag(i.lower) &&
      i.pos.y > upperHalfMinY &&
      (i.lower.includes('lowerarm') || i.lower.includes('forearm') || i.lower.includes('hand')) &&
      !i.lower.includes('thumb') &&
      !i.lower.includes('finger') &&
      !i.lower.includes('index') &&
      !i.lower.includes('middle') &&
      !i.lower.includes('pinky')
  );

  // Lower-half leg bones (pure forward/back X stride only; zero closing offset or lateral twist)
  const legLBone = pickLateral((i) => hasLeftTag(i.lower) && (i.lower.includes('leg') || i.lower.includes('thigh')));
  const legRBone = pickLateral((i) => hasRightTag(i.lower) && (i.lower.includes('leg') || i.lower.includes('thigh')));
  const kneeLBone = pickLateral((i) => hasLeftTag(i.lower) && (i.lower.includes('knee') || i.lower.includes('calf')));
  const kneeRBone = pickLateral((i) => hasRightTag(i.lower) && (i.lower.includes('knee') || i.lower.includes('calf')));
  const footLBone = pickLateral((i) => hasLeftTag(i.lower) && i.lower.includes('foot'));
  const footRBone = pickLateral((i) => hasRightTag(i.lower) && i.lower.includes('foot'));

  const allHandles: RunicBoneHandle[] = [];
  const centralHandles: RunicBoneHandle[] = [];

  for (const item of infoList) {
    if (item.isCentral) {
      const ch = makeRunicBoneHandle(item.bone, invRootQ, clipRotTargets, true, 0, 0, 0);
      centralHandles.push(ch);
      allHandles.push(ch);
    }
  }

  const wrapLateral = (
    b: THREE.Bone | null,
    baseRollZ = 0
  ): RunicBoneHandle | null => {
    if (!b) return null;
    const h = makeRunicBoneHandle(b, invRootQ, clipRotTargets, false, baseRollZ, 0, 0);
    allHandles.push(h);
    return h;
  };

  // Apply the ±0.28 rad inward hip-tuck closing offset STRICTLY to the 4 lateral upper-half arm bones (_l / _r)
  return {
    allHandles,
    centralHandles,
    legL: wrapLateral(legLBone, 0),
    legR: wrapLateral(legRBone, 0),
    kneeL: wrapLateral(kneeLBone, 0),
    kneeR: wrapLateral(kneeRBone, 0),
    footL: wrapLateral(footLBone, 0),
    footR: wrapLateral(footRBone, 0),
    shoulderL: wrapLateral(shoulderLBone, +0.28),
    shoulderR: wrapLateral(shoulderRBone, -0.28),
    handL: wrapLateral(handLBone, +0.28),
    handR: wrapLateral(handRBone, -0.28)
  };
}

/**
 * Smoothly interpolates a lateral bone's procedural rotation toward (tgtX, tgtY, tgtZ) via THREE.MathUtils.lerp,
 * layered cleanly on top of baseRotation without EVER touching central bones, bone.position, or bone.scale.
 */
function stepRunicBoneLerp(
  handle: RunicBoneHandle | null,
  tgtX: number,
  tgtY: number,
  tgtZ: number,
  lerpAlpha: number,
  maxRad = MAX_RUNIC_BONE_DELTA_RAD
): void {
  if (!handle || handle.isCentral) return;
  const cx = Math.max(-maxRad, Math.min(maxRad, tgtX));
  const cy = Math.max(-maxRad, Math.min(maxRad, tgtY));
  const cz = Math.max(-maxRad, Math.min(maxRad, tgtZ));

  handle.curX = THREE.MathUtils.lerp(handle.curX, cx, lerpAlpha);
  handle.curY = THREE.MathUtils.lerp(handle.curY, cy, lerpAlpha);
  handle.curZ = THREE.MathUtils.lerp(handle.curZ, cz, lerpAlpha);

  handle.currentDeltaQuat.identity();
  if (Math.abs(handle.curZ) > 1e-5) {
    handle.currentDeltaQuat.multiply(_qRunicZ.setFromAxisAngle(handle.localAxisZ, handle.curZ));
  }
  if (Math.abs(handle.curY) > 1e-5) {
    handle.currentDeltaQuat.multiply(_qRunicY.setFromAxisAngle(handle.localAxisY, handle.curY));
  }
  if (Math.abs(handle.curX) > 1e-5) {
    handle.currentDeltaQuat.multiply(_qRunicX.setFromAxisAngle(handle.localAxisX, handle.curX));
  }

  if (handle.hasClipRotation) {
    handle.bone.quaternion.multiply(handle.baseOffsetQuat).multiply(handle.currentDeltaQuat);
  } else {
    handle.bone.quaternion.copy(handle.baseRotation).multiply(handle.currentDeltaQuat);
  }
}

/**
 * Collects ONLY identifiable lateral shoulder/arm bones on a cloned zombie skeleton,
 * excluding root, spine, head, and *_scaleCompensation nodes. NEVER touches bone.position or bone.scale.
 */
function collectZombieArmRig(clone: THREE.Object3D): ZombieArmRig {
  clone.updateMatrixWorld(true);
  const rootWorldQ = new THREE.Quaternion();
  clone.getWorldQuaternion(rootWorldQ);
  const invRootQ = rootWorldQ.clone().invert();

  const boneSet = new Set<THREE.Bone>();
  clone.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const sm = obj as THREE.SkinnedMesh;
      if (sm.skeleton && Array.isArray(sm.skeleton.bones)) {
        for (const b of sm.skeleton.bones) {
          if (b) boneSet.add(b);
        }
      }
    }
    if ((obj as THREE.Bone).isBone) {
      boneSet.add(obj as THREE.Bone);
    }
  });

  const makeHandle = (bone: THREE.Bone | null): ZombieArmHandle | null => {
    if (!bone) return null;
    const boneWorldQ = new THREE.Quaternion();
    bone.getWorldQuaternion(boneWorldQ);
    const boneModelQ = invRootQ.clone().multiply(boneWorldQ);
    const invBoneModelQ = boneModelQ.clone().invert();
    return {
      bone,
      localAxisX: new THREE.Vector3(1, 0, 0).applyQuaternion(invBoneModelQ).normalize(),
      localAxisY: new THREE.Vector3(0, 1, 0).applyQuaternion(invBoneModelQ).normalize(),
      localAxisZ: new THREE.Vector3(0, 0, 1).applyQuaternion(invBoneModelQ).normalize(),
      curX: 0,
      curY: 0,
      curZ: 0
    };
  };

  let clavL: THREE.Bone | null = null;
  let clavR: THREE.Bone | null = null;
  let armL: THREE.Bone | null = null;
  let armR: THREE.Bone | null = null;

  for (const bone of boneSet) {
    const lower = bone.name.toLowerCase();
    if (
      lower.includes('scalecompensation') ||
      lower.includes('root') ||
      lower.includes('spine') ||
      lower.includes('pelvis') ||
      lower.includes('head') ||
      lower.includes('neck') ||
      lower.includes('forearm') ||
      lower.includes('hand') ||
      lower.includes('finger')
    ) {
      continue;
    }
    const isLeft = /_l($|[^a-z])|\.l$|left/i.test(lower);
    const isRight = /_r($|[^a-z])|\.r$|right/i.test(lower);
    if (!isLeft && !isRight) continue;

    if (lower.includes('clavicle') || lower.includes('shoulder')) {
      if (isLeft && !clavL) clavL = bone;
      if (isRight && !clavR) clavR = bone;
    } else if (lower.includes('upperarm') || /(^|[^a-z])arm(_|\d|$)/i.test(lower)) {
      if (isLeft && !armL) armL = bone;
      if (isRight && !armR) armR = bone;
    }
  }

  return {
    clavicleL: makeHandle(clavL),
    clavicleR: makeHandle(clavR),
    armL: makeHandle(armL),
    armR: makeHandle(armR)
  };
}

/**
 * Layers a smooth relative quaternion offset onto a zombie shoulder/arm bone AFTER AnimationMixer update,
 * strictly without touching bone.position, bone.scale, or any root/central bone.
 */
function stepZombieArmLerp(
  handle: ZombieArmHandle | null,
  tgtX: number,
  tgtY: number,
  tgtZ: number,
  lerpAlpha: number,
  maxRad = MAX_ZOMBIE_ARM_DELTA_RAD
): void {
  if (!handle) return;
  const cx = Math.max(-maxRad, Math.min(maxRad, tgtX));
  const cy = Math.max(-maxRad, Math.min(maxRad, tgtY));
  const cz = Math.max(-maxRad, Math.min(maxRad, tgtZ));

  handle.curX = THREE.MathUtils.lerp(handle.curX, cx, lerpAlpha);
  handle.curY = THREE.MathUtils.lerp(handle.curY, cy, lerpAlpha);
  handle.curZ = THREE.MathUtils.lerp(handle.curZ, cz, lerpAlpha);

  if (Math.abs(handle.curX) < 1e-4 && Math.abs(handle.curY) < 1e-4 && Math.abs(handle.curZ) < 1e-4) {
    return;
  }

  _qTarget.identity();
  if (Math.abs(handle.curY) > 1e-4) {
    _qTarget.multiply(_qRunicY.setFromAxisAngle(handle.localAxisY, handle.curY));
  }
  if (Math.abs(handle.curX) > 1e-4) {
    _qTarget.multiply(_qRunicX.setFromAxisAngle(handle.localAxisX, handle.curX));
  }
  if (Math.abs(handle.curZ) > 1e-4) {
    _qTarget.multiply(_qRunicZ.setFromAxisAngle(handle.localAxisZ, handle.curZ));
  }
  handle.bone.quaternion.multiply(_qTarget);
}

/**
 * Collects the right branch-arm chain (Clavicle, UpperArm, Forearm) of hongo.fbx for its cross-slash attack.
 * Strictly excludes root, spine, pelvis, head, cape, and accessory bones; never touches bone.position/scale.
 */
function collectFungusRightArmRig(clone: THREE.Object3D): FungusRightArmRig {
  clone.updateMatrixWorld(true);
  const rootWorldQ = new THREE.Quaternion();
  clone.getWorldQuaternion(rootWorldQ);
  const invRootQ = rootWorldQ.clone().invert();

  const boneSet = new Set<THREE.Bone>();
  clone.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const sm = obj as THREE.SkinnedMesh;
      if (sm.skeleton && Array.isArray(sm.skeleton.bones)) {
        for (const b of sm.skeleton.bones) {
          if (b) boneSet.add(b);
        }
      }
    }
    if ((obj as THREE.Bone).isBone) {
      boneSet.add(obj as THREE.Bone);
    }
  });

  const makeHandle = (bone: THREE.Bone | null): ZombieArmHandle | null => {
    if (!bone) return null;
    const boneWorldQ = new THREE.Quaternion();
    bone.getWorldQuaternion(boneWorldQ);
    const boneModelQ = invRootQ.clone().multiply(boneWorldQ);
    const invBoneModelQ = boneModelQ.clone().invert();
    return {
      bone,
      localAxisX: new THREE.Vector3(1, 0, 0).applyQuaternion(invBoneModelQ).normalize(),
      localAxisY: new THREE.Vector3(0, 1, 0).applyQuaternion(invBoneModelQ).normalize(),
      localAxisZ: new THREE.Vector3(0, 0, 1).applyQuaternion(invBoneModelQ).normalize(),
      curX: 0,
      curY: 0,
      curZ: 0
    };
  };

  let clavicleR: THREE.Bone | null = null;
  let upperArmR: THREE.Bone | null = null;
  let forearmR: THREE.Bone | null = null;

  for (const bone of boneSet) {
    const lower = bone.name.toLowerCase();
    if (
      lower.includes('root') ||
      lower.includes('spine') ||
      lower.includes('pelvis') ||
      lower.includes('head') ||
      lower.includes('neck') ||
      lower.includes('cape') ||
      lower.includes('acc') ||
      lower.includes('finger')
    ) {
      continue;
    }
    const isRight = /[-_.]r([-_.]|$)|right/i.test(lower);
    if (!isRight) continue;

    if ((lower.includes('clavicle') || lower.includes('shoulder')) && !clavicleR) {
      clavicleR = bone;
    } else if (lower.includes('upperarm') && !upperArmR) {
      upperArmR = bone;
    } else if (lower.includes('forearm') && !forearmR) {
      forearmR = bone;
    }
  }

  return {
    clavicleR: makeHandle(clavicleR),
    upperArmR: makeHandle(upperArmR),
    forearmR: makeHandle(forearmR)
  };
}

interface FungusBoneRig {
  legs: { bone: THREE.Bone; restQuat: THREE.Quaternion }[];
  arms: { bone: THREE.Bone; restQuat: THREE.Quaternion }[];
}

function collectFungusBones(clone: THREE.Object3D): FungusBoneRig {
  const legs: { bone: THREE.Bone; restQuat: THREE.Quaternion }[] = [];
  const arms: { bone: THREE.Bone; restQuat: THREE.Quaternion }[] = [];
  clone.traverse((obj) => {
    if (!(obj as THREE.Bone).isBone) return;
    const b = obj as THREE.Bone;
    const n = b.name.toLowerCase();
    if (n.includes('thigh') || n.includes('calf') || n.includes('leg') || n.includes('upleg')) {
      legs.push({ bone: b, restQuat: b.quaternion.clone() });
    } else if (n.includes('upperarm') || n.includes('arm') || n.includes('shoulder') || n.includes('forearm')) {
      arms.push({ bone: b, restQuat: b.quaternion.clone() });
    }
  });
  return { legs, arms };
}

/**
 * Clones golem2.glb's original MeshStandardMaterial keeping all original textures intact
 * (rock, moss, normal, roughness/AO, glowing runes).
 * - Blue team: preserves original cyan runes + adds attack glow boost & white hitFlash.
 * - Red team: sets magma-red emissive (0xff2200, intensity 0.65) and remaps cyan rune
 *   emissive luminance to vivid magma red so runes glow crimson instead of darkening.
 */
function cloneRunicMaterial(
  source: THREE.Material,
  team: 'blue' | 'red'
): { material: THREE.MeshStandardMaterial; uniforms: RunicUniformBundle } {
  const mat = (source as THREE.MeshStandardMaterial).isMeshStandardMaterial
    ? (source.clone() as THREE.MeshStandardMaterial)
    : new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.78, metalness: 0.0 });

  const isRed = team === 'red';
  if (isRed) {
    mat.emissive.setHex(RED_VEIN_COLOR);
    mat.emissiveIntensity = 0.65;
  } else {
    mat.emissiveIntensity = Math.max(1.0, mat.emissiveIntensity || 1.0);
  }

  const uniforms: RunicUniformBundle = {
    uGlowBoost: { value: 1.0 },
    uFlashAmount: { value: 0.0 },
    uRedTint: { value: isRed ? 1.0 : 0.0 },
    uRedIntensity: { value: isRed ? 0.65 : 1.0 },
    uRedColor: { value: new THREE.Color(RED_VEIN_COLOR) }
  };

  mat.customProgramCacheKey = () => (isRed ? 'golemrunic_orig_red_v2' : 'golemrunic_orig_blue_v2');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGlowBoost = uniforms.uGlowBoost;
    shader.uniforms.uFlashAmount = uniforms.uFlashAmount;
    shader.uniforms.uRedTint = uniforms.uRedTint;
    shader.uniforms.uRedIntensity = uniforms.uRedIntensity;
    shader.uniforms.uRedColor = uniforms.uRedColor;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uGlowBoost;
        uniform float uFlashAmount;
        uniform float uRedTint;
        uniform float uRedIntensity;
        uniform vec3 uRedColor;
        `
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#ifdef USE_EMISSIVEMAP
          vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
          if (uRedTint > 0.5) {
            float runeLum = max(emissiveColor.r, max(emissiveColor.g, emissiveColor.b));
            // Remap original cyan runes to glowing magma red + keep subtle 0.65 magma-red emissive tint on enemy rock
            vec3 magmaRunes = uRedColor * (0.28 + runeLum * 2.45);
            totalEmissiveRadiance = magmaRunes * uRedIntensity;
          } else {
            totalEmissiveRadiance *= emissiveColor.rgb;
          }
        #endif
        totalEmissiveRadiance *= uGlowBoost;
        totalEmissiveRadiance += vec3(0.45) * min(uFlashAmount, 0.35);
        `
      );
  };

  return { material: mat, uniforms };
}

/**
 * Creates a customized MeshStandardMaterial via onBeforeCompile:
 * - Main surface: dark volcanic stone (#282a30, roughness 0.88, metalness 0.12, flatShading)
 * - Geometric relief painting: glowing team-colored cracks/veins & upper shoulder/dorsal crystals
 *   without tinting the neutral dark charcoal rock facets.
 */
function createVolcanicRockMaterial(
  teamColorHex: number,
  bboxMin: THREE.Vector3,
  bboxSize: THREE.Vector3
): { material: THREE.MeshStandardMaterial; uniforms: RockUniformBundle } {
  const uniforms: RockUniformBundle = {
    uTeamColor: { value: new THREE.Color(teamColorHex) },
    uGlowBoost: { value: 1.0 },
    uFlashAmount: { value: 0.0 },
    uTime: { value: 0.0 },
    uBboxMin: { value: bboxMin.clone() },
    uBboxSize: { value: bboxSize.clone() }
  };

  const material = new THREE.MeshStandardMaterial({
    color: ROCK_COLOR,
    roughness: ROCK_ROUGHNESS,
    metalness: ROCK_METALNESS,
    flatShading: true
  });

  material.customProgramCacheKey = () => 'golem3d_volcanic_rock_v2';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTeamColor = uniforms.uTeamColor;
    shader.uniforms.uGlowBoost = uniforms.uGlowBoost;
    shader.uniforms.uFlashAmount = uniforms.uFlashAmount;
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uBboxMin = uniforms.uBboxMin;
    shader.uniforms.uBboxSize = uniforms.uBboxSize;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uBboxMin;
        uniform vec3 uBboxSize;
        varying vec3 vRockLocalPos;
        varying vec3 vRockLocalNormal;
        `
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vRockLocalPos = (position - uBboxMin) / max(uBboxSize, vec3(0.0001));
        vRockLocalNormal = normalize(normal);
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uTeamColor;
        uniform float uGlowBoost;
        uniform float uFlashAmount;
        uniform float uTime;
        varying vec3 vRockLocalPos;
        varying vec3 vRockLocalNormal;

        float golemHash3(vec3 p) {
          p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23));
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float golemNoise3(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(
              mix(golemHash3(i + vec3(0.0, 0.0, 0.0)), golemHash3(i + vec3(1.0, 0.0, 0.0)), f.x),
              mix(golemHash3(i + vec3(0.0, 1.0, 0.0)), golemHash3(i + vec3(1.0, 1.0, 0.0)), f.x),
              f.y
            ),
            mix(
              mix(golemHash3(i + vec3(0.0, 0.0, 1.0)), golemHash3(i + vec3(1.0, 0.0, 1.0)), f.x),
              mix(golemHash3(i + vec3(0.0, 1.0, 1.0)), golemHash3(i + vec3(1.0, 1.0, 1.0)), f.x),
              f.y
            ),
            f.z
          );
        }

        float golemCrackField(vec3 p) {
          float n1 = golemNoise3(p * 9.5 + vec3(1.3, 0.7, 2.1));
          float n2 = golemNoise3(p * 18.5 + vec3(4.2, 2.9, 1.4));
          float ridge1 = 1.0 - abs(n1 * 2.0 - 1.0);
          float ridge2 = 1.0 - abs(n2 * 2.0 - 1.0);
          float fineCrack = pow(clamp(ridge1, 0.0, 1.0), 7.5);
          float branchCrack = pow(clamp(ridge2, 0.0, 1.0), 10.0) * 0.72;
          return clamp(max(fineCrack, branchCrack), 0.0, 1.0);
        }
        `
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Keep base surface authentic neutral dark volcanic rock with subtle mineral grit & crevice darkening
        float stoneGrain = golemNoise3(vRockLocalPos * 14.0);
        float verticalShade = mix(0.84, 1.12, smoothstep(0.05, 0.88, vRockLocalPos.y));
        float rockTone = mix(0.76, 1.14, stoneGrain) * verticalShade;
        diffuseColor.rgb *= rockTone;
        `
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // 1. Glowing volcanic cracks/veins across torso, chest & massive forearms
        float crackRaw = golemCrackField(vRockLocalPos);
        float bodyHeightMask = smoothstep(0.16, 0.36, vRockLocalPos.y) * smoothstep(0.98, 0.82, vRockLocalPos.y);
        float crackGlow = smoothstep(0.46, 0.86, crackRaw) * bodyHeightMask;

        // 2. Protruding upper shoulder & dorsal back energy crystals (geometric relief mask)
        float distFromSpineX = abs(vRockLocalPos.x - 0.5);
        float shoulderBand = smoothstep(0.55, 0.70, vRockLocalPos.y) * smoothstep(0.95, 0.76, vRockLocalPos.y);
        float shoulderSide = smoothstep(0.16, 0.33, distFromSpineX);
        float upwardFacet = smoothstep(0.22, 0.68, vRockLocalNormal.y);
        float crystalCluster = smoothstep(0.44, 0.72, golemNoise3(vRockLocalPos * 12.5 + vec3(2.7, 5.1, 0.9)));
        float shoulderCrystals = shoulderBand * shoulderSide * upwardFacet * (0.45 + 0.55 * crystalCluster);

        // Dorsal back crystal spines (clearly visible when Blue Golem walks north!)
        float backMask = smoothstep(0.48, 0.24, vRockLocalPos.z) * smoothstep(0.52, 0.74, vRockLocalPos.y) * smoothstep(0.94, 0.78, vRockLocalPos.y);
        float backCrystals = backMask * smoothstep(0.32, 0.76, golemNoise3(vRockLocalPos * 11.0 + vec3(0.4, 3.3, 6.1))) * (0.35 + 0.65 * upwardFacet);

        // Subtle glowing chest core seam
        float chestDist = length((vRockLocalPos - vec3(0.5, 0.60, 0.72)) * vec3(2.4, 2.2, 2.0));
        float chestCore = smoothstep(0.48, 0.12, chestDist) * smoothstep(0.35, 0.75, crackRaw + 0.25);

        float energyMask = clamp(crackGlow * 0.95 + shoulderCrystals * 1.25 + backCrystals * 1.15 + chestCore * 0.9, 0.0, 1.4);
        float veinPulse = 0.86 + 0.14 * sin(uTime * 3.6 + vRockLocalPos.y * 7.5);

        // Deepen rock directly around glowing veins so crystals pop against dark stone
        diffuseColor.rgb *= mix(1.0, 0.35, clamp(energyMask, 0.0, 1.0));

        // Pure team-colored energy strictly inside cracks & crystals (never tints rest of stone)
        vec3 coreHot = mix(uTeamColor, vec3(1.0), smoothstep(0.75, 1.35, energyMask) * 0.45);
        totalEmissiveRadiance += coreHot * (energyMask * 1.85 * veinPulse * uGlowBoost);

        // Subtle impact flash strictly capped to <= 0.35
        totalEmissiveRadiance += vec3(0.45) * min(uFlashAmount, 0.35);
        `
      );
  };

  return { material, uniforms };
}

/**
 * Creates a BackSide Inverted Hull Cartoon Outline material (#111318) that extrudes
 * vertices along their object-space normals BEFORE skeletal skinning so the dark
 * ink contour stays crisp and locked to every animated bone.
 */
function createCartoonOutlineMaterial(outlineWidth: number): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    color: OUTLINE_COLOR,
    side: THREE.BackSide,
    depthWrite: true
  });
  mat.customProgramCacheKey = () => 'golem3d_inverted_hull_v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutlineWidth = { value: outlineWidth };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uOutlineWidth;
        `
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed += normalize(normal) * uOutlineWidth;
        `
      );
  };
  return mat;
}

/**
 * Builds a curved horizontal crescent ribbon in the XZ plane for the Runic Golem's sweeping slap VFX.
 * uv.x runs 0 -> 1 from right (+X) across front (+Z) to left (-X); mirror scale.x = -1 for left-hand slaps.
 */
function createRunicSwipeArcGeometry(): THREE.BufferGeometry {
  const segments = 28;
  const halfAngle = 1.32; // ~151 deg wide horizontal sweeping arc
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const theta = halfAngle * (1 - 2 * t); // +halfAngle (right) -> 0 (front) -> -halfAngle (left)
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const taper = Math.sin(t * Math.PI);

    const rOuter = 0.56 + 0.08 * taper;
    const width = 0.07 + 0.23 * Math.pow(Math.max(0, taper), 0.68);
    const rInner = Math.max(0.18, rOuter - width);
    const arcLiftY = taper * 0.035;

    const vi = i * 2;
    // Inner edge vertex (uv.y = 0)
    positions[vi * 3 + 0] = rInner * sinT;
    positions[vi * 3 + 1] = arcLiftY * 0.4;
    positions[vi * 3 + 2] = rInner * cosT;
    uvs[vi * 2 + 0] = t;
    uvs[vi * 2 + 1] = 0;

    // Outer blade vertex (uv.y = 1)
    positions[(vi + 1) * 3 + 0] = rOuter * sinT;
    positions[(vi + 1) * 3 + 1] = arcLiftY;
    positions[(vi + 1) * 3 + 2] = rOuter * cosT;
    uvs[(vi + 1) * 2 + 0] = t;
    uvs[(vi + 1) * 2 + 1] = 1;

    if (i < segments) {
      const a = vi;
      const b = vi + 1;
      const c = vi + 2;
      const d = vi + 3;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function createRunicSwipeArcMaterial(team: 'blue' | 'red'): {
  material: THREE.ShaderMaterial;
  uniforms: RunicSwipeUniforms;
} {
  const isBlue = team === 'blue';
  const uniforms: RunicSwipeUniforms = {
    uColor: { value: new THREE.Color(isBlue ? BLUE_VEIN_COLOR : RED_VEIN_COLOR) },
    uCoreColor: { value: new THREE.Color(isBlue ? 0xe0fcff : 0xffe066) },
    uHead: { value: 0.0 },
    uTailLen: { value: 0.62 },
    uOpacity: { value: 0.0 }
  };

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: uniforms.uColor,
      uCoreColor: uniforms.uCoreColor,
      uHead: uniforms.uHead,
      uTailLen: uniforms.uTailLen,
      uOpacity: uniforms.uOpacity
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uCoreColor;
      uniform float uHead;
      uniform float uTailLen;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        float distBehind = uHead - vUv.x;
        float leadMask = smoothstep(-0.04, 0.04, distBehind);
        float tailMask = smoothstep(uTailLen, 0.02, distBehind);
        float along = leadMask * tailMask;

        float outerCut = smoothstep(1.0, 0.86, vUv.y);
        float radialFade = pow(clamp(vUv.y, 0.0, 1.0), 1.45);
        float coreBand = exp(-pow((vUv.y - 0.82) / 0.11, 2.0)) * smoothstep(uTailLen * 0.72, 0.0, distBehind);
        float tipHead = smoothstep(0.16, 0.0, abs(distBehind)) * smoothstep(0.35, 0.85, vUv.y);
        float endTaper = smoothstep(0.0, 0.07, vUv.x) * smoothstep(1.0, 0.93, vUv.x);
        float energyStreak = 0.88 + 0.12 * sin(vUv.y * 26.0 - uHead * 14.0);

        float alpha = clamp(along * outerCut * radialFade * endTaper * energyStreak * 1.18, 0.0, 1.0) * uOpacity;
        if (alpha < 0.008) discard;

        vec3 col = mix(uColor, uCoreColor, clamp(coreBand * 0.9 + tipHead * 0.5, 0.0, 1.0));
        gl_FragColor = vec4(col * (1.2 + coreBand * 0.55), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });

  return { material, uniforms };
}

/**
 * Builds ONE shared BufferGeometry representing a crisp 3-line curved claw/slap slash arc
 * (3 parallel tapered crescents in XZ + subtle vertical thickness so it reads clearly from the 48° camera).
 */
function createZombieClawSlashGeometry(): THREE.BufferGeometry {
  const segments = 14;
  const clawSpecs = [
    { yOff: 0.24, rOuter: 0.86, width: 0.13, halfArc: 0.92, zOff: -0.02 },
    { yOff: 0.0, rOuter: 1.0, width: 0.17, halfArc: 1.08, zOff: 0.04 },
    { yOff: -0.24, rOuter: 0.84, width: 0.12, halfArc: 0.88, zOff: -0.02 }
  ];

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertBase = 0;

  for (const claw of clawSpecs) {
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const theta = claw.halfArc * (1 - 2 * t);
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const taper = Math.sin(t * Math.PI);
      const bladeW = claw.width * Math.pow(Math.max(0.02, taper), 0.72);
      const rOut = claw.rOuter + 0.05 * taper;
      const rIn = Math.max(0.15, rOut - bladeW);
      const yLift = claw.yOff + taper * 0.06;

      // Inner vertex
      positions.push(rIn * sinT, yLift - bladeW * 0.18, rIn * cosT + claw.zOff);
      uvs.push(t, 0);

      // Outer razor vertex
      positions.push(rOut * sinT, yLift + bladeW * 0.18, rOut * cosT + claw.zOff);
      uvs.push(t, 1);

      if (i < segments) {
        const a = vertBase + i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, d, a, d, c);
      }
    }
    vertBase += (segments + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Generates ONE shared procedural glow texture for the 3-claw slash blades (hot core + soft feathered edges).
 */
function createZombieClawTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 64, 32);
    // Horizontal taper along arc (X) & hot outer razor core across blade width (Y)
    const gradX = ctx.createLinearGradient(0, 0, 64, 0);
    gradX.addColorStop(0.0, 'rgba(255,255,255,0)');
    gradX.addColorStop(0.22, 'rgba(255,255,255,0.85)');
    gradX.addColorStop(0.58, 'rgba(255,255,255,1)');
    gradX.addColorStop(0.88, 'rgba(255,255,255,0.95)');
    gradX.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradX;
    ctx.fillRect(0, 0, 64, 32);

    ctx.globalCompositeOperation = 'destination-in';
    const gradY = ctx.createLinearGradient(0, 0, 0, 32);
    gradY.addColorStop(0.0, 'rgba(255,255,255,0)');
    gradY.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    gradY.addColorStop(0.75, 'rgba(255,255,255,1)');
    gradY.addColorStop(1.0, 'rgba(255,255,255,0.12)');
    ctx.fillStyle = gradY;
    ctx.fillRect(0, 0, 64, 32);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

class Golem3DOverlayManager {
  private isSoftwareGl: boolean;
  private fbxTemplate: THREE.Group | null = null;
  private walkClip: THREE.AnimationClip | null = null;
  private fbxNorm: FbxNormalization = { scale: 1, offsetX: 0, offsetY: 0, offsetZ: 0 };
  private rawGeomMin = new THREE.Vector3(-28, -37, -19);
  private rawGeomSize = new THREE.Vector3(56, 71, 34);
  private rawOutlineWidth = 1.2;

  private runicTemplate: THREE.Group | null = null;
  private runicClip: THREE.AnimationClip | null = null;
  private runicNorm: FbxNormalization = { scale: 1, offsetX: 0, offsetY: 0, offsetZ: 0 };
  private runicRawHeight = 152.5;

  private zombieTemplate: THREE.Group | null = null;
  private zombieIdleClip: THREE.AnimationClip | null = null;
  private zombieWalkClip: THREE.AnimationClip | null = null;
  private zombieAttackClip: THREE.AnimationClip | null = null;
  private zombieHasDedicatedAttack = false;
  private zombieNorm: FbxNormalization = { scale: 1, offsetX: 0, offsetY: 0, offsetZ: 0 };
  private zombieRawHeight = 1.15;

  private fungusTemplate: THREE.Group | null = null;
  private fungusTexture: THREE.Texture | null = null;
  private fungusClip: THREE.AnimationClip | null = null;
  private fungusNorm: FbxNormalization = { scale: 1, offsetX: 0, offsetY: 0, offsetZ: 0 };
  private fungusRawHeight = 2260;

  private skeletonGuardTemplate: THREE.Group | null = null;
  private skeletonGuardIdleClip: THREE.AnimationClip | null = null;
  private skeletonGuardWalkClip: THREE.AnimationClip | null = null;
  private skeletonGuardAttackClip: THREE.AnimationClip | null = null;
  private skeletonGuardNorm: FbxNormalization = { scale: 1, offsetX: 0, offsetY: 0, offsetZ: 0 };
  private skeletonGuardRawHeight = 1.0;

  private loadPromise: Promise<boolean> | null = null;
  private runicLoadPromise: Promise<boolean> | null = null;
  private zombieLoadPromise: Promise<boolean> | null = null;
  private fungusLoadPromise: Promise<boolean> | null = null;
  private skeletonGuardLoadPromise: Promise<boolean> | null = null;
  private portraitDataUrl: string | null = null;
  private portraitListeners: Array<(url: string) => void> = [];
  private runicPortraitDataUrl: string | null = null;
  private runicPortraitListeners: Array<(url: string) => void> = [];
  private zombiePortraitDataUrl: string | null = null;
  private zombiePortraitListeners: Array<(url: string) => void> = [];
  private fungusPortraitDataUrl: string | null = null;
  private fungusPortraitListeners: Array<(url: string) => void> = [];
  private skeletonGuardPortraitDataUrl: string | null = null;
  private skeletonGuardPortraitListeners: Array<(url: string) => void> = [];

  private babyDragonTemplate: THREE.Group | null = null;
  private babyDragonWalkClip: THREE.AnimationClip | null = null;
  private babyDragonAttackClip: THREE.AnimationClip | null = null;
  private babyDragonNorm: FbxNormalization = { scale: 1, offsetX: 0, offsetY: 0, offsetZ: 0 };
  private babyDragonLoadPromise: Promise<boolean> | null = null;
  private babyDragonPortraitDataUrl: string | null = null;
  private babyDragonPortraitListeners: Array<(url: string) => void> = [];

  private classicSkeletonTemplate: THREE.Group | null = null;
  private classicSkeletonIdleClip: THREE.AnimationClip | null = null;
  private classicSkeletonWalkClip: THREE.AnimationClip | null = null;
  private classicSkeletonAttackClip: THREE.AnimationClip | null = null;
  private classicSkeletonNorm: FbxNormalization = { scale: 1, offsetX: 0, offsetY: 0, offsetZ: 0 };
  private classicSkeletonRawHeight = 1.40;
  private classicSkeletonLoadPromise: Promise<boolean> | null = null;
  private classicSkeletonPortraitDataUrl: string | null = null;
  private classicSkeletonPortraitListeners: Array<(url: string) => void> = [];

  private stoneGolemTemplate: THREE.Group | null = null;
  private stoneGolemNorm: FbxNormalization = { scale: 1, offsetX: 0, offsetY: 0, offsetZ: 0 };
  private stoneGolemRawHeight = 1.93;
  private stoneGolemLoadPromise: Promise<boolean> | null = null;
  private stoneGolemPortraitDataUrl: string | null = null;
  private stoneGolemPortraitListeners: Array<(url: string) => void> = [];

  private royalKnightTemplate: THREE.Group | null = null;
  private royalKnightIdleClip: THREE.AnimationClip | null = null;
  private royalKnightWalkClip: THREE.AnimationClip | null = null;
  private royalKnightAttackClip: THREE.AnimationClip | null = null;
  private royalKnightNorm: FbxNormalization = { scale: 1, offsetX: 0, offsetY: 0, offsetZ: 0 };
  private royalKnightRawHeight = 2.53;
  private royalKnightLoadPromise: Promise<boolean> | null = null;
  private royalKnightPortraitDataUrl: string | null = null;
  private royalKnightPortraitListeners: Array<(url: string) => void> = [];
  private royalKnightToonGradient: THREE.DataTexture | null = null;

  private volcanicTitanTemplate: THREE.Group | null = null;
  private volcanicTitanIdleClip: THREE.AnimationClip | null = null;
  private volcanicTitanWalkClip: THREE.AnimationClip | null = null;
  private volcanicTitanWalkVariationClip: THREE.AnimationClip | null = null;
  private volcanicTitanAttackClip: THREE.AnimationClip | null = null;
  private volcanicTitanShieldClip: THREE.AnimationClip | null = null;
  private volcanicTitanDeathClip: THREE.AnimationClip | null = null;
  private volcanicTitanNorm: FbxNormalization = { scale: 1, offsetX: 0, offsetY: 0, offsetZ: 0 };
  private volcanicTitanRawHeight = 0.125;
  private volcanicTitanLoadPromise: Promise<boolean> | null = null;
  private volcanicTitanPortraitDataUrl: string | null = null;
  private volcanicTitanPortraitListeners: Array<(url: string) => void> = [];
  private volcanicToonGradient: THREE.DataTexture | null = null;
  private volcanicShieldSphereGeo = new THREE.SphereGeometry(0.42, 20, 16);
  private volcanicShieldWireGeo = new THREE.IcosahedronGeometry(0.45, 1);
  private volcanicParticleGeo = new THREE.SphereGeometry(1, 7, 6);
  private volcanicParticles: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    vx: number;
    vy: number;
    vz: number;
    life: number;
    maxLife: number;
    baseScale: number;
    isSmoke: boolean;
  }> = [];

  private magmaColossusTemplate: THREE.Group | null = null;
  private magmaColossusIdleClip: THREE.AnimationClip | null = null;
  private magmaColossusRunClip: THREE.AnimationClip | null = null;
  private magmaColossusAttackClip: THREE.AnimationClip | null = null;
  private magmaColossusDeathClip: THREE.AnimationClip | null = null;
  private magmaColossusNorm: FbxNormalization = { scale: 1, offsetX: 0, offsetY: 0, offsetZ: 0 };
  private magmaColossusRawHeight = 3.66;
  private magmaColossusLoadPromise: Promise<boolean> | null = null;
  private magmaColossusPortraitDataUrl: string | null = null;
  private magmaColossusPortraitListeners: Array<(url: string) => void> = [];
  private magmaToonGradient: THREE.DataTexture | null = null;

  private spinyChestnutTemplate: THREE.Group | null = null;
  private spinyChestnutRunClip: THREE.AnimationClip | null = null;
  private spinyChestnutIdleClip: THREE.AnimationClip | null = null;
  private spinyChestnutNorm: FbxNormalization = { scale: 1, offsetX: 0, offsetY: 0, offsetZ: 0 };
  private spinyChestnutRawHeight = 2.606;
  private spinyChestnutLoadPromise: Promise<boolean> | null = null;
  private spinyChestnutPortraitDataUrl: string | null = null;
  private spinyChestnutPortraitListeners: Array<(url: string) => void> = [];
  private chestnutSpikeGeo = new THREE.ConeGeometry(0.42, 2.3, 5);
  private chestnutSpikeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    depthWrite: false
  });
  private chestnutSpikeInstanced: THREE.InstancedMesh | null = null;
  private chestnutSpikePool: ChestnutSpikeEntry[] = Array.from({ length: MAX_CHESTNUT_SPIKES }, () => ({
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    scale: 1,
    elapsed: 0,
    duration: 0.55
  }));
  private chestnutSpikeCursor = 0;

  private ballistaTemplate: THREE.Group | null = null;
  private ballistaFireClip: THREE.AnimationClip | null = null;
  private ballistaNorm: FbxNormalization = { scale: 1, offsetX: 0, offsetY: 0, offsetZ: 0 };
  private ballistaRawHeight = 1.56;
  private ballistaLoadPromise: Promise<boolean> | null = null;
  private ballistaPortraitDataUrl: string | null = null;
  private ballistaPortraitListeners: Array<(url: string) => void> = [];
  private ballistaBoltTemplate: THREE.Group | null = null;
  private ballistaBoltRawLength = 1.68;
  private ballistaBoltCenter = new THREE.Vector3(0, 0, -0.84);
  private ballistaBoltLoadPromise: Promise<boolean> | null = null;

  private canvas: HTMLCanvasElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.OrthographicCamera | null = null;
  private pmremRT: THREE.WebGLRenderTarget | null = null;

  private activeUnits = new Map<number, ActiveUnitEntry>();
  private dyingUnits: DyingUnitEntry[] = [];
  private towerOccluders = new Map<number, TowerOccluderEntry>();
  private spriteTextures = new Map<string, THREE.Texture>();
  private occluderGeo = new THREE.PlaneGeometry(1, 1);
  private swipeArcGeo = createRunicSwipeArcGeometry();
  private zombieClawGeo = createZombieClawSlashGeometry();
  private zombieClawTex = createZombieClawTexture();
  private zombieClawMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: this.zombieClawTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
  private zombieClawInstanced: THREE.InstancedMesh | null = null;
  private zombieClawPool: ZombieClawFxEntry[] = Array.from({ length: MAX_ZOMBIE_CLAW_FX }, () => ({
    active: false,
    x: 0,
    y: 0,
    yaw: 0,
    slapSide: 1,
    team: 'blue',
    scaleMult: 1,
    elapsed: 0,
    duration: 0.20
  }));
  private zombieClawCursor = 0;

  private arcaneCoreGeo = new THREE.SphereGeometry(1, 14, 10);
  private arcaneRingGeo = new THREE.RingGeometry(0.62, 1.0, 28);
  private juiceSphereGeo = new THREE.SphereGeometry(1, 8, 6);
  private juiceRingGeo = new THREE.RingGeometry(0.70, 1.0, 32);
  private juiceDustMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    depthWrite: false
  });
  private juiceElixirMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.94,
    depthWrite: false
  });
  private juiceDustInstanced: THREE.InstancedMesh | null = null;
  private juiceDustPool: JuiceDustEntry[] = Array.from({ length: MAX_JUICE_DUST }, () => ({
    active: false,
    x: 0,
    y: 0.12,
    z: 0,
    vx: 0,
    vz: 0,
    baseScale: 1,
    elapsed: 0,
    duration: 0.45
  }));
  private juiceDustCursor = 0;
  private juiceElixirInstanced: THREE.InstancedMesh | null = null;
  private juiceElixirPool: JuiceElixirEntry[] = Array.from({ length: MAX_JUICE_ELIXIR }, () => ({
    active: false,
    x: 0,
    y: 3,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    baseScale: 1,
    elapsed: 0,
    duration: 0.6
  }));
  private juiceElixirCursor = 0;
  private juiceRingPool: JuiceRingEntry[] = Array.from({ length: MAX_JUICE_RINGS }, () => ({
    active: false,
    mesh: null,
    mat: null,
    x: 0,
    y: 0.05,
    z: 0,
    startScale: 5,
    endScale: 34,
    baseOpacity: 0.85,
    elapsed: 0,
    duration: 0.3
  }));
  private juiceRingCursor = 0;
  private stoneGravelGeo = new THREE.DodecahedronGeometry(0.5, 0);
  private stoneGravelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.08,
    flatShading: true
  });
  private stoneGravelInstanced: THREE.InstancedMesh | null = null;
  private stoneGravelPool: StoneGravelEntry[] = Array.from({ length: MAX_STONE_GRAVEL }, () => ({
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    vrx: 0,
    vry: 0,
    vrz: 0,
    scale: 1,
    groundY: 0,
    gravity: 9.8
  }));
  private stoneGravelCursor = 0;
  private stoneDustMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.35,
    depthWrite: false
  });
  private stoneDustInstanced: THREE.InstancedMesh | null = null;
  private stoneDustPool: StoneDustMoteEntry[] = Array.from({ length: MAX_STONE_DUST_MOTES }, () => ({
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    baseScale: 1,
    elapsed: 0,
    duration: 0.55
  }));
  private stoneDustCursor = 0;
  private spellZoneRingGeo = new THREE.RingGeometry(0.88, 1.0, 48);
  private spellZoneDiscGeo = new THREE.CircleGeometry(1, 48);
  private frostCrystalGeo = new THREE.ConeGeometry(0.55, 1.9, 5);
  private boltShaftGeo = (() => {
    const g = new THREE.CylinderGeometry(0.16, 0.16, 4.4, 6);
    g.rotateX(Math.PI / 2);
    return g;
  })();
  private boltTipGeo = (() => {
    const g = new THREE.ConeGeometry(0.42, 1.35, 6);
    g.rotateX(Math.PI / 2);
    return g;
  })();
  private boltFletchGeo = new THREE.BoxGeometry(0.85, 0.08, 0.95);
  private activeArcaneOrbs = new Map<
    number,
    {
      group: THREE.Group;
      core: THREE.Mesh;
      inner: THREE.Mesh;
      outer: THREE.Mesh;
      originX: number;
      originY3d: number;
      originZ: number;
      trailAccum: number;
      lastX: number;
      lastY3d: number;
      lastZ: number;
      team: 'blue' | 'red';
    }
  >();
  private activeCrossbowBolts = new Map<
    number,
    {
      group: THREE.Group;
      shaft: THREE.Mesh;
      tip: THREE.Mesh;
      glow: THREE.Mesh;
      fletchA: THREE.Mesh;
      fletchB: THREE.Mesh;
      originX: number;
      originY3d: number;
      originZ: number;
      trailAccum: number;
      team: 'blue' | 'red';
    }
  >();
  private activeDragonFireballs = new Map<
    number,
    {
      group: THREE.Group;
      core: THREE.Mesh;
      inner: THREE.Mesh;
      outer: THREE.Mesh;
      originX: number;
      originY3d: number;
      originZ: number;
      trailAccum: number;
      team: 'blue' | 'red';
    }
  >();
  private activeBallistaBolts = new Map<
    number,
    {
      group: THREE.Group;
      materials: THREE.Material[];
      streakMat: THREE.MeshBasicMaterial;
      originX: number;
      originY3d: number;
      originZ: number;
      trailAccum: number;
      team: 'blue' | 'red';
    }
  >();
  private ballistaTrailStreakGeo = (() => {
    const g = new THREE.ConeGeometry(0.11, 2.2, 6);
    g.rotateX(-Math.PI / 2);
    return g;
  })();
  private recentWeaponOrigins = new Map<number, { x: number; y: number; z: number }>();
  private arcaneParticles: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    vx: number;
    vy: number;
    vz: number;
    gravity?: number;
    life: number;
    maxLife: number;
    baseScale: number;
  }> = [];
  private arcaneImpactBursts: Array<{
    ring: THREE.Mesh;
    ringMat: THREE.MeshBasicMaterial;
    flash: THREE.Mesh;
    flashMat: THREE.MeshBasicMaterial;
    elapsed: number;
    duration: number;
    baseScale: number;
  }> = [];
  private activeSpellZones = new Map<
    number,
    {
      kind: 'freeze' | 'rage' | 'poison' | 'magma';
      group: THREE.Group;
      ringMat: THREE.MeshBasicMaterial;
      discMat: THREE.MeshBasicMaterial;
      crystals: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; baseScale: number }>;
      particleAccum: number;
      radius: number;
    }
  >();
  private activeLightningBolts: Array<{
    group: THREE.Group;
    materials: THREE.Material[];
    geometries: THREE.BufferGeometry[];
    elapsed: number;
    duration: number;
  }> = [];

  private hadRendered3D = false;
  private lastCssW = 0;
  private lastCssH = 0;
  private tmpColor = new THREE.Color();

  constructor() {
    this.isSoftwareGl = detectSoftwareGl();
  }

  public preload(_url = ''): Promise<boolean> {
    return Promise.resolve(false);
  }

  private _unusedLegacyPreload(url = 'assets/personajes/golem.fbx'): Promise<boolean> {
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = new Promise<boolean>((resolve) => {
      const loader = new FBXLoader();
      loader.load(
        url,
        (fbx) => {
          try {
            fbx.updateMatrixWorld(true);

            // Compute unskinned geometry bounding box for normalized procedural relief coordinates & outline thickness
            const geomBox = new THREE.Box3();
            let foundGeom = false;
            fbx.traverse((obj) => {
              if ((obj as THREE.Mesh).isMesh) {
                const mesh = obj as THREE.Mesh;
                if (mesh.geometry) {
                  if (!mesh.geometry.attributes.normal) {
                    mesh.geometry.computeVertexNormals();
                  }
                  mesh.geometry.computeBoundingBox();
                  if (mesh.geometry.boundingBox) {
                    geomBox.union(mesh.geometry.boundingBox);
                    foundGeom = true;
                  }
                }
                mesh.frustumCulled = false;
              }
            });

            if (foundGeom) {
              this.rawGeomMin.copy(geomBox.min);
              geomBox.getSize(this.rawGeomSize);
              this.rawOutlineWidth = Math.max(0.015, this.rawGeomSize.y * 0.019);
            }

            // Automatically measure Box3 (handles 100x centimeter FBX scale) so height normalizes to 1.0 with feet at y = 0
            const box = new THREE.Box3().setFromObject(fbx);
            const size = new THREE.Vector3();
            const center = new THREE.Vector3();
            box.getSize(size);
            box.getCenter(center);

            const height = Math.max(0.001, size.y);
            const normScale = 1 / height;

            this.fbxNorm = {
              scale: normScale,
              offsetX: -center.x * normScale,
              offsetY: -box.min.y * normScale,
              offsetZ: -center.z * normScale
            };

            const clips = fbx.animations || [];
            const walk =
              clips.find((c) => /walk|run|move/i.test(c.name)) ||
              (clips.length > 0 ? clips[0] : null);
            this.walkClip = walk ? walk.clone() : null;
            this.fbxTemplate = fbx;

            // Generate static 3/4-angle Blue 3D portrait using the new procedural volcanic shader & cartoon outline
            const portrait = this._renderCardPortrait();
            if (portrait) {
              this.portraitDataUrl = portrait;
              for (const cb of this.portraitListeners) {
                try {
                  cb(portrait);
                } catch {
                  // Ignore listener errors
                }
              }
              window.dispatchEvent(new CustomEvent('golem3d-portrait-ready', { detail: portrait }));
            }
            resolve(true);
          } catch (err) {
            console.warn('[Golem3D] Failed to process golem.fbx:', err);
            resolve(false);
          }
        },
        undefined,
        (err) => {
          console.warn('[Golem3D] Failed to load golem.fbx:', err);
          resolve(false);
        }
      );
    });
    return this.loadPromise;
  }

  public preloadRunic(_url = ''): Promise<boolean> {
    return Promise.resolve(false);
  }

  private _unusedLegacyPreloadRunic(url = 'assets/personajes/golem2.glb'): Promise<boolean> {
    if (this.runicLoadPromise) return this.runicLoadPromise;
    this.runicLoadPromise = new Promise<boolean>((resolve) => {
      const loader = new GLTFLoader();
      loader.load(
        url,
        (gltf) => {
          try {
            const root = gltf.scene;
            root.updateMatrixWorld(true);

            root.traverse((obj) => {
              if ((obj as THREE.Mesh).isMesh) {
                const mesh = obj as THREE.Mesh;
                mesh.frustumCulled = false;
              }
            });

            // Compute Box3 BEFORE starting any animation (static bind pose)
            // Keep feet centered at z = 0 (feet soles sit at z ≈ 0) and exact ground offset -box.min.y
            const box = new THREE.Box3().setFromObject(root);
            const size = new THREE.Vector3();
            const center = new THREE.Vector3();
            box.getSize(size);
            box.getCenter(center);

            const height = Math.max(0.001, size.y);
            // 25% smaller than previous 1/height normalization so screen height matches 2D Golem sprite
            const normScale = RUNIC_SCALE_FACTOR / height;

            this.runicRawHeight = height;
            this.runicNorm = {
              scale: normScale,
              offsetX: -center.x,
              offsetY: -box.min.y,
              offsetZ: 0
            };

            const clips = gltf.animations || [];
            const baseClip =
              clips.find((c) => /take\s*001/i.test(c.name)) ||
              (clips.length > 0 ? clips[0] : null);
            this.runicClip = baseClip ? baseClip.clone() : null;
            this.runicTemplate = root;

            const portrait = this._renderRunicCardPortrait();
            if (portrait) {
              this.runicPortraitDataUrl = portrait;
              for (const cb of this.runicPortraitListeners) {
                try {
                  cb(portrait);
                } catch {
                  // Ignore listener errors
                }
              }
              window.dispatchEvent(new CustomEvent('golemrunic-portrait-ready', { detail: portrait }));
            }
            resolve(true);
          } catch (err) {
            console.warn('[GolemRunic] Failed to process golem2.glb:', err);
            resolve(false);
          }
        },
        undefined,
        (err) => {
          console.warn('[GolemRunic] Failed to load golem2.glb:', err);
          resolve(false);
        }
      );
    });
    return this.runicLoadPromise;
  }

  public preloadZombie(url = 'assets/personajes/zombie.glb'): Promise<boolean> {
    if (this.zombieLoadPromise) return this.zombieLoadPromise;
    this.zombieLoadPromise = new Promise<boolean>((resolve) => {
      const loadFrom = (targetUrl: string, allowFallback: boolean) => {
        const loader = new GLTFLoader();
        // Support legacy KHR_materials_pbrSpecularGlossiness diffuseTexture cleanly on standard MeshStandardMaterial (no custom GLSL)
        loader.register((parser) => ({
          name: 'KHR_materials_pbrSpecularGlossiness',
          getMaterialType: () => THREE.MeshStandardMaterial,
          extendMaterialParams: (
            materialIndex: number,
            materialParams: Record<string, unknown>
          ) => {
            const jsonMats = parser.json?.materials as
              | Array<{ extensions?: { KHR_materials_pbrSpecularGlossiness?: Record<string, unknown> } }>
              | undefined;
            const ext = jsonMats?.[materialIndex]?.extensions?.KHR_materials_pbrSpecularGlossiness;
            if (!ext) return Promise.resolve();
            const pending: Promise<unknown>[] = [];
            if (Array.isArray(ext.diffuseFactor) && ext.diffuseFactor.length >= 3) {
              const df = ext.diffuseFactor as number[];
              materialParams.color = new THREE.Color().setRGB(df[0], df[1], df[2], THREE.SRGBColorSpace);
              if (df.length >= 4 && df[3] < 1) {
                materialParams.opacity = df[3];
              }
            }
            if (ext.diffuseTexture) {
              pending.push(
                parser.assignTexture(
                  materialParams,
                  'map',
                  ext.diffuseTexture as { index: number; texCoord?: number },
                  THREE.SRGBColorSpace
                )
              );
            }
            materialParams.metalness = 0.06;
            materialParams.roughness = 0.80;
            return Promise.all(pending);
          }
        }));

        loader.load(
          targetUrl,
          (gltf) => {
            try {
              const root = gltf.scene;
              root.updateMatrixWorld(true);

              root.traverse((obj) => {
                if ((obj as THREE.Mesh).isMesh) {
                  const mesh = obj as THREE.Mesh;
                  mesh.frustumCulled = false;
                }
              });

              // Compute static bind-pose Box3 BEFORE starting any animation
              const box = new THREE.Box3().setFromObject(root);
              const size = new THREE.Vector3();
              const center = new THREE.Vector3();
              box.getSize(size);
              box.getCenter(center);

              const height = Math.max(0.001, size.y);
              const normScale = ZOMBIE_SCALE_FACTOR / height;

              this.zombieRawHeight = height;
              this.zombieNorm = {
                scale: normScale,
                offsetX: -center.x,
                offsetY: -box.min.y,
                offsetZ: -center.z * 0.28
              };

              const clips = gltf.animations || [];
              const idleClip =
                clips.find((c) => /idle|stand|breath|wait/i.test(c.name)) ||
                (clips.length > 0 ? clips[0] : null);
              const walkClip =
                clips.find((c) => /walk/i.test(c.name)) ||
                clips.find((c) => /run|move/i.test(c.name)) ||
                idleClip;
              const dedicatedAttack =
                clips.find((c) => /attack|hit|bite|slash|punch|strike|claw/i.test(c.name)) || null;
              const runClip = clips.find((c) => /run|sprint|charge/i.test(c.name)) || null;
              const attackClip = dedicatedAttack || runClip || walkClip;

              this.zombieHasDedicatedAttack = dedicatedAttack !== null;
              this.zombieIdleClip = idleClip ? idleClip.clone() : null;
              this.zombieWalkClip = walkClip ? walkClip.clone() : null;
              this.zombieAttackClip = attackClip ? attackClip.clone() : null;
              this.zombieTemplate = root;

              const portrait = this._renderZombieCardPortrait();
              if (portrait) {
                this.zombiePortraitDataUrl = portrait;
                for (const cb of this.zombiePortraitListeners) {
                  try {
                    cb(portrait);
                  } catch {
                    // Ignore listener errors
                  }
                }
                window.dispatchEvent(new CustomEvent('zombie-portrait-ready', { detail: portrait }));
              }
              resolve(true);
            } catch (err) {
              console.warn('[Zombie3D] Failed to process zombie.glb:', err);
              resolve(false);
            }
          },
          undefined,
          (err) => {
            if (allowFallback && targetUrl !== 'assets/zombie.glb') {
              loadFrom('assets/zombie.glb', false);
              return;
            }
            console.warn('[Zombie3D] Failed to load zombie.glb:', err);
            resolve(false);
          }
        );
      };

      loadFrom(url, true);
    });
    return this.zombieLoadPromise;
  }

  public preloadFungus(_url = '', _texUrl = ''): Promise<boolean> {
    return Promise.resolve(false);
  }

  private _unusedLegacyPreloadFungus(
    url = 'assets/personajes/hongo.fbx',
    texUrl = 'assets/personajes/hongo_color.webp'
  ): Promise<boolean> {
    if (this.fungusLoadPromise) return this.fungusLoadPromise;

    const loadTextureWithFallback = (primaryUrl: string): Promise<THREE.Texture | null> =>
      new Promise((resolveTex) => {
        const texLoader = new THREE.TextureLoader();
        const tryTex = (targetTexUrl: string, allowFallback: boolean) => {
          texLoader.load(
            targetTexUrl,
            (tex) => {
              tex.colorSpace = THREE.SRGBColorSpace;
              tex.flipY = true;
              tex.anisotropy = this.renderer
                ? Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
                : 4;
              tex.needsUpdate = true;
              resolveTex(tex);
            },
            undefined,
            (err) => {
              if (allowFallback && targetTexUrl !== 'assets/hongo_color.webp') {
                tryTex('assets/hongo_color.webp', false);
                return;
              }
              console.warn('[Fungus3D] Failed to load hongo_color.webp:', err);
              resolveTex(null);
            }
          );
        };
        tryTex(primaryUrl, true);
      });

    const loadFbxWithFallback = (primaryUrl: string): Promise<THREE.Group | null> =>
      new Promise((resolveFbx) => {
        const loader = new FBXLoader();
        const tryFbx = (targetUrl: string, allowFallback: boolean) => {
          loader.load(
            targetUrl,
            (fbx) => resolveFbx(fbx),
            undefined,
            (err) => {
              if (allowFallback && targetUrl !== 'assets/hongo.fbx') {
                tryFbx('assets/hongo.fbx', false);
                return;
              }
              console.warn('[Fungus3D] Failed to load hongo.fbx:', err);
              resolveFbx(null);
            }
          );
        };
        tryFbx(primaryUrl, true);
      });

    this.fungusLoadPromise = Promise.all([
      loadFbxWithFallback(url),
      loadTextureWithFallback(texUrl)
    ]).then(([fbx, colorTex]) => {
      if (!fbx) return false;
      try {
        this.fungusTexture = colorTex;
        fbx.updateMatrixWorld(true);
        fbx.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            if (mesh.geometry && !mesh.geometry.attributes.normal) {
              mesh.geometry.computeVertexNormals();
            }
            mesh.frustumCulled = false;
          }
        });

        // Compute static bind-pose Box3 BEFORE starting any animation
        const box = new THREE.Box3().setFromObject(fbx);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        // Anchor feet/pelvis cleanly over the ground team ring (handles asymmetric right branch-arm width)
        let anchorX = center.x;
        let anchorZ = center.z * 0.35;
        const tmpV = new THREE.Vector3();
        fbx.traverse((obj) => {
          if ((obj as THREE.Bone).isBone && /bip001-pelvis|^pelvis$/i.test(obj.name)) {
            obj.getWorldPosition(tmpV);
            anchorX = tmpV.x;
            anchorZ = tmpV.z;
          }
        });

        const height = Math.max(0.001, size.y);
        const normScale = FUNGUS_SCALE_FACTOR / height;

        this.fungusRawHeight = height;
        this.fungusNorm = {
          scale: normScale,
          offsetX: -anchorX,
          offsetY: -box.min.y,
          offsetZ: -anchorZ
        };

        const clips = fbx.animations || [];
        const clip =
          clips.find((c) => /walk|run|move|action/i.test(c.name)) ||
          (clips.length > 0 ? clips[0] : null);
        this.fungusClip = clip ? clip.clone() : null;
        this.fungusTemplate = fbx;

        const portrait = this._renderFungusCardPortrait();
        if (portrait) {
          this.fungusPortraitDataUrl = portrait;
          for (const cb of this.fungusPortraitListeners) {
            try {
              cb(portrait);
            } catch {
              // Ignore listener errors
            }
          }
          window.dispatchEvent(new CustomEvent('fungus-portrait-ready', { detail: portrait }));
        }
        return true;
      } catch (err) {
        console.warn('[Fungus3D] Failed to process hongo.fbx:', err);
        return false;
      }
    });
    return this.fungusLoadPromise;
  }

  public getPortraitUrl(): string | null {
    return this.portraitDataUrl;
  }

  public onPortraitReady(cb: (url: string) => void): void {
    this.portraitListeners.push(cb);
    if (this.portraitDataUrl) {
      cb(this.portraitDataUrl);
    }
  }

  public getRunicPortraitUrl(): string | null {
    return this.runicPortraitDataUrl;
  }

  public onRunicPortraitReady(cb: (url: string) => void): void {
    this.runicPortraitListeners.push(cb);
    if (this.runicPortraitDataUrl) {
      cb(this.runicPortraitDataUrl);
    }
  }

  public getZombiePortraitUrl(): string | null {
    return this.zombiePortraitDataUrl;
  }

  public onZombiePortraitReady(cb: (url: string) => void): void {
    this.zombiePortraitListeners.push(cb);
    if (this.zombiePortraitDataUrl) {
      cb(this.zombiePortraitDataUrl);
    }
  }

  public getFungusPortraitUrl(): string | null {
    return this.fungusPortraitDataUrl;
  }

  public onFungusPortraitReady(cb: (url: string) => void): void {
    this.fungusPortraitListeners.push(cb);
    if (this.fungusPortraitDataUrl) {
      cb(this.fungusPortraitDataUrl);
    }
  }


  private skeletonTexture: THREE.Texture | null = null;
  private kaykitTemplates: Record<string, THREE.Group> = {};
  private kaykitWeaponTemplates: Record<string, THREE.Group> = {};
  private kaykitClips: THREE.AnimationClip[] = [];
  private kaykitLoadPromise: Promise<boolean> | null = null;
  private kaykitNorms: Record<string, FbxNormalization> = {};
  private kaykitRawHeights: Record<string, number> = {};
  private kaykitPortraits: Record<string, string> = {};
  private kaykitListeners: Record<string, Array<(url: string) => void>> = {
    skeleton_warrior: [],
    skeleton_mage: [],
    skeleton_rogue: [],
    skeleton_minion: []
  };

  public getKayKitPortraitUrl(kind: string): string | null {
    return this.kaykitPortraits[kind] || null;
  }

  public onKayKitPortraitReady(kind: string, cb: (url: string) => void): void {
    if (!this.kaykitListeners[kind]) this.kaykitListeners[kind] = [];
    this.kaykitListeners[kind].push(cb);
    if (this.kaykitPortraits[kind]) {
      cb(this.kaykitPortraits[kind]);
    }
  }

  public getSkeletonGuardPortraitUrl(): string | null {
    return this.kaykitPortraits['skeleton_warrior'] || null;
  }

  public onSkeletonGuardPortraitReady(cb: (url: string) => void): void {
    this.onKayKitPortraitReady('skeleton_warrior', cb);
  }

  public preloadSkeletonGuard(url: string): Promise<boolean> {
    return this.preloadKayKitSkeletons();
  }

  public preloadKayKitSkeletons(): Promise<boolean> {
    if (this.kaykitLoadPromise) return this.kaykitLoadPromise;
    this.kaykitLoadPromise = new Promise<boolean>((resolve) => {
      const loader = new FBXLoader();
      const loadFbx = (url: string): Promise<THREE.Group | null> =>
        new Promise((res) => loader.load(url, (fbx) => res(fbx), undefined, () => res(null)));
      
      const loadTex = (url: string): Promise<THREE.Texture | null> =>
        new Promise((res) => new THREE.TextureLoader().load(url, (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.flipY = true;
          tex.anisotropy = this.renderer
            ? Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
            : 4;
          tex.needsUpdate = true;
          res(tex);
        }, undefined, () => res(null)));

      Promise.all([
        loadTex('assets/personajes/skeleton_texture.png'),
        loadFbx('assets/personajes/Rig_Medium_General.fbx'),
        loadFbx('assets/personajes/Rig_Medium_MovementBasic.fbx'),
        loadFbx('assets/personajes/Skeleton_Warrior.fbx'),
        loadFbx('assets/personajes/Skeleton_Mage.fbx'),
        loadFbx('assets/personajes/Skeleton_Rogue.fbx'),
        loadFbx('assets/personajes/Skeleton_Minion.fbx'),
        loadFbx('assets/personajes/Skeleton_Axe.fbx'),
        loadFbx('assets/personajes/Skeleton_Shield_Large_A.fbx'),
        loadFbx('assets/personajes/Skeleton_Staff.fbx'),
        loadFbx('assets/personajes/Skeleton_Crossbow.fbx'),
        loadFbx('assets/personajes/Skeleton_Quiver.fbx'),
        loadFbx('assets/personajes/Skeleton_Blade.fbx')
      ]).then(([tex, genFbx, movFbx, warriorFbx, mageFbx, rogueFbx, minionFbx, axeFbx, shieldFbx, staffFbx, crossbowFbx, quiverFbx, bladeFbx]) => {
        this.skeletonTexture = tex;
        const clips: THREE.AnimationClip[] = [];
        const addClips = (list?: THREE.AnimationClip[]) => {
          if (!list) return;
          for (const c of list) {
            if (!clips.some((existing) => existing.name === c.name)) {
              clips.push(c);
            }
          }
        };
        addClips(genFbx?.animations);
        addClips(movFbx?.animations);
        addClips(warriorFbx?.animations);
        addClips(mageFbx?.animations);
        addClips(rogueFbx?.animations);
        addClips(minionFbx?.animations);
        this.kaykitClips = clips;

        const processModel = (fbx: THREE.Group | null, templateKey?: KayKitTemplateKey) => {
          if (!fbx) return;
          fbx.updateMatrixWorld(true);
          fbx.traverse((child) => {
            child.visible = true;
            child.frustumCulled = false;
            const nameLower = child.name.toLowerCase();
            if (nameLower.includes('lod1') || nameLower.includes('lod2')) {
              child.visible = false;
            }
          });
          if (templateKey) {
            const box = new THREE.Box3().setFromObject(fbx);
            const size = new THREE.Vector3();
            const center = new THREE.Vector3();
            box.getSize(size);
            box.getCenter(center);
            const height = Math.max(0.001, size.y);
            this.kaykitRawHeights[templateKey] = height;
            this.kaykitNorms[templateKey] = computeKayKitNormalization(
              templateKey,
              box.min.y,
              height,
              center.x,
              center.z
            );
            this.kaykitTemplates[templateKey] = fbx;
          }
        };

        processModel(warriorFbx, 'skeleton_warrior');
        processModel(mageFbx, 'skeleton_mage');
        processModel(rogueFbx, 'skeleton_rogue');
        processModel(minionFbx, 'skeleton_minion');
        processModel(axeFbx);
        processModel(shieldFbx);
        processModel(staffFbx);
        processModel(crossbowFbx);
        processModel(quiverFbx);
        processModel(bladeFbx);

        if (axeFbx) this.kaykitWeaponTemplates['axe'] = axeFbx;
        if (shieldFbx) this.kaykitWeaponTemplates['shield'] = shieldFbx;
        if (staffFbx) this.kaykitWeaponTemplates['staff'] = staffFbx;
        if (crossbowFbx) this.kaykitWeaponTemplates['crossbow'] = crossbowFbx;
        if (quiverFbx) this.kaykitWeaponTemplates['quiver'] = quiverFbx;
        if (bladeFbx) this.kaykitWeaponTemplates['blade'] = bladeFbx;

        for (const k of ['skeleton_warrior', 'skeleton_mage', 'skeleton_rogue', 'skeleton_minion']) {
          const pUrl = this._renderKayKitPortrait(k);
          if (pUrl) {
            this.kaykitPortraits[k] = pUrl;
            if (this.kaykitListeners[k]) {
              for (const cb of this.kaykitListeners[k]) {
                try { cb(pUrl); } catch {}
              }
            }
            window.dispatchEvent(new CustomEvent(`${k}-portrait-ready`, { detail: pUrl }));
          }
        }
        window.dispatchEvent(new CustomEvent('skeletonguard-portrait-ready', { detail: this.kaykitPortraits['skeleton_warrior'] }));

        resolve(true);
      }).catch((err) => {
        console.warn('[KayKit] Preload failed:', err);
        resolve(false);
      });
    });
    return this.kaykitLoadPromise;
  }

  public preloadBabyDragon(url = 'assets/personajes/bbdragon.glb'): Promise<boolean> {
    if (this.babyDragonLoadPromise) return this.babyDragonLoadPromise;
    this.babyDragonLoadPromise = new Promise<boolean>((resolve) => {
      const candidateUrls = Array.from(
        new Set([
          url,
          'assets/personajes/bbdragon.glb',
          new URL('../assets/personajes/bbdragon.glb', import.meta.url).href,
          'assets/bbdragon.glb'
        ])
      );

      const loadAttempt = (idx: number) => {
        const targetUrl = candidateUrls[idx];
        const loader = new GLTFLoader();
        loader.load(
          targetUrl,
          (gltf) => {
            try {
              const root = gltf.scene;
              root.updateMatrixWorld(true);

              root.traverse((obj) => {
                const mesh = obj as THREE.Mesh;
                const skinned = obj as THREE.SkinnedMesh;
                if (mesh.isMesh || skinned.isSkinnedMesh) {
                  mesh.visible = true;
                  mesh.frustumCulled = false;
                  const meshMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                  for (const rawMat of meshMats) {
                    const stdMat = rawMat as THREE.MeshStandardMaterial | null;
                    if (!stdMat) continue;
                    stdMat.roughnessMap = null;
                    stdMat.metalnessMap = null;
                    stdMat.metalness = 0.14;
                    stdMat.roughness = 0.62;
                    if (stdMat.map) {
                      stdMat.map.colorSpace = THREE.SRGBColorSpace;
                      stdMat.map.needsUpdate = true;
                    }
                    if (stdMat.color) stdMat.color.setRGB(1.22, 1.14, 1.28);
                    if (stdMat.emissive) stdMat.emissive = new THREE.Color(0x3b1764);
                    stdMat.emissiveIntensity = 0.28;
                    stdMat.needsUpdate = true;
                  }
                }
              });

              const { walk } = selectBabyDragonClips(gltf.animations || []);
              const cleanWalk = walk ? stripAllPositionAndScaleTracks(walk, (c) => c.clone()) : null;
              this.babyDragonWalkClip = cleanWalk;
              this.babyDragonAttackClip = cleanWalk;

              // Measure Box3 on a flight-posed clone and subtract box.min.y cleanly
              const probe = SkeletonUtils.clone(root);
              let probeMixer: THREE.AnimationMixer | null = null;
              if (this.babyDragonWalkClip) {
                probeMixer = new THREE.AnimationMixer(probe);
                const act = probeMixer.clipAction(this.babyDragonWalkClip);
                act.play();
                probeMixer.update(0.15);
              }
              probe.updateMatrixWorld(true);
              const box = new THREE.Box3().setFromObject(probe);
              if (probeMixer) {
                probeMixer.stopAllAction();
                probeMixer.uncacheRoot(probe);
              }

              const size = new THREE.Vector3(0.82, 1.29, 0.71);
              const center = new THREE.Vector3(0, 0.4, 0.04);
              let minY = -0.24;
              if (!box.isEmpty()) {
                box.getSize(size);
                box.getCenter(center);
                minY = box.min.y;
              } else {
                const restBox = new THREE.Box3().setFromObject(root);
                if (!restBox.isEmpty()) {
                  restBox.getSize(size);
                  restBox.getCenter(center);
                  minY = restBox.min.y;
                }
              }

              this.babyDragonNorm = computeBabyDragonNormalization(minY, size.y, center.x, center.z);
              this.babyDragonTemplate = root;

              const portrait = this._renderBabyDragonCardPortrait();
              if (portrait) {
                this.babyDragonPortraitDataUrl = portrait;
                for (const cb of this.babyDragonPortraitListeners) {
                  try {
                    cb(portrait);
                  } catch {
                    // Ignore listener errors
                  }
                }
                window.dispatchEvent(new CustomEvent('baby-dragon-portrait-ready', { detail: portrait }));
              }

              resolve(true);
            } catch (err) {
              console.warn('[BebeDragon3D] Failed to process bbdragon.glb:', err);
              resolve(false);
            }
          },
          undefined,
          (err) => {
            console.warn(`[BebeDragon3D] Failed to load bbdragon.glb from "${targetUrl}":`, err);
            if (idx + 1 < candidateUrls.length) {
              loadAttempt(idx + 1);
              return;
            }
            resolve(false);
          }
        );
      };
      loadAttempt(0);
    });
    return this.babyDragonLoadPromise;
  }

  public getBabyDragonPortraitUrl(): string | null {
    return this.babyDragonPortraitDataUrl;
  }

  public onBabyDragonPortraitReady(cb: (url: string) => void): void {
    this.babyDragonPortraitListeners.push(cb);
    if (this.babyDragonPortraitDataUrl) {
      cb(this.babyDragonPortraitDataUrl);
    }
  }

  public preloadClassicSkeleton(url = 'assets/esqueleto.glb'): Promise<boolean> {
    if (this.classicSkeletonLoadPromise) return this.classicSkeletonLoadPromise;
    this.classicSkeletonLoadPromise = new Promise<boolean>((resolve) => {
      const loadFrom = (targetUrl: string, allowFallback: boolean) => {
        const loader = new GLTFLoader();
        loader.load(
          targetUrl,
          (gltf) => {
            try {
              const root = gltf.scene;
              root.updateMatrixWorld(true);

              root.traverse((obj) => {
                if ((obj as THREE.Mesh).isMesh) {
                  const mesh = obj as THREE.Mesh;
                  mesh.visible = true;
                  mesh.frustumCulled = false;
                }
              });

              const box = new THREE.Box3().setFromObject(root);
              const size = new THREE.Vector3();
              const center = new THREE.Vector3();
              box.getSize(size);
              box.getCenter(center);

              const height = Math.max(0.001, size.y);
              this.classicSkeletonRawHeight = height;
              this.classicSkeletonNorm = {
                scale: CLASSIC_SKELETON_SCALE_FACTOR / height,
                offsetX: -center.x || 0,
                offsetY: -box.min.y || 0,
                offsetZ: -center.z || 0
              };

              const { idle, walk, attack } = selectClassicSkeletonClips(gltf.animations || []);
              this.classicSkeletonIdleClip = idle ? stripRootMotionPositionTracks(idle, (c) => c.clone()) : null;
              this.classicSkeletonWalkClip = walk ? stripRootMotionPositionTracks(walk, (c) => c.clone()) : null;
              this.classicSkeletonAttackClip = attack ? stripRootMotionPositionTracks(attack, (c) => c.clone()) : null;
              this.classicSkeletonTemplate = root;

              const portrait = this._renderClassicSkeletonCardPortrait();
              if (portrait) {
                this.classicSkeletonPortraitDataUrl = portrait;
                for (const cb of this.classicSkeletonPortraitListeners) {
                  try {
                    cb(portrait);
                  } catch {
                    // Ignore listener errors
                  }
                }
                window.dispatchEvent(new CustomEvent('classic-skeleton-portrait-ready', { detail: portrait }));
              }
              resolve(true);
            } catch (err) {
              console.warn('[ClassicSkeleton3D] Failed to process esqueleto.glb:', err);
              resolve(false);
            }
          },
          undefined,
          (err) => {
            if (allowFallback && targetUrl !== 'assets/personajes/esqueleto.glb') {
              loadFrom('assets/personajes/esqueleto.glb', false);
              return;
            }
            console.warn('[ClassicSkeleton3D] Failed to load esqueleto.glb:', err);
            resolve(false);
          }
        );
      };
      loadFrom(url, true);
    });
    return this.classicSkeletonLoadPromise;
  }

  public getClassicSkeletonPortraitUrl(): string | null {
    return this.classicSkeletonPortraitDataUrl;
  }

  public onClassicSkeletonPortraitReady(cb: (url: string) => void): void {
    this.classicSkeletonPortraitListeners.push(cb);
    if (this.classicSkeletonPortraitDataUrl) {
      cb(this.classicSkeletonPortraitDataUrl);
    }
  }

  public preloadStoneGolem(url = 'assets/personajes/golemtanque.glb'): Promise<boolean> {
    if (this.stoneGolemLoadPromise) return this.stoneGolemLoadPromise;
    this.stoneGolemLoadPromise = new Promise<boolean>((resolve) => {
      const candidateUrls = Array.from(
        new Set([
          url,
          'assets/personajes/golemtanque.glb',
          new URL('../assets/personajes/golemtanque.glb', import.meta.url).href,
          'assets/golemtanque.glb'
        ])
      );

      const loadAttempt = (idx: number) => {
        const targetUrl = candidateUrls[idx];
        const loader = new GLTFLoader();
        loader.load(
          targetUrl,
          (gltf) => {
            try {
              const root = gltf.scene;
              root.updateMatrixWorld(true);

              const bounds = new THREE.Box3();
              const tmpBox = new THREE.Box3();
              let hasBounds = false;

              root.traverse((obj) => {
                const mesh = obj as THREE.Mesh;
                const skinned = obj as THREE.SkinnedMesh;
                if (mesh.isMesh || skinned.isSkinnedMesh) {
                  mesh.visible = true;
                  mesh.frustumCulled = false;

                  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                  for (const rawMat of mats) {
                    const std = rawMat as THREE.MeshStandardMaterial | null;
                    if (!std) continue;
                    std.visible = true;
                    std.transparent = false;
                    std.depthWrite = true;
                    std.alphaTest = 0;
                    std.opacity = 1;
                    std.side = THREE.DoubleSide;
                    std.metalness = 0.2;
                    std.roughness = 0.65;
                    std.needsUpdate = true;
                  }

                  if (mesh.geometry) {
                    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
                    if (mesh.geometry.boundingBox) {
                      tmpBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
                      bounds.union(tmpBox);
                      hasBounds = true;
                    }
                  }
                }
              });

              if (!hasBounds) {
                bounds.setFromObject(root);
              }
              const size = new THREE.Vector3();
              const center = new THREE.Vector3();
              bounds.getSize(size);
              bounds.getCenter(center);

              const height = Math.max(0.001, size.y);
              this.stoneGolemRawHeight = height;
              this.stoneGolemNorm = {
                scale: STONE_GOLEM_SCALE_FACTOR / height,
                offsetX: -center.x || 0,
                offsetY: -bounds.min.y || 0,
                offsetZ: -center.z || 0
              };

              this.stoneGolemTemplate = root;

              const portrait = this._renderStoneGolemCardPortrait();
              if (portrait) {
                this.stoneGolemPortraitDataUrl = portrait;
                for (const cb of this.stoneGolemPortraitListeners) {
                  try {
                    cb(portrait);
                  } catch {
                    // Ignore listener errors
                  }
                }
                window.dispatchEvent(new CustomEvent('stone-golem-portrait-ready', { detail: portrait }));
              }
              resolve(true);
            } catch (err) {
              console.error('[StoneGolem3D] Failed to process golemtanque.glb:', err);
              resolve(false);
            }
          },
          undefined,
          (err) => {
            console.error(`[StoneGolem3D] Failed to load golemtanque.glb from "${targetUrl}":`, err);
            if (idx + 1 < candidateUrls.length) {
              loadAttempt(idx + 1);
              return;
            }
            resolve(false);
          }
        );
      };
      loadAttempt(0);
    });
    return this.stoneGolemLoadPromise;
  }

  public getStoneGolemPortraitUrl(): string | null {
    return this.stoneGolemPortraitDataUrl;
  }

  public onStoneGolemPortraitReady(cb: (url: string) => void): void {
    this.stoneGolemPortraitListeners.push(cb);
    if (this.stoneGolemPortraitDataUrl) {
      cb(this.stoneGolemPortraitDataUrl);
    }
  }

  private _getRoyalKnightToonGradient(): THREE.DataTexture {
    if (!this.royalKnightToonGradient) {
      const tones = new Uint8Array([120, 195, 255]);
      const tex = new THREE.DataTexture(tones, 3, 1, THREE.RedFormat);
      tex.minFilter = THREE.NearestFilter;
      tex.magFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      this.royalKnightToonGradient = tex;
    }
    return this.royalKnightToonGradient;
  }

  private _toRoyalKnightMaterial(
    rawMat: THREE.Material | null | undefined,
    team: 'blue' | 'red',
    materialIndex = 0
  ): THREE.MeshToonMaterial {
    const isRed = team === 'red';
    // Disable dark albedo texture so toon colors stay clean and saturated
    if (rawMat && 'map' in rawMat && (rawMat as THREE.MeshStandardMaterial).map) {
      (rawMat as THREE.MeshStandardMaterial).map = null;
    }

    let baseColorHex = 0xf8fafc;
    let baseEmissiveHex = isRed ? 0xfb923c : 0x38bdf8;
    let baseEmissiveIntensity = 0.24;

    if (materialIndex === 0) {
      // Material 0: brillante acero plateado (armadura/yelmo)
      baseColorHex = 0xe2e8f0;
      baseEmissiveHex = 0x334155;
      baseEmissiveIntensity = 0.22;
    } else if (materialIndex === 1) {
      // Material 1: dorado real (escudo/adornos)
      baseColorHex = 0xfacc15;
      baseEmissiveHex = 0xca8a04;
      baseEmissiveIntensity = 0.22;
    } else if (materialIndex === 2) {
      // Material 2: tela/capa de equipo vibrante
      baseColorHex = isRed ? 0xef4444 : 0x3b82f6;
      baseEmissiveHex = isRed ? 0x991b1b : 0x1d4ed8;
      baseEmissiveIntensity = 0.25;
    }

    const mat = new THREE.MeshToonMaterial({
      color: baseColorHex,
      emissive: baseEmissiveHex,
      emissiveIntensity: baseEmissiveIntensity,
      gradientMap: this._getRoyalKnightToonGradient(),
      map: null,
      side: THREE.DoubleSide,
      transparent: false,
      depthWrite: true,
      alphaTest: 0,
      opacity: 1
    });
    mat.visible = true;
    mat.userData = {
      baseColorHex,
      baseEmissiveHex,
      baseEmissiveIntensity
    };
    mat.needsUpdate = true;
    return mat;
  }

  public preloadRoyalKnight(url = 'assets/personajes/caballero_opt.glb'): Promise<boolean> {
    if (this.royalKnightLoadPromise) return this.royalKnightLoadPromise;
    this.royalKnightLoadPromise = new Promise<boolean>((resolve) => {
      const candidateUrls = Array.from(
        new Set([
          url,
          'assets/personajes/caballero_opt.glb',
          new URL('../assets/personajes/caballero_opt.glb', import.meta.url).href,
          'assets/caballero_opt.glb'
        ])
      );

      const loadAttempt = (idx: number) => {
        const targetUrl = candidateUrls[idx];
        const loader = new GLTFLoader();
        loader.load(
          targetUrl,
          (gltf) => {
            try {
              const root = gltf.scene;
              root.updateMatrixWorld(true);

              let meshMatIdx = 0;
              root.traverse((obj) => {
                const mesh = obj as THREE.Mesh;
                const skinned = obj as THREE.SkinnedMesh;
                if (mesh.isMesh || skinned.isSkinnedMesh) {
                  mesh.visible = true;
                  mesh.frustumCulled = false;

                  if (Array.isArray(mesh.material)) {
                    mesh.material = mesh.material.map((m) =>
                      this._toRoyalKnightMaterial(m, 'blue', meshMatIdx++)
                    );
                  } else if (mesh.material) {
                    mesh.material = this._toRoyalKnightMaterial(mesh.material, 'blue', meshMatIdx++);
                  }
                }
              });

              const bounds = new THREE.Box3().setFromObject(root);
              const size = new THREE.Vector3();
              bounds.getSize(size);

              const height = Math.max(0.001, size.y);
              this.royalKnightRawHeight = height;
              // Keep X/Z centered on boots (0,0) and ground feet cleanly at y = 0
              this.royalKnightNorm = {
                scale: ROYAL_KNIGHT_SCALE_FACTOR / height,
                offsetX: 0,
                offsetY: -bounds.min.y || 0,
                offsetZ: 0
              };

              const rawClips = gltf.animations || [];
              const strippedClips = rawClips.map((c) => stripRootMotionPositionTracks(c, (clip) => clip.clone()));
              const { idle, walk, attack, diagnostics } = selectRoyalKnightClips(strippedClips);

              console.log(
                `[CaballeroReal3D] ${strippedClips.length} clips cargados desde "${targetUrl}":`,
                diagnostics.map((d) => ({
                  index: d.index,
                  name: d.name,
                  duration: Number(d.duration.toFixed(3)),
                  legDisp: Number(d.legDisp.toFixed(2)),
                  swordArmDisp: Number(d.swordArmDisp.toFixed(2)),
                  totalLimbDisp: Number(d.totalLimbDisp.toFixed(2)),
                  role: d.role
                }))
              );

              this.royalKnightIdleClip = idle;
              this.royalKnightWalkClip = walk;
              this.royalKnightAttackClip = attack;
              this.royalKnightTemplate = root;

              const portrait = this._renderRoyalKnightCardPortrait();
              if (portrait) {
                this.royalKnightPortraitDataUrl = portrait;
                for (const cb of this.royalKnightPortraitListeners) {
                  try {
                    cb(portrait);
                  } catch {
                    // Ignore listener errors
                  }
                }
                window.dispatchEvent(new CustomEvent('royal-knight-portrait-ready', { detail: portrait }));
              }
              resolve(true);
            } catch (err) {
              console.error('[CaballeroReal3D] Failed to process caballero_opt.glb:', err);
              resolve(false);
            }
          },
          undefined,
          (err) => {
            console.error(`[CaballeroReal3D] Failed to load caballero_opt.glb from "${targetUrl}":`, err);
            if (idx + 1 < candidateUrls.length) {
              loadAttempt(idx + 1);
              return;
            }
            resolve(false);
          }
        );
      };
      loadAttempt(0);
    });
    return this.royalKnightLoadPromise;
  }

  public getRoyalKnightPortraitUrl(): string | null {
    return this.royalKnightPortraitDataUrl;
  }

  public onRoyalKnightPortraitReady(cb: (url: string) => void): void {
    this.royalKnightPortraitListeners.push(cb);
    if (this.royalKnightPortraitDataUrl) {
      cb(this.royalKnightPortraitDataUrl);
    }
  }

  private _isVolcanicHelperMesh(obj: THREE.Object3D): boolean {
    const name = (obj.name || '').toLowerCase();
    if (name.includes('l_frontleg_vis')) return true;
    const mesh = obj as THREE.Mesh;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    return mats.some((m) => Boolean(m && (m.name || '').toLowerCase() === 'lambert1'));
  }

  private _isVolcanicFurMaterial(meshName: string, matName: string): boolean {
    return /fur/i.test(meshName) || /fur/i.test(matName);
  }

  private _getVolcanicToonGradient(): THREE.DataTexture {
    if (!this.volcanicToonGradient) {
      const tones = new Uint8Array([145, 200, 255]);
      const tex = new THREE.DataTexture(tones, 3, 1, THREE.RedFormat);
      tex.minFilter = THREE.NearestFilter;
      tex.magFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      this.volcanicToonGradient = tex;
    }
    return this.volcanicToonGradient;
  }

  private _toVolcanicTitanMaterial(
    src: THREE.Material | null,
    meshName: string,
    _team: 'blue' | 'red'
  ): UnitMeshMaterial {
    const matName = src?.name || '';
    const isHelper = matName.toLowerCase() === 'lambert1' || /l_frontleg_vis/i.test(meshName);
    if (isHelper) {
      const helperMat = new THREE.MeshStandardMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false
      });
      helperMat.userData = {
        isVolcanicHelperMat: true,
        isVolcanicFur: false
      };
      return helperMat;
    }

    const isFur = this._isVolcanicFurMaterial(meshName, matName);
    const cloned = src ? src.clone() : new THREE.MeshStandardMaterial({ color: 0xffffff });
    const mat = cloned as THREE.MeshStandardMaterial;

    if ('map' in mat && mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.needsUpdate = true;
    }

    const baseRgb: [number, number, number] = [1, 1, 1];
    if ('color' in mat && mat.color) {
      mat.color.setRGB(1, 1, 1);
    }

    const hasEmissiveMap = 'emissiveMap' in mat && Boolean(mat.emissiveMap);
    const baseEmissiveHex = hasEmissiveMap ? 0xffffff : 0x000000;
    const baseEmissiveIntensity = hasEmissiveMap ? 0.85 : 0;
    if ('emissive' in mat && mat.emissive) {
      mat.emissive.setHex(baseEmissiveHex);
      mat.emissiveIntensity = baseEmissiveIntensity;
    }

    mat.side = THREE.DoubleSide;
    mat.transparent = false;
    mat.depthWrite = true;
    mat.alphaTest = isFur ? 0.35 : 0;
    mat.opacity = 1;

    mat.userData = {
      ...(src?.userData || {}),
      isVolcanicFur: isFur,
      baseRgb,
      baseEmissiveHex,
      baseEmissiveIntensity
    };
    mat.needsUpdate = true;
    return mat;
  }

  public preloadVolcanicTitan(url = 'assets/personajes/volcado.glb'): Promise<boolean> {
    if (this.volcanicTitanLoadPromise) return this.volcanicTitanLoadPromise;
    this.volcanicTitanLoadPromise = new Promise<boolean>((resolve) => {
      const candidateUrls = Array.from(
        new Set([
          url,
          'assets/personajes/volcado.glb',
          new URL('../assets/personajes/volcado.glb', import.meta.url).href,
          'assets/volcado.glb'
        ])
      );

      const loadAttempt = (idx: number) => {
        const targetUrl = candidateUrls[idx];
        const loader = new GLTFLoader();
        loader.load(
          targetUrl,
          (gltf) => {
            try {
              const root = gltf.scene;
              root.updateMatrixWorld(true);

              root.traverse((obj) => {
                const mesh = obj as THREE.Mesh;
                const skinned = obj as THREE.SkinnedMesh;
                if (mesh.isMesh || skinned.isSkinnedMesh) {
                  mesh.visible = true;
                  mesh.frustumCulled = false;

                  if (Array.isArray(mesh.material)) {
                    mesh.material = mesh.material.map((m) =>
                      this._toVolcanicTitanMaterial(m, mesh.name, 'blue')
                    );
                  } else if (mesh.material) {
                    mesh.material = this._toVolcanicTitanMaterial(mesh.material, mesh.name, 'blue');
                  }
                }
              });

              const rawClips = gltf.animations || [];
              const strippedClips = rawClips.map((c) =>
                stripRootMotionPositionAndScaleTracks(c, (clip) => clip.clone())
              );
              const selected = selectVolcanicTitanClips(strippedClips);

              // Measure Box3 on an idle-posed clone so min.y sits accurately at y = 0
              const probe = SkeletonUtils.clone(root);
              const probeClip = selected.idle || selected.walk;
              let probeMixer: THREE.AnimationMixer | null = null;
              if (probeClip) {
                probeMixer = new THREE.AnimationMixer(probe);
                const act = probeMixer.clipAction(probeClip);
                act.play();
                probeMixer.update(0.15);
              }
              probe.updateMatrixWorld(true);
              let bounds = new THREE.Box3().setFromObject(probe);
              if (probeMixer) {
                probeMixer.stopAllAction();
                probeMixer.uncacheRoot(probe);
              }
              if (bounds.isEmpty()) {
                bounds = new THREE.Box3().setFromObject(root);
              }

              const size = new THREE.Vector3(0.1, 0.125, 0.1);
              const center = new THREE.Vector3(0, 0.06, 0);
              if (!bounds.isEmpty()) {
                bounds.getSize(size);
                bounds.getCenter(center);
              }

              const height = Math.max(0.001, size.y);
              this.volcanicTitanRawHeight = height;
              this.volcanicTitanNorm = {
                scale: VOLCANIC_TITAN_SCALE_FACTOR / height,
                offsetX: -center.x || 0,
                offsetY: -bounds.min.y || 0,
                offsetZ: -center.z || 0
              };

              this.volcanicTitanIdleClip = selected.idle;
              this.volcanicTitanWalkClip = selected.walk;
              this.volcanicTitanWalkVariationClip = selected.walkVariation;
              this.volcanicTitanAttackClip = selected.attack;
              this.volcanicTitanShieldClip = selected.shield;
              this.volcanicTitanDeathClip = selected.death;
              this.volcanicTitanTemplate = root;

              const portrait = this._renderVolcanicTitanCardPortrait();
              if (portrait) {
                this.volcanicTitanPortraitDataUrl = portrait;
                for (const cb of this.volcanicTitanPortraitListeners) {
                  try {
                    cb(portrait);
                  } catch {
                    // Ignore listener errors
                  }
                }
                window.dispatchEvent(
                  new CustomEvent('volcanic-titan-portrait-ready', { detail: portrait })
                );
              }
              resolve(true);
            } catch (err) {
              console.error('[TitanVolcanico3D] Failed to process volcado.glb:', err);
              resolve(false);
            }
          },
          undefined,
          (err) => {
            console.error(`[TitanVolcanico3D] Failed to load volcado.glb from "${targetUrl}":`, err);
            if (idx + 1 < candidateUrls.length) {
              loadAttempt(idx + 1);
              return;
            }
            resolve(false);
          }
        );
      };
      loadAttempt(0);
    });
    return this.volcanicTitanLoadPromise;
  }

  public getVolcanicTitanPortraitUrl(): string | null {
    return this.volcanicTitanPortraitDataUrl;
  }

  public onVolcanicTitanPortraitReady(cb: (url: string) => void): void {
    this.volcanicTitanPortraitListeners.push(cb);
    if (this.volcanicTitanPortraitDataUrl) {
      cb(this.volcanicTitanPortraitDataUrl);
    }
  }

  private _getMagmaToonGradient(): THREE.DataTexture {
    if (!this.magmaToonGradient) {
      const tones = new Uint8Array([138, 198, 255]);
      const tex = new THREE.DataTexture(tones, 3, 1, THREE.RedFormat);
      tex.minFilter = THREE.NearestFilter;
      tex.magFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      this.magmaToonGradient = tex;
    }
    return this.magmaToonGradient;
  }

  private _toMagmaColossusMaterial(
    src: THREE.Material | null,
    team: 'blue' | 'red'
  ): THREE.MeshToonMaterial {
    const isRed = team === 'red';
    const baseRgb: [number, number, number] = isRed
      ? [1.26, 0.88, 0.88]
      : [1.14, 1.06, 1.02];
    const srcStd = src as THREE.MeshStandardMaterial | null;
    const albedoMap = srcStd && 'map' in srcStd ? srcStd.map || null : null;
    if (albedoMap) {
      albedoMap.colorSpace = THREE.SRGBColorSpace;
      albedoMap.needsUpdate = true;
    }
    const baseEmissiveHex = isRed ? 0x45120a : 0x3a1408;
    const baseEmissiveIntensity = 0.35;

    const toonMat = new THREE.MeshToonMaterial({
      color: new THREE.Color().setRGB(baseRgb[0], baseRgb[1], baseRgb[2]),
      map: albedoMap,
      emissive: new THREE.Color(baseEmissiveHex),
      emissiveIntensity: baseEmissiveIntensity,
      gradientMap: this._getMagmaToonGradient(),
      side: THREE.DoubleSide,
      transparent: false,
      depthWrite: true,
      alphaTest: 0,
      opacity: 1
    });

    toonMat.userData = {
      ...(src?.userData || {}),
      baseRgb,
      baseEmissiveHex,
      baseEmissiveIntensity
    };
    toonMat.needsUpdate = true;
    return toonMat;
  }

  public preloadMagmaColossus(url = 'assets/personajes/golemlava.glb'): Promise<boolean> {
    if (this.magmaColossusLoadPromise) return this.magmaColossusLoadPromise;
    this.magmaColossusLoadPromise = new Promise<boolean>((resolve) => {
      const candidateUrls = Array.from(
        new Set([
          url,
          'assets/personajes/golemlava.glb',
          new URL('../assets/personajes/golemlava.glb', import.meta.url).href,
          'assets/golemlava.glb'
        ])
      );

      const loadAttempt = (idx: number) => {
        const targetUrl = candidateUrls[idx];
        const loader = new GLTFLoader();
        loader.load(
          targetUrl,
          (gltf) => {
            try {
              const root = gltf.scene;
              root.updateMatrixWorld(true);

              root.traverse((obj) => {
                const mesh = obj as THREE.Mesh;
                const skinned = obj as THREE.SkinnedMesh;
                if (mesh.isMesh || skinned.isSkinnedMesh) {
                  mesh.visible = true;
                  mesh.frustumCulled = false;

                  if (Array.isArray(mesh.material)) {
                    mesh.material = mesh.material.map((m) =>
                      this._toMagmaColossusMaterial(m, 'blue')
                    );
                  } else if (mesh.material) {
                    mesh.material = this._toMagmaColossusMaterial(mesh.material, 'blue');
                  }
                }
              });

              const rawClips = gltf.animations || [];
              const strippedClips = rawClips.map((c) =>
                stripMagmaColossusClipTracks(c, (clip) => clip.clone())
              );
              const selected = selectMagmaColossusClips(strippedClips);

              // Measure Box3 on an Idle-posed clone (first raw height -> then scaled Box3)
              const probe = SkeletonUtils.clone(root);
              const probeClip = selected.idle || selected.run;
              let probeMixer: THREE.AnimationMixer | null = null;
              if (probeClip) {
                probeMixer = new THREE.AnimationMixer(probe);
                const act = probeMixer.clipAction(probeClip);
                act.play();
                probeMixer.update(0.15);
              }
              probe.updateMatrixWorld(true);
              let rawBounds = new THREE.Box3().setFromObject(probe);
              if (rawBounds.isEmpty()) {
                rawBounds = new THREE.Box3().setFromObject(root);
              }

              const rawSize = new THREE.Vector3(2.4, 3.66, 2.4);
              if (!rawBounds.isEmpty()) {
                rawBounds.getSize(rawSize);
              }
              const rawHeight = Math.max(0.001, rawSize.y);
              this.magmaColossusRawHeight = rawHeight;

              // Apply unit scale and recompute Box3 in Idle pose
              const unitScale = MAGMA_COLOSSUS_SCALE_FACTOR / rawHeight;
              const scaledHolder = new THREE.Group();
              scaledHolder.scale.setScalar(unitScale);
              scaledHolder.add(probe);
              scaledHolder.updateMatrixWorld(true);
              const scaledBounds = new THREE.Box3().setFromObject(scaledHolder);
              const scaledCenter = new THREE.Vector3();
              const scaledSize = new THREE.Vector3(0.4, MAGMA_COLOSSUS_SCALE_FACTOR, 0.4);
              if (!scaledBounds.isEmpty()) {
                scaledBounds.getCenter(scaledCenter);
                scaledBounds.getSize(scaledSize);
              }

              if (probeMixer) {
                probeMixer.stopAllAction();
                probeMixer.uncacheRoot(probe);
              }

              this.magmaColossusNorm = {
                scale: unitScale,
                offsetX: -scaledCenter.x || 0,
                offsetY: -scaledBounds.min.y || 0,
                offsetZ: -scaledCenter.z || 0
              };

              this.magmaColossusIdleClip = selected.idle;
              this.magmaColossusRunClip = selected.run;
              this.magmaColossusAttackClip = selected.attack;
              this.magmaColossusDeathClip = selected.death;
              this.magmaColossusTemplate = root;

              const portrait = this._renderMagmaColossusCardPortrait();
              if (portrait) {
                this.magmaColossusPortraitDataUrl = portrait;
                for (const cb of this.magmaColossusPortraitListeners) {
                  try {
                    cb(portrait);
                  } catch {
                    // Ignore listener errors
                  }
                }
                window.dispatchEvent(
                  new CustomEvent('magma-colossus-portrait-ready', { detail: portrait })
                );
              }
              resolve(true);
            } catch (err) {
              console.error('[ColosoMagma3D] Failed to process golemlava.glb:', err);
              resolve(false);
            }
          },
          undefined,
          (err) => {
            console.error(`[ColosoMagma3D] Failed to load golemlava.glb from "${targetUrl}":`, err);
            if (idx + 1 < candidateUrls.length) {
              loadAttempt(idx + 1);
              return;
            }
            resolve(false);
          }
        );
      };
      loadAttempt(0);
    });
    return this.magmaColossusLoadPromise;
  }

  public getMagmaColossusPortraitUrl(): string | null {
    return this.magmaColossusPortraitDataUrl;
  }

  public onMagmaColossusPortraitReady(cb: (url: string) => void): void {
    this.magmaColossusPortraitListeners.push(cb);
    if (this.magmaColossusPortraitDataUrl) {
      cb(this.magmaColossusPortraitDataUrl);
    }
  }

  private _toSpinyChestnutMaterial(
    rawMat: THREE.Material | null | undefined,
    mesh: THREE.Mesh,
    team: 'blue' | 'red'
  ): THREE.MeshToonMaterial {
    const srcStd = rawMat as THREE.MeshStandardMaterial | null | undefined;
    const map = srcStd && 'map' in srcStd ? srcStd.map || null : null;
    if (map) {
      map.colorSpace = THREE.SRGBColorSpace;
      map.needsUpdate = true;
    }
    const hasVertexColors = Boolean(mesh.geometry?.attributes?.color);
    const isRed = team === 'red';
    const baseColorHex = 0xffffff;
    const baseEmissiveHex = isRed ? 0x991b1b : 0x1a3a08;
    const baseEmissiveIntensity = isRed ? 0.24 : 0.16;

    const mat = new THREE.MeshToonMaterial({
      color: baseColorHex,
      emissive: baseEmissiveHex,
      emissiveIntensity: baseEmissiveIntensity,
      gradientMap: this._getRoyalKnightToonGradient(),
      map,
      vertexColors: hasVertexColors,
      side: THREE.DoubleSide,
      transparent: false,
      depthWrite: true,
      alphaTest: 0,
      opacity: 1
    });
    mat.visible = true;
    mat.userData = {
      baseColorHex,
      baseEmissiveHex,
      baseEmissiveIntensity
    };
    mat.needsUpdate = true;
    return mat;
  }

  public preloadSpinyChestnut(url = 'assets/personajes/espinas_opt.glb'): Promise<boolean> {
    if (this.spinyChestnutLoadPromise) return this.spinyChestnutLoadPromise;
    this.spinyChestnutLoadPromise = new Promise<boolean>((resolve) => {
      const candidateUrls = Array.from(
        new Set([
          url,
          'assets/personajes/espinas_opt.glb',
          new URL('../assets/personajes/espinas_opt.glb', import.meta.url).href,
          'assets/personajes/espinas.glb',
          'assets/espinas_opt.glb',
          'assets/espinas.glb'
        ])
      );

      const loadAttempt = (idx: number) => {
        const targetUrl = candidateUrls[idx];
        const loader = new GLTFLoader();
        loader.load(
          targetUrl,
          (gltf) => {
            try {
              const root = gltf.scene;
              root.updateMatrixWorld(true);

              root.traverse((obj) => {
                const mesh = obj as THREE.Mesh;
                const skinned = obj as THREE.SkinnedMesh;
                if (mesh.isMesh || skinned.isSkinnedMesh) {
                  mesh.visible = true;
                  mesh.frustumCulled = false;

                  if (Array.isArray(mesh.material)) {
                    mesh.material = mesh.material.map((m) =>
                      this._toSpinyChestnutMaterial(m, mesh, 'blue')
                    );
                  } else if (mesh.material) {
                    mesh.material = this._toSpinyChestnutMaterial(mesh.material, mesh, 'blue');
                  }
                }
              });

              const bounds = new THREE.Box3().setFromObject(root);
              const size = new THREE.Vector3();
              const center = new THREE.Vector3();
              bounds.getSize(size);
              bounds.getCenter(center);

              const height = Math.max(0.001, size.y);
              this.spinyChestnutRawHeight = height;
              this.spinyChestnutNorm = {
                scale: SPINY_CHESTNUT_SCALE_FACTOR / height,
                offsetX: -center.x || 0,
                offsetY: -bounds.min.y || 0,
                offsetZ: -center.z || 0
              };

              const rawClips = gltf.animations || [];
              const strippedClips = rawClips.map((c) =>
                stripRootMotionPositionTracks(c, (clip) => clip.clone())
              );
              const selected = selectSpinyChestnutClips(strippedClips);
              this.spinyChestnutRunClip = selected.run;
              this.spinyChestnutIdleClip = selected.idle;
              this.spinyChestnutTemplate = root;

              const portrait = this._renderSpinyChestnutCardPortrait();
              if (portrait) {
                this.spinyChestnutPortraitDataUrl = portrait;
                for (const cb of this.spinyChestnutPortraitListeners) {
                  try {
                    cb(portrait);
                  } catch {
                    // Ignore listener errors
                  }
                }
                window.dispatchEvent(
                  new CustomEvent('spiny-chestnut-portrait-ready', { detail: portrait })
                );
              }
              resolve(true);
            } catch (err) {
              console.error('[CastanoEspinoso3D] Failed to process espinas_opt.glb:', err);
              resolve(false);
            }
          },
          undefined,
          (err) => {
            console.error(`[CastanoEspinoso3D] Failed to load espinas_opt.glb from "${targetUrl}":`, err);
            if (idx + 1 < candidateUrls.length) {
              loadAttempt(idx + 1);
              return;
            }
            resolve(false);
          }
        );
      };
      loadAttempt(0);
    });
    return this.spinyChestnutLoadPromise;
  }

  public getSpinyChestnutPortraitUrl(): string | null {
    return this.spinyChestnutPortraitDataUrl;
  }

  public onSpinyChestnutPortraitReady(cb: (url: string) => void): void {
    this.spinyChestnutPortraitListeners.push(cb);
    if (this.spinyChestnutPortraitDataUrl) {
      cb(this.spinyChestnutPortraitDataUrl);
    }
  }

  public preloadBallista(
    fireUrl = 'assets/personajes/Ballista_Fire.glb',
    boltUrl = 'assets/personajes/Ballista_Bolt.glb'
  ): Promise<boolean> {
    this.preloadBallistaBolt(boltUrl);
    if (this.ballistaLoadPromise) return this.ballistaLoadPromise;
    this.ballistaLoadPromise = new Promise<boolean>((resolve) => {
      const candidateUrls = Array.from(
        new Set([
          fireUrl,
          'assets/personajes/Ballista_Fire.glb',
          new URL('../assets/personajes/Ballista_Fire.glb', import.meta.url).href,
          'assets/Ballista_Fire.glb'
        ])
      );

      const loadAttempt = (idx: number) => {
        const targetUrl = candidateUrls[idx];
        const loader = new GLTFLoader();
        loader.load(
          targetUrl,
          (gltf) => {
            try {
              const root = gltf.scene;
              root.updateMatrixWorld(true);

              root.traverse((obj) => {
                const mesh = obj as THREE.Mesh;
                const skinned = obj as THREE.SkinnedMesh;
                if (mesh.isMesh || skinned.isSkinnedMesh) {
                  mesh.visible = true;
                  mesh.frustumCulled = false;
                  const meshMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                  for (const rawMat of meshMats) {
                    const stdMat = rawMat as THREE.MeshStandardMaterial | null;
                    if (!stdMat) continue;
                    if (stdMat.map) {
                      stdMat.map.colorSpace = THREE.SRGBColorSpace;
                      stdMat.map.needsUpdate = true;
                    }
                    stdMat.needsUpdate = true;
                  }
                }
              });

              const fireClip = selectBallistaClip(gltf.animations || []);
              this.ballistaFireClip = fireClip ? fireClip.clone() : null;

              const probe = SkeletonUtils.clone(root);
              let probeMixer: THREE.AnimationMixer | null = null;
              if (this.ballistaFireClip) {
                probeMixer = new THREE.AnimationMixer(probe);
                const act = probeMixer.clipAction(this.ballistaFireClip);
                act.play();
                probeMixer.update(0);
              }
              probe.updateMatrixWorld(true);
              const box = new THREE.Box3().setFromObject(probe);
              if (probeMixer) {
                probeMixer.stopAllAction();
                probeMixer.uncacheRoot(probe);
              }

              const size = new THREE.Vector3(2.02, 1.56, 2.02);
              const center = new THREE.Vector3(0, 0.78, 0);
              let minY = 0;
              if (!box.isEmpty()) {
                box.getSize(size);
                box.getCenter(center);
                minY = box.min.y;
              } else {
                const restBox = new THREE.Box3().setFromObject(root);
                if (!restBox.isEmpty()) {
                  restBox.getSize(size);
                  restBox.getCenter(center);
                  minY = restBox.min.y;
                }
              }

              this.ballistaRawHeight = Math.max(0.001, size.y);
              this.ballistaNorm = computeBallistaNormalization(minY, size.y, center.x, center.z);
              this.ballistaTemplate = root;

              const portrait = this._renderBallistaCardPortrait();
              if (portrait) {
                this.ballistaPortraitDataUrl = portrait;
                for (const cb of this.ballistaPortraitListeners) {
                  try {
                    cb(portrait);
                  } catch {
                    // Ignore listener errors
                  }
                }
                window.dispatchEvent(new CustomEvent('ballista-portrait-ready', { detail: portrait }));
              }
              resolve(true);
            } catch (err) {
              console.error('[Ballesta3D] Failed to process Ballista_Fire.glb:', err);
              resolve(false);
            }
          },
          undefined,
          (err) => {
            console.warn(`[Ballesta3D] Failed to load Ballista_Fire.glb from "${targetUrl}":`, err);
            if (idx + 1 < candidateUrls.length) {
              loadAttempt(idx + 1);
              return;
            }
            resolve(false);
          }
        );
      };
      loadAttempt(0);
    });
    return this.ballistaLoadPromise;
  }

  public preloadBallistaBolt(url = 'assets/personajes/Ballista_Bolt.glb'): Promise<boolean> {
    if (this.ballistaBoltLoadPromise) return this.ballistaBoltLoadPromise;
    this.ballistaBoltLoadPromise = new Promise<boolean>((resolve) => {
      const candidateUrls = Array.from(
        new Set([
          url,
          'assets/personajes/Ballista_Bolt.glb',
          new URL('../assets/personajes/Ballista_Bolt.glb', import.meta.url).href,
          'assets/Ballista_Bolt.glb'
        ])
      );

      const loadAttempt = (idx: number) => {
        const targetUrl = candidateUrls[idx];
        const loader = new GLTFLoader();
        loader.load(
          targetUrl,
          (gltf) => {
            try {
              const root = gltf.scene;
              root.updateMatrixWorld(true);
              root.traverse((obj) => {
                const mesh = obj as THREE.Mesh;
                if (mesh.isMesh) {
                  mesh.visible = true;
                  mesh.frustumCulled = false;
                }
              });
              const box = new THREE.Box3().setFromObject(root);
              if (!box.isEmpty()) {
                const size = new THREE.Vector3();
                box.getSize(size);
                box.getCenter(this.ballistaBoltCenter);
                this.ballistaBoltRawLength = Math.max(0.2, size.z, size.x);
              }
              this.ballistaBoltTemplate = root;
              resolve(true);
            } catch (err) {
              console.warn('[Ballesta3D] Failed to process Ballista_Bolt.glb:', err);
              resolve(false);
            }
          },
          undefined,
          (err) => {
            console.warn(`[Ballesta3D] Failed to load Ballista_Bolt.glb from "${targetUrl}":`, err);
            if (idx + 1 < candidateUrls.length) {
              loadAttempt(idx + 1);
              return;
            }
            resolve(false);
          }
        );
      };
      loadAttempt(0);
    });
    return this.ballistaBoltLoadPromise;
  }

  public getBallistaPortraitUrl(): string | null {
    return this.ballistaPortraitDataUrl;
  }

  public onBallistaPortraitReady(cb: (url: string) => void): void {
    this.ballistaPortraitListeners.push(cb);
    if (this.ballistaPortraitDataUrl) {
      cb(this.ballistaPortraitDataUrl);
    }
  }

  public isBallistaReady(): boolean {
    return this.ballistaTemplate !== null;
  }

  public isModelReady(kind: ModelKind = 'fbx'): boolean {
    if (isKayKitModelKind(kind)) {
      const tKey = resolveKayKitTemplateKey(kind);
      return tKey ? Boolean(this.kaykitTemplates[tKey]) : false;
    }
    if (kind === 'ballista') return this.ballistaTemplate !== null;
    if (kind === 'spiny_chestnut') return this.spinyChestnutTemplate !== null;
    if (kind === 'magma_colossus') return this.magmaColossusTemplate !== null;
    if (kind === 'volcanic_titan') return this.volcanicTitanTemplate !== null;
    if (kind === 'baby_dragon') return this.babyDragonTemplate !== null;
    if (kind === 'classic_skeleton') return this.classicSkeletonTemplate !== null;
    if (kind === 'stone_golem') return this.stoneGolemTemplate !== null;
    if (kind === 'royal_knight') return this.royalKnightTemplate !== null;
    if (kind === 'fungus') return this.fungusTemplate !== null;
    if (kind === 'zombie') return this.zombieTemplate !== null;
    return kind === 'runic' ? this.runicTemplate !== null : this.fbxTemplate !== null;
  }

  public isRunicReady(): boolean {
    return this.runicTemplate !== null;
  }

  public isZombieReady(): boolean {
    return this.zombieTemplate !== null;
  }

  public isClassicSkeletonReady(): boolean {
    return this.classicSkeletonTemplate !== null;
  }

  public isStoneGolemReady(): boolean {
    return this.stoneGolemTemplate !== null;
  }

  public isRoyalKnightReady(): boolean {
    return this.royalKnightTemplate !== null;
  }

  public isVolcanicTitanReady(): boolean {
    return this.volcanicTitanTemplate !== null;
  }

  public isSpinyChestnutReady(): boolean {
    return this.spinyChestnutTemplate !== null;
  }

  public isFungusReady(): boolean {
    return this.fungusTemplate !== null;
  }

  public isBabyDragonReady(): boolean {
    return this.babyDragonTemplate !== null;
  }

  public attachCanvas(canvas: HTMLCanvasElement | null): boolean {
    if (!canvas) return false;
    if (this.canvas === canvas && this.renderer) return true;
    this.canvas = canvas;

    try {
      const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
        premultipliedAlpha: true
      });
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = !this.isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const scene = new THREE.Scene();

      // Subtle RoomEnvironment IBL for realistic mineral facets
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      this.pmremRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = this.pmremRT.texture;
      scene.environmentIntensity = 0.34;
      roomEnv.dispose();
      pmrem.dispose();

      // Strong upper-left DirectionalLight casting real shadows onto the arena ground plane
      const hemi = new THREE.HemisphereLight(0xddeeff, 0x222222, 1.05);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xffffff, 2.55);
      keyLight.position.set(-160, 480, 140);
      keyLight.target.position.set(180, 0, 320);
      scene.add(keyLight);
      scene.add(keyLight.target);

      if (!this.isSoftwareGl) {
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.camera.near = 60;
        keyLight.shadow.camera.far = 1250;
        keyLight.shadow.camera.left = -240;
        keyLight.shadow.camera.right = 240;
        keyLight.shadow.camera.top = 380;
        keyLight.shadow.camera.bottom = -380;
        keyLight.shadow.bias = -0.0005;
        keyLight.shadow.normalBias = 0.02;

        // Transparent ground shadow receiver plane at y = 0.1 so directional shadows project cleanly onto the 2D arena turf
        const shadowPlaneGeo = new THREE.PlaneGeometry(520, 780);
        const shadowPlaneMat = new THREE.ShadowMaterial({
          color: 0x090d16,
          opacity: 0.34,
          depthWrite: false
        });
        const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
        shadowPlane.rotation.x = -Math.PI / 2;
        shadowPlane.position.set(180, 0.1, 320);
        shadowPlane.receiveShadow = true;
        shadowPlane.renderOrder = -2;
        scene.add(shadowPlane);
      }

      // Crisp cool rim light from back-right to outline faceted rock shoulders
      const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
      rimLight.position.set(420, 240, -180);
      scene.add(rimLight);

      const camera = new THREE.OrthographicCamera(-180, 180, 320, -320, 1, 2600);
      camera.up.set(0, 1, 0);

      // Single pooled InstancedMesh sharing 1 BufferGeometry + 1 additive Material for all zombie 3-claw slashes
      const clawInstanced = new THREE.InstancedMesh(this.zombieClawGeo, this.zombieClawMat, MAX_ZOMBIE_CLAW_FX);
      clawInstanced.frustumCulled = false;
      clawInstanced.renderOrder = 8;
      for (let i = 0; i < MAX_ZOMBIE_CLAW_FX; i++) {
        clawInstanced.setMatrixAt(i, _zeroMat);
        clawInstanced.setColorAt(i, _fxColor.setHex(0x000000));
      }
      clawInstanced.instanceMatrix.needsUpdate = true;
      if (clawInstanced.instanceColor) clawInstanced.instanceColor.needsUpdate = true;
      scene.add(clawInstanced);
      this.zombieClawInstanced = clawInstanced;

      // Pooled InstancedMesh for troop deploy dust spheres (shared SphereGeometry, 60 FPS)
      const dustInstanced = new THREE.InstancedMesh(this.juiceSphereGeo, this.juiceDustMat, MAX_JUICE_DUST);
      dustInstanced.frustumCulled = false;
      dustInstanced.renderOrder = 7;
      for (let i = 0; i < MAX_JUICE_DUST; i++) {
        dustInstanced.setMatrixAt(i, _zeroMat);
        dustInstanced.setColorAt(i, DUST_COLOR_A);
      }
      dustInstanced.instanceMatrix.needsUpdate = true;
      if (dustInstanced.instanceColor) dustInstanced.instanceColor.needsUpdate = true;
      scene.add(dustInstanced);
      this.juiceDustInstanced = dustInstanced;

      // Pooled InstancedMesh for death elixir drops (#e040fb, shared SphereGeometry, 60 FPS)
      const elixirInstanced = new THREE.InstancedMesh(this.juiceSphereGeo, this.juiceElixirMat, MAX_JUICE_ELIXIR);
      elixirInstanced.frustumCulled = false;
      elixirInstanced.renderOrder = 15;
      for (let i = 0; i < MAX_JUICE_ELIXIR; i++) {
        elixirInstanced.setMatrixAt(i, _zeroMat);
        elixirInstanced.setColorAt(i, ELIXIR_DROP_COLOR_A);
      }
      elixirInstanced.instanceMatrix.needsUpdate = true;
      if (elixirInstanced.instanceColor) elixirInstanced.instanceColor.needsUpdate = true;
      scene.add(elixirInstanced);
      this.juiceElixirInstanced = elixirInstanced;

      // Pre-allocated ground shockwave/dust ring meshes (shared RingGeometry, zero runtime GC)
      for (let i = 0; i < MAX_JUICE_RINGS; i++) {
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false
        });
        const ringMesh = new THREE.Mesh(this.juiceRingGeo, ringMat);
        ringMesh.rotation.x = -Math.PI / 2;
        ringMesh.visible = false;
        ringMesh.frustumCulled = false;
        ringMesh.renderOrder = 6;
        scene.add(ringMesh);
        this.juiceRingPool[i].mesh = ringMesh;
        this.juiceRingPool[i].mat = ringMat;
        this.juiceRingPool[i].active = false;
      }

      // Pooled InstancedMesh for Stone Golem falling pebbles/gravel (shared DodecahedronGeometry, zero runtime GC)
      const gravelInstanced = new THREE.InstancedMesh(this.stoneGravelGeo, this.stoneGravelMat, MAX_STONE_GRAVEL);
      gravelInstanced.frustumCulled = false;
      gravelInstanced.renderOrder = 11;
      for (let i = 0; i < MAX_STONE_GRAVEL; i++) {
        gravelInstanced.setMatrixAt(i, _zeroMat);
        gravelInstanced.setColorAt(i, STONE_GRAVEL_COLORS[i % STONE_GRAVEL_COLORS.length]);
      }
      gravelInstanced.instanceMatrix.needsUpdate = true;
      if (gravelInstanced.instanceColor) gravelInstanced.instanceColor.needsUpdate = true;
      scene.add(gravelInstanced);
      this.stoneGravelInstanced = gravelInstanced;

      const stoneDustInstanced = new THREE.InstancedMesh(this.juiceSphereGeo, this.stoneDustMat, MAX_STONE_DUST_MOTES);
      stoneDustInstanced.frustumCulled = false;
      stoneDustInstanced.renderOrder = 11;
      for (let i = 0; i < MAX_STONE_DUST_MOTES; i++) {
        stoneDustInstanced.setMatrixAt(i, _zeroMat);
        stoneDustInstanced.setColorAt(i, STONE_DUST_MOTE_COLORS[i % STONE_DUST_MOTE_COLORS.length]);
      }
      stoneDustInstanced.instanceMatrix.needsUpdate = true;
      if (stoneDustInstanced.instanceColor) stoneDustInstanced.instanceColor.needsUpdate = true;
      scene.add(stoneDustInstanced);
      this.stoneDustInstanced = stoneDustInstanced;

      const spikeInstanced = new THREE.InstancedMesh(this.chestnutSpikeGeo, this.chestnutSpikeMat, MAX_CHESTNUT_SPIKES);
      spikeInstanced.frustumCulled = false;
      spikeInstanced.renderOrder = 15;
      for (let i = 0; i < MAX_CHESTNUT_SPIKES; i++) {
        spikeInstanced.setMatrixAt(i, _zeroMat);
        spikeInstanced.setColorAt(i, CHESTNUT_SPIKE_COLORS[i % CHESTNUT_SPIKE_COLORS.length]);
      }
      spikeInstanced.instanceMatrix.needsUpdate = true;
      if (spikeInstanced.instanceColor) spikeInstanced.instanceColor.needsUpdate = true;
      scene.add(spikeInstanced);
      this.chestnutSpikeInstanced = spikeInstanced;

      this.renderer = renderer;
      this.scene = scene;
      this.camera = camera;
      return true;
    } catch (err) {
      console.warn('[Golem3D] WebGL initialization failed:', err);
      this.renderer = null;
      return false;
    }
  }

  public resize(cssW: number, cssH: number): void {
    if (!this.renderer) return;
    const w = Math.max(1, Math.round(cssW));
    const h = Math.max(1, Math.round(cssH));
    if (w === this.lastCssW && h === this.lastCssH) return;
    this.lastCssW = w;
    this.lastCssH = h;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
  }

  public clearAll(): void {
    if (this.scene) {
      for (const entry of this.activeUnits.values()) {
        this._cleanupUnit(entry);
      }
      for (const dying of this.dyingUnits) {
        this._cleanupDying(dying);
      }
      for (const occ of this.towerOccluders.values()) {
        this.scene.remove(occ.mesh);
        occ.material.dispose();
      }
      for (const orb of this.activeArcaneOrbs.values()) {
        this.scene.remove(orb.group);
        (orb.core.material as THREE.Material).dispose();
        (orb.inner.material as THREE.Material).dispose();
        (orb.outer.material as THREE.Material).dispose();
      }
      for (const bolt of this.activeCrossbowBolts.values()) {
        this.scene.remove(bolt.group);
        (bolt.shaft.material as THREE.Material).dispose();
        (bolt.tip.material as THREE.Material).dispose();
        (bolt.glow.material as THREE.Material).dispose();
        (bolt.fletchA.material as THREE.Material).dispose();
      }
      for (const fb of this.activeDragonFireballs.values()) {
        this.scene.remove(fb.group);
        (fb.core.material as THREE.Material).dispose();
        (fb.inner.material as THREE.Material).dispose();
        (fb.outer.material as THREE.Material).dispose();
      }
      for (const bb of this.activeBallistaBolts.values()) {
        this.scene.remove(bb.group);
        for (const m of bb.materials) m.dispose();
        bb.streakMat.dispose();
      }
      for (const pt of this.arcaneParticles) {
        this.scene.remove(pt.mesh);
        pt.mat.dispose();
      }
      for (const vp of this.volcanicParticles) {
        this.scene.remove(vp.mesh);
        vp.mat.dispose();
      }
      for (const b of this.arcaneImpactBursts) {
        this.scene.remove(b.ring);
        this.scene.remove(b.flash);
        b.ringMat.dispose();
        b.flashMat.dispose();
      }
      for (const z of this.activeSpellZones.values()) {
        this.scene.remove(z.group);
        z.ringMat.dispose();
        z.discMat.dispose();
        for (const cr of z.crystals) cr.mat.dispose();
      }
      for (const lb of this.activeLightningBolts) {
        this.scene.remove(lb.group);
        for (const m of lb.materials) m.dispose();
        for (const g of lb.geometries) g.dispose();
      }
    }
    this.activeUnits.clear();
    this.dyingUnits = [];
    this.towerOccluders.clear();
    this.activeArcaneOrbs.clear();
    this.activeCrossbowBolts.clear();
    this.activeDragonFireballs.clear();
    this.activeBallistaBolts.clear();
    this.recentWeaponOrigins.clear();
    this.arcaneParticles = [];
    this.volcanicParticles = [];
    this.arcaneImpactBursts = [];
    this.activeSpellZones.clear();
    this.activeLightningBolts = [];
    for (let i = 0; i < this.zombieClawPool.length; i++) {
      this.zombieClawPool[i].active = false;
      if (this.zombieClawInstanced) {
        this.zombieClawInstanced.setMatrixAt(i, _zeroMat);
      }
    }
    if (this.zombieClawInstanced) {
      this.zombieClawInstanced.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < this.stoneGravelPool.length; i++) {
      this.stoneGravelPool[i].active = false;
      if (this.stoneGravelInstanced) {
        this.stoneGravelInstanced.setMatrixAt(i, _zeroMat);
      }
    }
    if (this.stoneGravelInstanced) {
      this.stoneGravelInstanced.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < this.stoneDustPool.length; i++) {
      this.stoneDustPool[i].active = false;
      if (this.stoneDustInstanced) {
        this.stoneDustInstanced.setMatrixAt(i, _zeroMat);
      }
    }
    if (this.stoneDustInstanced) {
      this.stoneDustInstanced.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < this.chestnutSpikePool.length; i++) {
      this.chestnutSpikePool[i].active = false;
      if (this.chestnutSpikeInstanced) {
        this.chestnutSpikeInstanced.setMatrixAt(i, _zeroMat);
      }
    }
    if (this.chestnutSpikeInstanced) {
      this.chestnutSpikeInstanced.instanceMatrix.needsUpdate = true;
    }
    if (this.renderer) {
      this.renderer.clear();
    }
    this.hadRendered3D = false;
  }

  public triggerLightningStrike(x: number, y: number, isTower = false): void {
    if (!this.scene) return;
    const hitY = (isTower ? 22 : 8) * TAN_PITCH;
    const topY = hitY + 260 * TAN_PITCH;
    const segments = 6;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const py = THREE.MathUtils.lerp(topY, hitY, t);
      const jitterScale = i === 0 || i === segments ? 0 : 12 * (1 - t * 0.35);
      const px = x + (i === 0 || i === segments ? 0 : (Math.random() - 0.5) * 2 * jitterScale);
      const pz = y + (i === 0 || i === segments ? 0 : (Math.random() - 0.5) * jitterScale);
      pts.push(new THREE.Vector3(px, py, pz));
    }

    const group = new THREE.Group();
    const materials: THREE.Material[] = [];
    const geometries: THREE.BufferGeometry[] = [];

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segVec = new THREE.Vector3().subVectors(b, a);
      const segLen = Math.max(0.1, segVec.length());
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);

      const outerGeo = new THREE.CylinderGeometry(2.1, 1.5, segLen, 5);
      const outerMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const outerMesh = new THREE.Mesh(outerGeo, outerMat);
      outerMesh.position.copy(mid);
      outerMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), segVec.clone().normalize());
      outerMesh.renderOrder = 16;
      group.add(outerMesh);
      geometries.push(outerGeo);
      materials.push(outerMat);

      const coreGeo = new THREE.CylinderGeometry(0.85, 0.65, segLen, 5);
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.98,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      coreMesh.position.copy(mid);
      coreMesh.quaternion.copy(outerMesh.quaternion);
      coreMesh.renderOrder = 17;
      group.add(coreMesh);
      geometries.push(coreGeo);
      materials.push(coreMat);
    }

    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const flash = new THREE.Mesh(this.arcaneCoreGeo, flashMat);
    flash.position.set(x, hitY, y);
    flash.scale.setScalar(11);
    flash.renderOrder = 16;
    group.add(flash);
    materials.push(flashMat);

    this.scene.add(group);
    this.activeLightningBolts.push({
      group,
      materials,
      geometries,
      elapsed: 0,
      duration: 0.28
    });

    for (let i = 0; i < 10; i++) {
      if (this.arcaneParticles.length >= 160) break;
      const ang = (Math.PI * 2 * i) / 10 + (Math.random() - 0.5) * 0.4;
      const spd = 28 + Math.random() * 44;
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffffff : 0x7dd3fc,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this.arcaneCoreGeo, mat);
      const s = 0.9 + Math.random() * 0.9;
      mesh.position.set(x, hitY, y);
      mesh.scale.setScalar(s);
      mesh.renderOrder = 16;
      this.scene.add(mesh);
      this.arcaneParticles.push({
        mesh,
        mat,
        vx: Math.cos(ang) * spd,
        vy: 14 + Math.random() * 26,
        vz: Math.sin(ang) * spd,
        life: 0.22 + Math.random() * 0.10,
        maxLife: 0.32,
        baseScale: s
      });
    }
  }

  public triggerArcaneImpact(
    x: number,
    y: number,
    team: 'blue' | 'red',
    targetIsAir: boolean = false
  ): void {
    if (!this.scene) return;
    const baseY3d = (targetIsAir ? 26 : 10) * TAN_PITCH;

    const ringMat = new THREE.MeshBasicMaterial({
      color: team === 'blue' ? 0xe879f9 : 0xf43f5e,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(this.arcaneRingGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, Math.max(1.5, baseY3d * 0.35), y);
    ring.renderOrder = 14;
    this.scene.add(ring);

    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xf5d0fe,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const flash = new THREE.Mesh(this.arcaneCoreGeo, flashMat);
    flash.position.set(x, baseY3d, y);
    flash.renderOrder = 15;
    this.scene.add(flash);

    this.arcaneImpactBursts.push({
      ring,
      ringMat,
      flash,
      flashMat,
      elapsed: 0,
      duration: 0.34,
      baseScale: ARCANE_IMPACT_BASE_SCALE
    });

    const palette =
      team === 'blue'
        ? [0xe879f9, 0xa855f7, 0xd946ef, 0xf5d0fe]
        : [0xf472b6, 0xd946ef, 0xa855f7, 0xfecdd3];

    for (let i = 0; i < 14; i++) {
      if (this.arcaneParticles.length >= 140) break;
      const ang = (Math.PI * 2 * i) / 14 + (Math.random() - 0.5) * 0.35;
      const spd = 22 + Math.random() * 34;
      const mat = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length],
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this.arcaneCoreGeo, mat);
      const s = 1.12 + Math.random() * 1.26;
      mesh.position.set(x, baseY3d, y);
      mesh.scale.setScalar(s);
      mesh.renderOrder = 15;
      this.scene.add(mesh);
      this.arcaneParticles.push({
        mesh,
        mat,
        vx: Math.cos(ang) * spd,
        vy: 10 + Math.random() * 24,
        vz: Math.sin(ang) * spd,
        life: 0.28 + Math.random() * 0.14,
        maxLife: 0.42,
        baseScale: s
      });
    }
  }

  public triggerBoltImpact(
    x: number,
    y: number,
    _team: 'blue' | 'red',
    targetIsAir: boolean = false
  ): void {
    if (!this.scene) return;
    const baseY3d = (targetIsAir ? 26 : 9.5) * TAN_PITCH;
    const palette = [0xffffff, 0xfef08a, 0xfde68a];
    for (let i = 0; i < 6; i++) {
      if (this.arcaneParticles.length >= 140) break;
      const ang = (Math.PI * 2 * i) / 6 + (Math.random() - 0.5) * 0.45;
      const spd = 16 + Math.random() * 26;
      const mat = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length],
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this.arcaneCoreGeo, mat);
      const s = 0.65 + Math.random() * 0.55;
      mesh.position.set(x, baseY3d, y);
      mesh.scale.setScalar(s);
      mesh.renderOrder = 15;
      this.scene.add(mesh);
      this.arcaneParticles.push({
        mesh,
        mat,
        vx: Math.cos(ang) * spd,
        vy: 8 + Math.random() * 16,
        vz: Math.sin(ang) * spd,
        life: 0.16 + Math.random() * 0.08,
        maxLife: 0.24,
        baseScale: s
      });
    }
  }

  private _spawnArcaneTrailParticle(
    x: number,
    y3d: number,
    z: number,
    team: 'blue' | 'red',
    scale: number
  ): void {
    if (!this.scene || this.arcaneParticles.length >= 140) return;
    const col =
      Math.random() < 0.5
        ? (team === 'blue' ? 0xd946ef : 0xf43f5e)
        : 0xa855f7;
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(this.arcaneCoreGeo, mat);
    mesh.position.set(
      x + (Math.random() - 0.5) * 2.4,
      y3d + (Math.random() - 0.5) * 2.4,
      z + (Math.random() - 0.5) * 2.4
    );
    const s = scale * (0.45 + Math.random() * 0.45);
    mesh.scale.setScalar(s);
    mesh.renderOrder = 14;
    this.scene.add(mesh);
    this.arcaneParticles.push({
      mesh,
      mat,
      vx: (Math.random() - 0.5) * 8,
      vy: 5 + Math.random() * 10,
      vz: (Math.random() - 0.5) * 8,
      life: 0.20 + Math.random() * 0.10,
      maxLife: 0.30,
      baseScale: s
    });
  }

  public triggerFireballImpact(
    x: number,
    y: number,
    _team: 'blue' | 'red',
    targetIsAir: boolean = false
  ): void {
    if (!this.scene) return;
    const baseY3d = (targetIsAir ? 36 : 11) * TAN_PITCH;

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(this.arcaneRingGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, Math.max(2.0, baseY3d * 0.4), y);
    ring.renderOrder = 15;
    this.scene.add(ring);

    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xfef3c7,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const flash = new THREE.Mesh(this.arcaneCoreGeo, flashMat);
    flash.position.set(x, baseY3d, y);
    flash.renderOrder = 16;
    this.scene.add(flash);

    this.arcaneImpactBursts.push({
      ring,
      ringMat,
      flash,
      flashMat,
      elapsed: 0,
      duration: 0.36,
      baseScale: DRAGON_FIRE_IMPACT_BASE_SCALE
    });

    const plasmaPalette = [0xfef3c7, 0xf97316, 0xc026d3, 0xa855f7, 0xfb923c];
    for (let i = 0; i < 16; i++) {
      if (this.arcaneParticles.length >= 160) break;
      const ang = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.35;
      const spd = 24 + Math.random() * 40;
      const mat = new THREE.MeshBasicMaterial({
        color: plasmaPalette[i % plasmaPalette.length],
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this.arcaneCoreGeo, mat);
      const s = 1.25 + Math.random() * 1.45;
      mesh.position.set(x, baseY3d, y);
      mesh.scale.setScalar(s);
      mesh.renderOrder = 16;
      this.scene.add(mesh);
      this.arcaneParticles.push({
        mesh,
        mat,
        vx: Math.cos(ang) * spd,
        vy: 14 + Math.random() * 28,
        vz: Math.sin(ang) * spd,
        life: 0.30 + Math.random() * 0.16,
        maxLife: 0.46,
        baseScale: s
      });
    }
  }

  private _spawnDragonFireTrailParticle(
    x: number,
    y3d: number,
    z: number,
    scale: number
  ): void {
    if (!this.scene || this.arcaneParticles.length >= 160) return;
    const col = Math.random() < 0.35 ? 0xfef3c7 : Math.random() < 0.65 ? 0xf97316 : 0xa855f7;
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(this.arcaneCoreGeo, mat);
    mesh.position.set(
      x + (Math.random() - 0.5) * 2.6,
      y3d + (Math.random() - 0.5) * 2.2,
      z + (Math.random() - 0.5) * 2.6
    );
    const s = scale * (0.48 + Math.random() * 0.42);
    mesh.scale.setScalar(s);
    mesh.renderOrder = 15;
    this.scene.add(mesh);
    this.arcaneParticles.push({
      mesh,
      mat,
      vx: (Math.random() - 0.5) * 10,
      vy: 6 + Math.random() * 12,
      vz: (Math.random() - 0.5) * 10,
      gravity: -8,
      life: 0.22 + Math.random() * 0.12,
      maxLife: 0.34,
      baseScale: s
    });
  }

  private _spawnBoltTrailParticle(
    x: number,
    y3d: number,
    z: number,
    scale: number
  ): void {
    if (!this.scene || this.arcaneParticles.length >= 140) return;
    const col = Math.random() < 0.55 ? 0xfef08a : 0xffffff;
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(this.arcaneCoreGeo, mat);
    mesh.position.set(
      x + (Math.random() - 0.5) * 1.2,
      y3d + (Math.random() - 0.5) * 1.2,
      z + (Math.random() - 0.5) * 1.2
    );
    const s = scale * (0.28 + Math.random() * 0.24);
    mesh.scale.setScalar(s);
    mesh.renderOrder = 14;
    this.scene.add(mesh);
    this.arcaneParticles.push({
      mesh,
      mat,
      vx: (Math.random() - 0.5) * 4,
      vy: 2 + Math.random() * 5,
      vz: (Math.random() - 0.5) * 4,
      life: 0.14 + Math.random() * 0.08,
      maxLife: 0.22,
      baseScale: s
    });
  }

  public triggerBallistaBoltImpact(
    x: number,
    y: number,
    _team: 'blue' | 'red',
    targetIsAir: boolean = false
  ): void {
    if (!this.scene) return;
    const baseY3d = (targetIsAir ? 26 : 10.5) * TAN_PITCH;
    const palette = [0xffffff, 0xfef9c3, 0xfde047];
    for (let i = 0; i < 5; i++) {
      if (this.arcaneParticles.length >= 150) break;
      const ang = (Math.PI * 2 * i) / 5 + (Math.random() - 0.5) * 0.5;
      const spd = 14 + Math.random() * 20;
      const mat = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length],
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this.arcaneCoreGeo, mat);
      const s = 0.45 + Math.random() * 0.35;
      mesh.position.set(x, baseY3d, y);
      mesh.scale.setScalar(s);
      mesh.renderOrder = 15;
      this.scene.add(mesh);
      this.arcaneParticles.push({
        mesh,
        mat,
        vx: Math.cos(ang) * spd,
        vy: 6 + Math.random() * 14,
        vz: Math.sin(ang) * spd,
        life: 0.11 + Math.random() * 0.06,
        maxLife: 0.17,
        baseScale: s
      });
    }
  }

  private _spawnBallistaBoltTrailParticle(
    x: number,
    y3d: number,
    z: number,
    scale: number
  ): void {
    if (!this.scene || this.arcaneParticles.length >= 150) return;
    const col = Math.random() < 0.72 ? 0xffffff : 0xe2e8f0;
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(this.arcaneCoreGeo, mat);
    mesh.position.set(
      x + (Math.random() - 0.5) * 0.8,
      y3d + (Math.random() - 0.5) * 0.8,
      z + (Math.random() - 0.5) * 0.8
    );
    const s = scale * (0.36 + Math.random() * 0.24);
    mesh.scale.setScalar(s);
    mesh.renderOrder = 14;
    this.scene.add(mesh);
    this.arcaneParticles.push({
      mesh,
      mat,
      vx: (Math.random() - 0.5) * 2.5,
      vy: 1 + Math.random() * 3,
      vz: (Math.random() - 0.5) * 2.5,
      life: 0.08 + Math.random() * 0.05,
      maxLife: 0.13,
      baseScale: s
    });
  }

  public triggerZombieSlash(
    x: number,
    y: number,
    angleRad: number,
    team: 'blue' | 'red',
    slapSide: number = 1,
    scaleMult: number = 1
  ): void {
    const slot = this.zombieClawPool[this.zombieClawCursor];
    this.zombieClawCursor = (this.zombieClawCursor + 1) % MAX_ZOMBIE_CLAW_FX;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    // Convert 2D arena angle atan2(dy, dx) into Three.js Y-up yaw facing +Z
    slot.yaw = Math.atan2(Math.cos(angleRad), Math.sin(angleRad));
    slot.slapSide = slapSide < 0 ? -1 : 1;
    slot.team = team;
    slot.scaleMult = scaleMult;
    slot.elapsed = 0;
    slot.duration = scaleMult > 1.1 ? 0.24 : 0.21;
  }

  public triggerDeath(
    unitId: number,
    x: number,
    y: number,
    team: 'blue' | 'red',
    isGolemite: boolean,
    arenaW = 360,
    modelKind: ModelKind = 'fbx'
  ): void {
    if (!this.scene) return;
    const existing = this.activeUnits.get(unitId);
    if (existing) {
      this.activeUnits.delete(unitId);
      if (existing.swipeTrailMesh) {
        existing.swipeTrailMesh.visible = false;
      }
      if (existing.magmaHpSprite) {
        existing.magmaHpSprite.visible = false;
      }
      const baseScale = existing.root.scale.y || (arenaW * 0.155 * TAN_PITCH * (isGolemite ? 0.45 : 1));
      this.dyingUnits.push({
        modelKind: existing.modelKind,
        root: existing.root,
        rig: existing.rig,
        model: existing.model,
        mixer: existing.mixer,
        materials: existing.materials,
        outlineMaterials: existing.outlineMaterials,
        swipeTrailMat: existing.swipeTrailMat,
        royalAuraMats: existing.royalAuraMats,
        volcanicShieldMat: existing.volcanicShieldMat,
        volcanicShieldWireMat: existing.volcanicShieldWireMat,
        magmaHpSprite: existing.magmaHpSprite,
        magmaHpTexture: existing.magmaHpTexture,
        uniformsList: existing.uniformsList,
        runicUniformsList: existing.runicUniformsList,
        baseTeamColor: existing.baseTeamColor,
        baseScale,
        elapsed: 0,
        duration: isGolemite ? 0.28 : 0.36
      });
      return;
    }

    const spawned =
      isKayKitModelKind(modelKind)
        ? this._createKayKitClone(modelKind, team)
        : modelKind === 'ballista'
          ? this._createBallistaClone(team)
          : modelKind === 'spiny_chestnut'
          ? this._createSpinyChestnutClone(team)
          : modelKind === 'magma_colossus'
            ? this._createMagmaColossusClone(team)
            : modelKind === 'volcanic_titan'
              ? this._createVolcanicTitanClone(team)
              : modelKind === 'baby_dragon'
                ? this._createBabyDragonClone(team)
                : modelKind === 'classic_skeleton'
                  ? this._createClassicSkeletonClone(team)
                  : modelKind === 'stone_golem'
                    ? this._createStoneGolemClone(team)
                    : modelKind === 'royal_knight'
                      ? this._createRoyalKnightClone(team)
                      : modelKind === 'fungus'
                        ? this._createFungusClone(team)
                        : modelKind === 'zombie'
                          ? this._createZombieClone(team)
                          : modelKind === 'runic'
                            ? this._createRunicClone(team, isGolemite)
                            : this._createUnitClone(team, isGolemite);
    if (!spawned) return;
    if (spawned.swipeTrailMesh) {
      spawned.swipeTrailMesh.visible = false;
    }
    if (spawned.magmaHpSprite) {
      spawned.magmaHpSprite.visible = false;
    }
    const isDragonKind = modelKind === 'baby_dragon';
    const baseScale =
      arenaW * 0.155 * TAN_PITCH * (isGolemite && modelKind !== 'zombie' && modelKind !== 'classic_skeleton' && modelKind !== 'stone_golem' && modelKind !== 'royal_knight' && modelKind !== 'volcanic_titan' && modelKind !== 'magma_colossus' && modelKind !== 'spiny_chestnut' && modelKind !== 'ballista' && !isKayKitModelKind(modelKind) && modelKind !== 'fungus' && !isDragonKind ? 0.45 : 1);
    spawned.root.position.set(
      x,
      isDragonKind
        ? BABY_DRAGON_FLIGHT_Y * baseScale
        : modelKind === 'volcanic_titan'
          ? VOLCANIC_TITAN_FLIGHT_Y * baseScale
          : 0,
      y
    );
    spawned.root.scale.setScalar(baseScale);
    this.scene.add(spawned.root);
    this.dyingUnits.push({
      modelKind: spawned.modelKind,
      root: spawned.root,
      rig: spawned.rig,
      model: spawned.model,
      mixer: spawned.mixer,
      materials: spawned.materials,
      outlineMaterials: spawned.outlineMaterials,
      swipeTrailMat: spawned.swipeTrailMat,
      royalAuraMats: spawned.royalAuraMats,
      volcanicShieldMat: spawned.volcanicShieldMat,
      volcanicShieldWireMat: spawned.volcanicShieldWireMat,
      magmaHpSprite: spawned.magmaHpSprite,
      magmaHpTexture: spawned.magmaHpTexture,
      uniformsList: spawned.uniformsList,
      runicUniformsList: spawned.runicUniformsList,
      baseTeamColor: spawned.baseTeamColor,
      baseScale,
      elapsed: 0,
      duration: modelKind === 'zombie' || modelKind === 'classic_skeleton' || modelKind === 'royal_knight' || isKayKitModelKind(modelKind) ? 0.22 : (isDragonKind || modelKind === 'volcanic_titan' || modelKind === 'magma_colossus' ? 0.30 : (isGolemite ? 0.28 : 0.36))
    });
  }

  public syncAndRender(payload: SyncRenderPayload): void {
    if (!this.renderer || !this.scene || !this.camera) return;
    const {
      view,
      arenaW,
      shakeX,
      shakeY,
      dt,
      time,
      towers,
      units,
      projectiles = [],
      zones = [],
      structureSprites
    } = payload;
    this.resize(view.cssW, view.cssH);

    const activeCount = units.length;
    const hasActiveClawFx = this.zombieClawPool.some((fx) => fx.active);
    const hasActiveJuiceFx =
      this.juiceDustPool.some((d) => d.active) ||
      this.juiceElixirPool.some((e) => e.active) ||
      this.juiceRingPool.some((r) => r.active) ||
      this.stoneGravelPool.some((g) => g.active) ||
      this.stoneDustPool.some((m) => m.active) ||
      this.chestnutSpikePool.some((s) => s.active);
    const hasActiveArcaneFx =
      projectiles.length > 0 ||
      zones.length > 0 ||
      this.activeSpellZones.size > 0 ||
      this.activeLightningBolts.length > 0 ||
      this.activeArcaneOrbs.size > 0 ||
      this.activeCrossbowBolts.size > 0 ||
      this.activeDragonFireballs.size > 0 ||
      this.activeBallistaBolts.size > 0 ||
      this.arcaneParticles.length > 0 ||
      this.volcanicParticles.length > 0 ||
      this.arcaneImpactBursts.length > 0;
    if (activeCount === 0 && this.dyingUnits.length === 0 && !hasActiveClawFx && !hasActiveJuiceFx && !hasActiveArcaneFx) {
      if (this.activeUnits.size > 0) {
        for (const entry of this.activeUnits.values()) {
          this._cleanupUnit(entry);
        }
        this.activeUnits.clear();
      }
      if (this.hadRendered3D) {
        this.renderer.clear();
        this.hadRendered3D = false;
      }
      return;
    }

    const hasAnyKayKit = Object.keys(this.kaykitTemplates).length > 0;
    if (!this.fbxTemplate && !this.runicTemplate && !this.zombieTemplate && !this.classicSkeletonTemplate && !this.stoneGolemTemplate && !this.royalKnightTemplate && !this.volcanicTitanTemplate && !this.magmaColossusTemplate && !this.spinyChestnutTemplate && !this.fungusTemplate && !this.skeletonGuardTemplate && !this.babyDragonTemplate && !hasAnyKayKit) return;

    // 1. Sync OrthographicCamera pixel-for-pixel with 2D arena cover transform + screenShake
    const { cssW, cssH, scaleX, scaleY, offsetX, offsetY } = view;
    const axMin = -offsetX / scaleX - shakeX;
    const axMax = (cssW - offsetX) / scaleX - shakeX;
    const ayMin = -offsetY / scaleY - shakeY;
    const ayMax = (cssH - offsetY) / scaleY - shakeY;

    const camTargetX = (axMin + axMax) * 0.5;
    const camTargetZ = (ayMin + ayMax) * 0.5;
    const halfW = (axMax - axMin) * 0.5;
    const halfH = (ayMax - ayMin) * 0.5 * SIN_PITCH;

    const cam = this.camera;
    cam.left = -halfW;
    cam.right = halfW;
    cam.top = halfH;
    cam.bottom = -halfH;
    cam.near = 1;
    cam.far = 2600;
    cam.position.set(camTargetX, CAM_DIST * SIN_PITCH, camTargetZ + CAM_DIST * COS_PITCH);
    cam.lookAt(camTargetX, 0, camTargetZ);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    const uScale = Math.min(scaleX, scaleY);
    const aspectCorrX = uScale / scaleX;
    const aspectCorrY = uScale / scaleY;

    // 2. Sync vertical depth-only tower occluder planes so 3D Golems walk cleanly behind/in front of towers
    this._syncTowerOccluders(towers, structureSprites, aspectCorrX, aspectCorrY);

    // 3. Sync living 3D Golems, Espectro Fúngico, Zombies, KayKit Skeletons, Caballero Real & Aerial Dragons
    const seenIds = new Set<number>();
    const fullGolemHeight3d = (arenaW * 0.155) * aspectCorrY * TAN_PITCH;

    for (const u of units) {
      seenIds.add(u.id);
      const kaykitKey = resolveKayKitTemplateKey(u.cardId);
      const kind: ModelKind =
        u.modelKind ||
        (kaykitKey
          ? kaykitKey
          : u.cardId === 'ballista'
            ? 'ballista'
            : u.cardId === 'spiny_chestnut'
            ? 'spiny_chestnut'
            : u.cardId === 'magma_colossus'
              ? 'magma_colossus'
              : u.cardId === 'volcanic_titan'
                ? 'volcanic_titan'
                : u.cardId === 'baby_dragon'
                  ? 'baby_dragon'
                  : u.cardId === 'fungus'
                    ? 'fungus'
                    : u.cardId === 'zombie'
                      ? 'zombie'
                      : u.cardId === 'stone_golem'
                        ? 'stone_golem'
                        : u.cardId === 'royal_knight'
                          ? 'royal_knight'
                          : u.cardId === 'skeletons'
                            ? 'classic_skeleton'
                            : u.cardId === 'golemrunic' || u.cardId === 'golemiterunic'
                              ? 'runic'
                              : 'fbx');

      let entry = this.activeUnits.get(u.id);
      if (!entry) {
        const created =
          isKayKitModelKind(kind)
            ? this._createKayKitClone(kind, u.team)
            : kind === 'ballista'
              ? this._createBallistaClone(u.team)
              : kind === 'spiny_chestnut'
              ? this._createSpinyChestnutClone(u.team)
              : kind === 'magma_colossus'
                ? this._createMagmaColossusClone(u.team)
                : kind === 'volcanic_titan'
                  ? this._createVolcanicTitanClone(u.team)
                  : kind === 'baby_dragon'
                    ? this._createBabyDragonClone(u.team)
                    : kind === 'classic_skeleton'
                      ? this._createClassicSkeletonClone(u.team)
                      : kind === 'stone_golem'
                        ? this._createStoneGolemClone(u.team)
                        : kind === 'royal_knight'
                          ? this._createRoyalKnightClone(u.team)
                          : kind === 'fungus'
                            ? this._createFungusClone(u.team)
                            : kind === 'zombie'
                              ? this._createZombieClone(u.team)
                              : kind === 'runic'
                                ? this._createRunicClone(u.team, u.isGolemite)
                                : this._createUnitClone(u.team, u.isGolemite);
        if (!created) continue;
        created.yaw = u.team === 'blue' ? Math.PI : 0;
        created.wasLanded = u.dropLanded;
        this.scene.add(created.root);
        this.activeUnits.set(u.id, created);
        entry = created;
      }

      if (u.dropLanded && !entry.wasLanded) {
        entry.wasLanded = true;
        entry.landedTimer = entry.modelKind === 'zombie' || entry.modelKind === 'classic_skeleton' || entry.modelKind === 'royal_knight' || entry.modelKind === 'spiny_chestnut' || entry.modelKind === 'ballista' || isKayKitModelKind(entry.modelKind) ? 0.14 : 0.20;
      }
      if (entry.landedTimer > 0) {
        entry.landedTimer = Math.max(0, entry.landedTimer - dt);
      }

      const entryIsDragon = entry.modelKind === 'baby_dragon';
      const unitHeight3d =
        fullGolemHeight3d *
        (u.isGolemite && entry.modelKind !== 'zombie' && entry.modelKind !== 'classic_skeleton' && entry.modelKind !== 'stone_golem' && entry.modelKind !== 'royal_knight' && entry.modelKind !== 'volcanic_titan' && entry.modelKind !== 'magma_colossus' && entry.modelKind !== 'spiny_chestnut' && entry.modelKind !== 'ballista' && entry.modelKind !== 'fungus' && !entryIsDragon && !isKayKitModelKind(entry.modelKind)
          ? 0.45
          : 1.0);
      const dropY3d = Math.max(0, -u.dropOffsetY) * aspectCorrY * TAN_PITCH;

      // Smooth yaw toward movement/target direction (frozen/dying units lock exact facing)
      const dirMag = Math.hypot(u.dx, u.dy);
      if (dirMag > 0.05 && !u.frozen && !u.isDying) {
        const targetYaw = Math.atan2(u.dx, u.dy);
        const deltaYaw = wrapAngleDelta(targetYaw - entry.yaw);
        const smoothRate = u.attackProgress >= 0 ? 14 : 9.5;
        entry.yaw = wrapAngleDelta(entry.yaw + deltaYaw * (1 - Math.exp(-smoothRate * dt)));
      }

      const isAttacking = u.attackProgress >= 0;
      let rigPitchX = 0;
      let rigYawY = 0;
      let rigRollZ = 0;
      let rigBobY = 0;
      let rigLungeZ = 0;
      let sx = 1;
      let sy = 1;
      let sz = 1;
      let glowBoost = 1.0;

      if (isKayKitModelKind(entry.modelKind)) {
        const res = this._updateKayKitUnitAnimation(entry, u, dt);
        rigPitchX = res.rigPitchX;
        rigYawY = res.rigYawY;
        rigRollZ = res.rigRollZ;
        rigBobY = res.rigBobY;
        rigLungeZ = res.rigLungeZ;
      } else if (entry.modelKind === 'ballista') {
        const res = this._updateBallistaUnitAnimation(entry, u, dt);
        rigPitchX = res.rigPitchX;
        rigYawY = res.rigYawY;
        rigRollZ = res.rigRollZ;
        rigBobY = res.rigBobY;
        rigLungeZ = res.rigLungeZ;
      } else if (entry.modelKind === 'spiny_chestnut') {
        const res = this._updateSpinyChestnutUnitAnimation(entry, u, dt, time);
        rigPitchX = res.rigPitchX;
        rigYawY = res.rigYawY;
        rigRollZ = res.rigRollZ;
        rigBobY = res.rigBobY;
        rigLungeZ = res.rigLungeZ;
      } else if (entry.modelKind === 'magma_colossus') {
        const res = this._updateMagmaColossusUnitAnimation(entry, u, dt);
        rigPitchX = res.rigPitchX;
        rigYawY = res.rigYawY;
        rigRollZ = res.rigRollZ;
        rigBobY = res.rigBobY;
        rigLungeZ = res.rigLungeZ;
        glowBoost = res.glowBoost;
        this._updateMagmaColossusHpBar(
          entry,
          u.hp ?? 1,
          u.maxHp ?? 1,
          u.team,
          u.dropLanded && !u.isDying
        );
      } else if (entry.modelKind === 'volcanic_titan') {
        const res = this._updateVolcanicTitanUnitAnimation(entry, u, dt, time, unitHeight3d, aspectCorrX);
        rigPitchX = res.rigPitchX;
        rigYawY = res.rigYawY;
        rigRollZ = res.rigRollZ;
        rigBobY = res.rigBobY;
        rigLungeZ = res.rigLungeZ;
        glowBoost = res.glowBoost;
      } else if (entryIsDragon) {
        const res = this._updateBabyDragonUnitAnimation(entry, u, dt, time);
        rigPitchX = res.rigPitchX;
        rigYawY = res.rigYawY;
        rigRollZ = res.rigRollZ;
        rigBobY = res.rigBobY;
        rigLungeZ = res.rigLungeZ;
      } else if (entry.modelKind === 'classic_skeleton') {
        const res = this._updateClassicSkeletonUnitAnimation(entry, u, dt);
        rigPitchX = res.rigPitchX;
        rigYawY = res.rigYawY;
        rigLungeZ = res.rigLungeZ;
      } else if (entry.modelKind === 'stone_golem') {
        const res = this._updateStoneGolemUnitAnimation(entry, u, dt);
        rigPitchX = res.rigPitchX;
        rigYawY = res.rigYawY;
        rigBobY = res.rigBobY;
        rigLungeZ = res.rigLungeZ;
      } else if (entry.modelKind === 'royal_knight') {
        const res = this._updateRoyalKnightUnitAnimation(entry, u, dt);
        rigPitchX = res.rigPitchX;
        rigYawY = res.rigYawY;
        rigLungeZ = res.rigLungeZ;
      } else if (entry.modelKind === 'fungus') {
        const res = this._updateFungusUnitAnimation(entry, u, dt, time);
        rigPitchX = res.rigPitchX;
        rigYawY = res.rigYawY;
        rigRollZ = res.rigRollZ;
        rigBobY = res.rigBobY;
        rigLungeZ = res.rigLungeZ;
        glowBoost = res.glowBoost;
      } else if (entry.modelKind === 'zombie') {
        const res = this._updateZombieUnitAnimation(entry, u, dt);
        rigPitchX = res.rigPitchX;
        rigYawY = res.rigYawY;
        rigLungeZ = res.rigLungeZ;
      } else if (entry.modelKind === 'runic') {
        const res = this._updateRunicUnitAnimation(entry, u, dt, time);
        rigPitchX = res.rigPitchX;
        rigYawY = res.rigYawY;
        rigRollZ = res.rigRollZ;
        rigBobY = res.rigBobY;
        rigLungeZ = res.rigLungeZ;
        sx = res.sx;
        sy = res.sy;
        sz = res.sz;
        glowBoost = res.glowBoost;
      } else {
        // A. Advance FBX skeletal Walk AnimationMixer (attenuated during ATTACK, looped in WALK)
        if (entry.mixer && entry.walkAction) {
          const targetWalkWeight = isAttacking ? 0.04 : (u.isMoving && u.dropLanded && !u.stunned ? 1.0 : 0.12);
          entry.walkWeight = THREE.MathUtils.damp(entry.walkWeight, targetWalkWeight, isAttacking ? 12 : 8, dt);
          entry.walkAction.setEffectiveWeight(entry.walkWeight);

          if (u.stunned) {
            entry.walkAction.timeScale = 0;
          } else if (u.isMoving && !isAttacking && u.dropLanded) {
            entry.walkAction.timeScale = u.isGolemite ? 1.08 : 0.78;
          } else {
            entry.walkAction.timeScale = 0.15;
          }
          entry.mixer.update(dt);
        }

        // B. Procedural bone-driven ATTACK (wind-up overhead lift -> heavy slam -> recovery)
        const targetAttackBlend = isAttacking ? 1.0 : 0.0;
        entry.attackBlend = THREE.MathUtils.damp(entry.attackBlend, targetAttackBlend, isAttacking ? 16 : 9, dt);

        if (entry.attackBlend > 0.005) {
          const p = isAttacking ? Math.max(0, Math.min(1, u.attackProgress)) : 1.0;
          let spineX = 0;
          let shoulderZ = 0;
          let armRaiseX = 0;
          let armSpreadZ = 0;
          let forearmCurlX = 0;

          if (p < 0.45) {
            const t = p / 0.45;
            const e = 1 - Math.pow(1 - t, 2);
            spineX = -0.44 * e;
            shoulderZ = 0.36 * e;
            armRaiseX = 2.28 * e;
            armSpreadZ = 0.34 * e;
            forearmCurlX = -0.25 * e;

            rigBobY = 0.03 * e;
            rigLungeZ = -0.05 * e;
            sy = 1 + 0.04 * e;
            glowBoost = 1.0 + 0.75 * e;
          } else if (p < 0.62) {
            const t = (p - 0.45) / 0.17;
            const e = t * t * t;
            spineX = -0.44 + 1.10 * e;
            shoulderZ = 0.36 - 0.64 * e;
            armRaiseX = 2.28 - 1.38 * e;
            armSpreadZ = 0.34 - 0.52 * e;
            forearmCurlX = -0.25 + 0.40 * e;

            rigBobY = 0.03 * (1 - e);
            rigLungeZ = -0.05 + 0.21 * e;
            sx = 1 + 0.08 * e;
            sy = 1.04 - 0.12 * e;
            sz = 1 + 0.08 * e;
            glowBoost = 1.75 + 0.45 * e;
          } else if (p < 0.80) {
            const t = (p - 0.62) / 0.18;
            const vib = Math.sin(t * Math.PI * 5) * (1 - t);
            spineX = 0.66 * (1 - t * 0.22) + vib * 0.07;
            shoulderZ = -0.28 * (1 - t * 0.25);
            armRaiseX = 0.90 * (1 - t * 0.20) + vib * 0.08;
            armSpreadZ = -0.18 * (1 - t * 0.3);
            forearmCurlX = 0.15 * (1 - t * 0.3);

            rigRollZ = vib * 0.05;
            rigLungeZ = 0.16 * (1 - t * 0.28);
            sx = 1.08 - 0.04 * t;
            sy = 0.92 + 0.04 * t;
            sz = 1.08 - 0.04 * t;
            glowBoost = 2.2 * (1 - t * 0.45);
          } else {
            const t = (p - 0.80) / 0.20;
            const e = t * t * (3 - 2 * t);
            spineX = 0.515 * (1 - e);
            shoulderZ = -0.21 * (1 - e);
            armRaiseX = 0.72 * (1 - e);
            armSpreadZ = -0.126 * (1 - e);
            forearmCurlX = 0.105 * (1 - e);

            rigLungeZ = 0.115 * (1 - e);
            sx = 1.04 - 0.04 * e;
            sy = 0.96 + 0.04 * e;
            sz = 1.04 - 0.04 * e;
            glowBoost = 1.21 - 0.21 * e;
          }

          this._applyAttackBonePose(entry.bones, entry.attackBlend, spineX, shoulderZ, armRaiseX, armSpreadZ, forearmCurlX);
        } else if (u.isMoving && u.dropLanded && !u.stunned) {
          if (u.stompShakeTimer > 0) {
            const s = Math.min(1, u.stompShakeTimer / 0.11);
            sx = 1 + 0.025 * s;
            sy = 1 - 0.03 * s;
            sz = 1 + 0.025 * s;
          }
        } else if (u.dropLanded) {
          const breath = Math.sin(time * 2.4 + u.id * 1.3);
          sy = 1 + breath * 0.012;
          sx = 1 - breath * 0.006;
          sz = 1 - breath * 0.006;
        }
      }

      // Drop-in touchdown squash bounce
      if (entry.landedTimer > 0) {
        const s = entry.landedTimer / 0.20;
        const wave = Math.sin(s * Math.PI);
        sx *= 1 + 0.11 * wave;
        sz *= 1 + 0.11 * wave;
        sy *= 1 - 0.13 * wave;
      }

      if (u.stunned && !u.frozen) {
        rigRollZ += Math.sin(time * 48 + u.id) * 0.08;
      }

      entry.root.position.set(u.ix + u.recoilX, dropY3d, u.iy + u.recoilY);
      entry.root.scale.set(unitHeight3d * aspectCorrX, unitHeight3d, unitHeight3d * aspectCorrX);
      entry.root.rotation.set(0, entry.yaw, 0);

      const flightOffsetY =
        entryIsDragon
          ? BABY_DRAGON_FLIGHT_Y
          : entry.modelKind === 'volcanic_titan'
            ? VOLCANIC_TITAN_FLIGHT_Y * (u.isDying ? Math.max(0, 1 - (u.deathProgress || 0) * 1.15) : 1)
            : 0;
      entry.rig.position.set(0, flightOffsetY + rigBobY, rigLungeZ);
      entry.rig.rotation.set(rigPitchX, rigYawY, rigRollZ);
      entry.rig.scale.set(sx, sy, sz);

      if (entry.weaponObject || entry.rightHandBone) {
        entry.root.updateMatrixWorld(true);
        const wSource = entry.weaponObject || entry.rightHandBone!;
        wSource.getWorldPosition(_fxPos);
        this.recentWeaponOrigins.set(u.id, { x: _fxPos.x, y: _fxPos.y, z: _fxPos.z });
      }

      // Self-expiring hit flash guard: strictly capped <= 0.35 and decays to 0.0 in < 0.12s (100 ms)
      const isNewDamageHit =
        u.flashMs > 0 && (entry.lastInputFlashMs <= 0 || u.flashMs > entry.lastInputFlashMs + 4);
      if (u.flashMs > 0) {
        if (isNewDamageHit) {
          entry.flashRemainingMs = Math.min(100, u.flashMs);
        } else {
          entry.flashRemainingMs = Math.max(0, entry.flashRemainingMs - dt * 1000);
        }
      } else {
        entry.flashRemainingMs = 0;
      }
      entry.lastInputFlashMs = u.flashMs;

      if (entry.punchFlashTimer && entry.punchFlashTimer > 0) {
        entry.punchFlashTimer = Math.max(0, entry.punchFlashTimer - dt);
      }

      if (entry.modelKind === 'stone_golem' && u.dropLanded && !u.frozen) {
        this._stepStoneGolemGravelEmitter(entry, u, dt, unitHeight3d, aspectCorrX, isNewDamageHit);
      }

      const flashRatio =
        entry.flashRemainingMs > 0
          ? Math.min(0.35, (entry.flashRemainingMs / 100) * 0.35)
          : 0;
      const warmImpactRatio =
        entry.modelKind === 'stone_golem' && entry.punchFlashTimer && entry.punchFlashTimer > 0
          ? Math.min(1, entry.punchFlashTimer / 0.18)
          : 0;
      const needsAlpha = u.dropAlpha < 0.99;

      for (const unif of entry.uniformsList) {
        unif.uTeamColor.value.copy(entry.baseTeamColor);
        unif.uGlowBoost.value = glowBoost;
        unif.uFlashAmount.value = flashRatio;
        unif.uTime.value = time;
      }
      for (const runicUnif of entry.runicUniformsList) {
        runicUnif.uGlowBoost.value = glowBoost;
        runicUnif.uFlashAmount.value = flashRatio;
      }
      for (const mat of entry.materials) {
        if (!mat) continue;
        if (mat.userData?.isVolcanicHelperMat) {
          mat.transparent = true;
          mat.opacity = 0;
          mat.depthWrite = false;
          continue;
        }
        const targetTransparent = entry.modelKind !== 'stone_golem' && needsAlpha;
        if (mat.transparent !== targetTransparent) {
          mat.transparent = targetTransparent;
          mat.needsUpdate = true;
        }
        mat.opacity = needsAlpha ? u.dropAlpha : 1;
        const colorCapable = 'color' in mat && mat.color && typeof mat.color.setHex === 'function';
        const emissiveCapable = 'emissive' in mat && mat.emissive && typeof mat.emissive.setHex === 'function';
        if (entry.modelKind === 'classic_skeleton' || entry.modelKind === 'stone_golem' || entry.modelKind === 'royal_knight' || entry.modelKind === 'spiny_chestnut') {
          const baseColorHex =
            typeof mat.userData?.baseColorHex === 'number'
              ? mat.userData.baseColorHex
              : entry.modelKind === 'spiny_chestnut'
                ? 0xffffff
                : entry.modelKind === 'stone_golem'
                  ? (entry.team === 'red' ? 0xffa8a8 : 0xffffff)
                  : entry.modelKind === 'royal_knight'
                    ? (entry.team === 'red' ? 0xfca5a5 : 0xe2e8f0)
                    : (entry.team === 'red' ? 0xff7777 : 0xffffff);
          const baseRgb = Array.isArray(mat.userData?.baseRgb) ? (mat.userData.baseRgb as [number, number, number]) : null;
          const baseEmissiveHex =
            typeof mat.userData?.baseEmissiveHex === 'number'
              ? mat.userData.baseEmissiveHex
              : entry.modelKind === 'royal_knight'
                ? (entry.team === 'red' ? 0x45121b : 0x1e293b)
                : (entry.team === 'red' ? 0xff4444 : 0xdbeafe);
          const baseIntensity =
            typeof mat.userData?.baseEmissiveIntensity === 'number'
              ? mat.userData.baseEmissiveIntensity
              : entry.modelKind === 'royal_knight'
                ? 0.25
                : (entry.team === 'red' ? 1.6 : 1.4);
          if (u.frozen) {
            if (colorCapable) mat.color.setHex(FREEZE_TINT_HEX);
            if (emissiveCapable) {
              mat.emissive.setHex(flashRatio > 0 ? 0xffffff : 0x38bdf8);
              mat.emissiveIntensity = flashRatio > 0 ? Math.max(0.55, flashRatio * 0.9) : 0.65;
            }
          } else {
            if (colorCapable) {
              if (entry.modelKind === 'stone_golem') {
                if (entry.team === 'red') mat.color.setRGB(2.0, 1.15, 1.15);
                else mat.color.setRGB(1.85, 1.9, 2.0);
                if (warmImpactRatio > 0) {
                  mat.color.lerp(_stoneWarmTint, 0.18 * warmImpactRatio);
                }
              } else if (baseRgb) {
                mat.color.setRGB(baseRgb[0], baseRgb[1], baseRgb[2]);
              } else {
                mat.color.setHex(baseColorHex);
              }
              if (u.poisoned) {
                mat.color.lerp(_spellPoisonColor, 0.42);
              } else if (u.chilled) {
                mat.color.lerp(_spellFreezeColor, 0.46);
              } else if (u.raged) {
                mat.color.lerp(_spellRageColor, 0.24);
              }
            }
            if (emissiveCapable) {
              if (flashRatio > 0) {
                mat.emissive.setHex(0xffffff);
                mat.emissiveIntensity = Math.max(baseIntensity, 0.9 + flashRatio);
              } else if (u.burning) {
                mat.emissive.copy(_burnEmissiveColor);
                mat.emissiveIntensity = Math.max(0.55, baseIntensity * 0.9 + 0.18 * Math.sin(time * 16 + u.id));
              } else if (u.poisoned) {
                mat.emissive.setHex(POISON_TINT_HEX);
                mat.emissiveIntensity = Math.max(0.45, baseIntensity * 0.75);
              } else if (u.chilled) {
                mat.emissive.setHex(0x38bdf8);
                mat.emissiveIntensity = Math.max(0.38, baseIntensity * 0.65);
              } else if (u.raged) {
                mat.emissive.setHex(RAGE_TINT_HEX);
                mat.emissiveIntensity = Math.max(0.50, baseIntensity * 0.85);
              } else {
                mat.emissive.setHex(baseEmissiveHex);
                if (warmImpactRatio > 0) {
                  mat.emissive.lerp(_stoneWarmEmissive, 0.48 * warmImpactRatio);
                  mat.emissiveIntensity = baseIntensity + (baseIntensity > 0 ? 0.95 : 0.24) * warmImpactRatio;
                } else {
                  mat.emissiveIntensity = baseIntensity;
                }
              }
            }
          }
        } else if (entry.modelKind === 'zombie') {
          const baseColorHex = entry.team === 'red' ? ZOMBIE_RED_TINT_HEX : 0xffffff;
          if (u.frozen) {
            if (colorCapable) mat.color.setHex(FREEZE_TINT_HEX);
            if (emissiveCapable) {
              mat.emissive.setHex(flashRatio > 0 ? 0xffffff : 0x38bdf8);
              mat.emissiveIntensity = flashRatio > 0 ? Math.max(0.55, flashRatio * 0.9) : 0.52;
            }
          } else {
            if (colorCapable) {
              mat.color.setHex(baseColorHex);
              if (u.poisoned) {
                mat.color.lerp(_spellPoisonColor, 0.42);
              } else if (u.chilled) {
                mat.color.lerp(_spellFreezeColor, 0.46);
              } else if (u.raged) {
                mat.color.lerp(_spellRageColor, 0.24);
              }
            }
            if (emissiveCapable) {
              if (flashRatio > 0) {
                mat.emissive.setHex(0xffffff);
                mat.emissiveIntensity = flashRatio;
              } else if (u.burning) {
                mat.emissive.copy(_burnEmissiveColor);
                mat.emissiveIntensity = 0.48 + 0.16 * Math.sin(time * 16 + u.id);
              } else if (u.poisoned) {
                mat.emissive.setHex(POISON_TINT_HEX);
                mat.emissiveIntensity = 0.34;
              } else if (u.chilled) {
                mat.emissive.setHex(0x38bdf8);
                mat.emissiveIntensity = 0.32;
              } else if (u.raged) {
                mat.emissive.setHex(RAGE_TINT_HEX);
                mat.emissiveIntensity = 0.40;
              } else if (mat.emissiveIntensity !== 0) {
                mat.emissive.setHex(0x000000);
                mat.emissiveIntensity = 0;
              }
            }
          }
        } else if (entry.modelKind === 'fungus') {
          const baseEmissiveHex = entry.team === 'blue' ? FUNGUS_BLUE_EMISSIVE : FUNGUS_RED_EMISSIVE;
          const baseIntensity =
            entry.team === 'blue' ? FUNGUS_BLUE_EMISSIVE_INTENSITY : FUNGUS_RED_EMISSIVE_INTENSITY;
          if (emissiveCapable) {
            if (flashRatio > 0) {
              mat.emissive.setHex(baseEmissiveHex).lerp(DEATH_BLUE_CORE, Math.min(0.45, flashRatio));
              mat.emissiveIntensity = baseIntensity * glowBoost + flashRatio * 0.9;
            } else {
              mat.emissive.setHex(baseEmissiveHex);
              mat.emissiveIntensity = baseIntensity * glowBoost;
            }
          }
        } else if (isKayKitModelKind(entry.modelKind)) {
          const baseColorHex = entry.team === 'red' ? 0xff6666 : 0xffffff;
          const baseEmissiveHex = entry.team === 'red' ? 0x331111 : 0x000000;
          const baseIntensity = entry.team === 'red' ? 0.25 : 0;
          if (u.frozen) {
            if (colorCapable) mat.color.setHex(FREEZE_TINT_HEX);
            if (emissiveCapable) {
              mat.emissive.setHex(flashRatio > 0 ? 0xffffff : 0x38bdf8);
              mat.emissiveIntensity = flashRatio > 0 ? Math.max(0.55, flashRatio * 0.9) : 0.55;
            }
          } else {
            if (colorCapable) {
              mat.color.setHex(baseColorHex);
              if (u.poisoned) {
                mat.color.lerp(_spellPoisonColor, 0.45);
              } else if (u.chilled) {
                mat.color.lerp(_spellFreezeColor, 0.46);
              } else if (u.raged) {
                mat.color.lerp(_spellRageColor, 0.26);
              }
            }
            if (emissiveCapable) {
              if (flashRatio > 0) {
                mat.emissive.setHex(0xffffff);
                mat.emissiveIntensity = flashRatio * 0.85;
              } else if (u.burning) {
                mat.emissive.copy(_burnEmissiveColor);
                mat.emissiveIntensity = 0.52 + 0.16 * Math.sin(time * 16 + u.id);
              } else if (u.poisoned) {
                mat.emissive.setHex(POISON_TINT_HEX);
                mat.emissiveIntensity = 0.36;
              } else if (u.chilled) {
                mat.emissive.setHex(0x38bdf8);
                mat.emissiveIntensity = 0.32;
              } else if (u.raged) {
                mat.emissive.setHex(RAGE_TINT_HEX);
                mat.emissiveIntensity = 0.42;
              } else {
                mat.emissive.setHex(baseEmissiveHex);
                mat.emissiveIntensity = baseIntensity;
              }
            }
          }
        } else if (entry.modelKind === 'volcanic_titan' || entry.modelKind === 'magma_colossus') {
          const isMagma = entry.modelKind === 'magma_colossus';
          const baseRgb = Array.isArray(mat.userData?.baseRgb)
            ? (mat.userData.baseRgb as [number, number, number])
            : isMagma
              ? (entry.team === 'red' ? [1.26, 0.88, 0.88] : [1.14, 1.06, 1.02])
              : [1, 1, 1];
          const hasEmissiveMap = 'emissiveMap' in mat && Boolean(mat.emissiveMap);
          const baseEmissiveHex =
            typeof mat.userData?.baseEmissiveHex === 'number'
              ? mat.userData.baseEmissiveHex
              : isMagma
                ? (entry.team === 'red' ? 0x45120a : 0x3a1408)
                : (hasEmissiveMap ? 0xffffff : 0x000000);
          const baseIntensity =
            typeof mat.userData?.baseEmissiveIntensity === 'number'
              ? mat.userData.baseEmissiveIntensity
              : isMagma
                ? 0.35
                : (hasEmissiveMap ? 0.85 : 0);
          if (u.frozen) {
            if (colorCapable) mat.color.setHex(FREEZE_TINT_HEX);
            if (emissiveCapable) {
              mat.emissive.setHex(flashRatio > 0 ? 0xffffff : 0x38bdf8);
              mat.emissiveIntensity = flashRatio > 0 ? Math.max(0.65, flashRatio * 0.9) : 0.72;
            }
          } else {
            if (colorCapable) {
              mat.color.setRGB(baseRgb[0], baseRgb[1], baseRgb[2]);
              if (u.poisoned) mat.color.lerp(_spellPoisonColor, 0.40);
              else if (u.chilled) mat.color.lerp(_spellFreezeColor, 0.44);
              else if (u.raged) mat.color.lerp(_spellRageColor, 0.24);
            }
            if (emissiveCapable) {
              if (flashRatio > 0) {
                mat.emissive.setHex(0xffffff);
                mat.emissiveIntensity = Math.max(baseIntensity, 1.15 + flashRatio);
              } else if (u.burning) {
                mat.emissive.copy(_burnEmissiveColor);
                mat.emissiveIntensity = Math.max(baseIntensity, 1.45);
              } else if (u.poisoned) {
                mat.emissive.setHex(POISON_TINT_HEX);
                mat.emissiveIntensity = 0.75;
              } else if (u.chilled) {
                mat.emissive.setHex(0x38bdf8);
                mat.emissiveIntensity = 0.68;
              } else if (u.raged) {
                mat.emissive.setHex(RAGE_TINT_HEX);
                mat.emissiveIntensity = 0.85;
              } else {
                mat.emissive.setHex(baseEmissiveHex);
                mat.emissiveIntensity = baseIntensity * glowBoost;
              }
            }
          }
        } else if (entry.modelKind === 'baby_dragon') {
          const baseRgb = Array.isArray(mat.userData?.baseRgb)
            ? (mat.userData.baseRgb as [number, number, number])
            : [1.12, 1.08, 1.15];
          const baseEmissiveHex =
            typeof mat.userData?.baseEmissiveHex === 'number'
              ? mat.userData.baseEmissiveHex
              : (entry.team === 'red' ? 0x5c1218 : 0x2a1440);
          const baseIntensity =
            typeof mat.userData?.baseEmissiveIntensity === 'number'
              ? mat.userData.baseEmissiveIntensity
              : 0.22;
          if (u.frozen) {
            if (colorCapable) mat.color.setHex(FREEZE_TINT_HEX);
            if (emissiveCapable) {
              mat.emissive.setHex(flashRatio > 0 ? 0xffffff : 0x38bdf8);
              mat.emissiveIntensity = flashRatio > 0 ? Math.max(0.55, flashRatio * 0.9) : 0.65;
            }
          } else {
            if (colorCapable) {
              mat.color.setRGB(baseRgb[0], baseRgb[1], baseRgb[2]);
              if (u.poisoned) mat.color.lerp(_spellPoisonColor, 0.42);
              else if (u.chilled) mat.color.lerp(_spellFreezeColor, 0.44);
              else if (u.raged) mat.color.lerp(_spellRageColor, 0.26);
            }
            if (emissiveCapable) {
              if (flashRatio > 0) {
                mat.emissive.setHex(0xffffff);
                mat.emissiveIntensity = flashRatio * 0.85;
              } else if (u.burning) {
                mat.emissive.copy(_burnEmissiveColor);
                mat.emissiveIntensity = 0.55 + 0.16 * Math.sin(time * 16 + u.id);
              } else if (u.poisoned) {
                mat.emissive.setHex(POISON_TINT_HEX);
                mat.emissiveIntensity = 0.36;
              } else if (u.chilled) {
                mat.emissive.setHex(0x38bdf8);
                mat.emissiveIntensity = 0.36;
              } else if (u.raged) {
                mat.emissive.setHex(RAGE_TINT_HEX);
                mat.emissiveIntensity = 0.42;
              } else {
                mat.emissive.setHex(baseEmissiveHex);
                mat.emissiveIntensity = baseIntensity;
              }
            }
          }
        } else if (entry.modelKind === 'ballista') {
          const baseRgb = Array.isArray(mat.userData?.baseRgb)
            ? (mat.userData.baseRgb as [number, number, number])
            : [1.0, 1.0, 1.0];
          const baseEmissiveHex =
            typeof mat.userData?.baseEmissiveHex === 'number'
              ? mat.userData.baseEmissiveHex
              : (entry.team === 'red' ? 0x450a0a : 0x0c1e38);
          const baseIntensity =
            typeof mat.userData?.baseEmissiveIntensity === 'number'
              ? mat.userData.baseEmissiveIntensity
              : 0.16;
          if (u.frozen) {
            if (colorCapable) mat.color.setHex(FREEZE_TINT_HEX);
            if (emissiveCapable) {
              mat.emissive.setHex(flashRatio > 0 ? 0xffffff : 0x38bdf8);
              mat.emissiveIntensity = flashRatio > 0 ? Math.max(0.55, flashRatio * 0.9) : 0.65;
            }
          } else {
            if (colorCapable) {
              mat.color.setRGB(baseRgb[0], baseRgb[1], baseRgb[2]);
              if (u.poisoned) mat.color.lerp(_spellPoisonColor, 0.42);
              else if (u.chilled) mat.color.lerp(_spellFreezeColor, 0.44);
              else if (u.raged) mat.color.lerp(_spellRageColor, 0.26);
            }
            if (emissiveCapable) {
              if (flashRatio > 0) {
                mat.emissive.setHex(0xffffff);
                mat.emissiveIntensity = flashRatio * 0.85;
              } else if (u.burning) {
                mat.emissive.copy(_burnEmissiveColor);
                mat.emissiveIntensity = 0.55 + 0.16 * Math.sin(time * 16 + u.id);
              } else if (u.poisoned) {
                mat.emissive.setHex(POISON_TINT_HEX);
                mat.emissiveIntensity = 0.36;
              } else if (u.chilled) {
                mat.emissive.setHex(0x38bdf8);
                mat.emissiveIntensity = 0.36;
              } else if (u.raged) {
                mat.emissive.setHex(RAGE_TINT_HEX);
                mat.emissiveIntensity = 0.42;
              } else {
                mat.emissive.setHex(baseEmissiveHex);
                mat.emissiveIntensity = baseIntensity;
              }
            }
          }
        }
      }
      for (const omat of entry.outlineMaterials) {
        if (omat.transparent !== needsAlpha) {
          omat.transparent = needsAlpha;
          omat.needsUpdate = true;
        }
        omat.opacity = needsAlpha ? u.dropAlpha : 1;
      }
    }

    // Remove stale living units
    for (const [id, entry] of this.activeUnits.entries()) {
      if (!seenIds.has(id)) {
        this._cleanupUnit(entry);
        this.activeUnits.delete(id);
      }
    }

    // 4. Step dying 3D Golem bright core overload + rapid shatter shrink animations
    for (let i = this.dyingUnits.length - 1; i >= 0; i--) {
      const d = this.dyingUnits[i];
      d.elapsed += dt;
      const p = Math.min(1, d.elapsed / d.duration);

      let sc = 1;
      let glowBoost = 1.0;
      let flashAmt = 0;
      const coreTint = d.baseTeamColor.b > d.baseTeamColor.r ? DEATH_BLUE_CORE : DEATH_RED_CORE;
      if (p < 0.28) {
        const t = p / 0.28;
        sc = 1 + 0.13 * Math.sin(t * Math.PI);
        glowBoost = 1.0 + 3.8 * t;
        flashAmt = 0.7 * t;
        this.tmpColor.copy(d.baseTeamColor).lerp(coreTint, t * 0.85);
      } else {
        const t = (p - 0.28) / 0.72;
        const ease = 1 - Math.pow(t, 2.2);
        sc = Math.max(0.015, ease);
        glowBoost = 4.8 * (1 - t * 0.55);
        flashAmt = 0.7 * (1 - t);
        this.tmpColor.copy(coreTint);
      }

      const jitter = (1 - p) * 0.14;
      d.rig.rotation.set(
        Math.sin(p * 34) * jitter,
        p * 0.55,
        Math.cos(p * 41) * jitter
      );
      d.root.scale.set(d.baseScale * sc * aspectCorrX, d.baseScale * sc, d.baseScale * sc * aspectCorrX);

      const alphaVal = Math.max(0, 1 - Math.max(0, (p - 0.55) / 0.45));
      for (const unif of d.uniformsList) {
        unif.uTeamColor.value.copy(this.tmpColor);
        unif.uGlowBoost.value = glowBoost;
        unif.uFlashAmount.value = flashAmt;
        unif.uTime.value = time;
      }
      for (const runicUnif of d.runicUniformsList) {
        runicUnif.uGlowBoost.value = glowBoost;
        runicUnif.uFlashAmount.value = flashAmt;
      }
      for (const mat of d.materials) {
        if (!mat.transparent) {
          mat.transparent = true;
          mat.needsUpdate = true;
        }
        mat.opacity = alphaVal;
      }
      for (const omat of d.outlineMaterials) {
        if (!omat.transparent) {
          omat.transparent = true;
          omat.needsUpdate = true;
        }
        omat.opacity = alphaVal;
      }
      if (d.royalAuraMats) {
        for (const item of d.royalAuraMats) {
          item.mat.opacity = item.baseOpacity * alphaVal;
        }
      }

      if (p >= 1) {
        this._cleanupDying(d);
        this.dyingUnits.splice(i, 1);
      }
    }

    // 5. Step pooled 3D Zombie 3-claw impact slashes (1 shared geometry + 1 shared additive material = 1 draw call)
    if (this.zombieClawInstanced) {
      let anyFxUpdated = false;
      const baseClawScale = arenaW * 0.024 * aspectCorrX;
      const baseClawY = 7 * aspectCorrY * TAN_PITCH;

      for (let i = 0; i < MAX_ZOMBIE_CLAW_FX; i++) {
        const fx = this.zombieClawPool[i];
        if (!fx.active) continue;
        anyFxUpdated = true;
        fx.elapsed += dt;
        const p = fx.elapsed / fx.duration;

        if (p >= 1) {
          fx.active = false;
          this.zombieClawInstanced.setMatrixAt(i, _zeroMat);
          this.zombieClawInstanced.setColorAt(i, _fxColor.setHex(0x000000));
          continue;
        }

        const easeOut = 1 - Math.pow(1 - p, 3);
        const fade = p < 0.22 ? p / 0.22 : Math.pow(1 - (p - 0.22) / 0.78, 1.35);
        const sc = baseClawScale * fx.scaleMult * (0.68 + 0.54 * easeOut);
        const sweepYaw = fx.yaw + fx.slapSide * (-0.34 + 0.72 * easeOut);

        _fxPos.set(fx.x, baseClawY * (fx.scaleMult > 1.1 ? 1.45 : 1.0), fx.y);
        _fxEuler.set(0.24, sweepYaw, fx.slapSide * 0.44, 'YXZ');
        _fxQuat.setFromEuler(_fxEuler);
        _fxScale.set(sc * fx.slapSide, sc * 0.92, sc);
        _fxMat.compose(_fxPos, _fxQuat, _fxScale);
        this.zombieClawInstanced.setMatrixAt(i, _fxMat);

        const baseCol = fx.team === 'blue' ? ZOMBIE_CLAW_BLUE_COLOR : ZOMBIE_CLAW_RED_COLOR;
        // Boost hot flash on impact peak, then fade smoothly to black (invisible in AdditiveBlending)
        const hotBoost = 1.0 + Math.max(0, 1 - p * 3.5) * 0.65;
        _fxColor.copy(baseCol).multiplyScalar(Math.max(0, fade * hotBoost));
        this.zombieClawInstanced.setColorAt(i, _fxColor);
      }

      if (anyFxUpdated) {
        this.zombieClawInstanced.instanceMatrix.needsUpdate = true;
        if (this.zombieClawInstanced.instanceColor) {
          this.zombieClawInstanced.instanceColor.needsUpdate = true;
        }
      }
    }

    // 6. Sync 3D Mage Arcane Orbs, Crossbow Bolts, Ballista Bolts & Bebé Dragón Fireballs
    const seenOrbIds = new Set<number>();
    const seenBoltIds = new Set<number>();
    const seenBallistaBoltIds = new Set<number>();
    const seenFireballIds = new Set<number>();
    const orbUnitScale = arenaW * ARCANE_ORB_SCALE_FACTOR * aspectCorrX;
    const boltUnitScale = arenaW * 0.0082 * aspectCorrX;
    const ballistaBoltScale = (arenaW * BALLISTA_BOLT_LENGTH_RATIO * aspectCorrX) / Math.max(0.2, this.ballistaBoltRawLength);
    const fireballUnitScale = arenaW * DRAGON_FIREBALL_SCALE_FACTOR * aspectCorrX;
    const charWorldHeight = KAYKIT_SCALE_FACTOR * fullGolemHeight3d;

    const resolveWeaponOrigin = (
      proj: ArcaneProjectileSync,
      kind: 'arcane_orb' | 'crossbow_bolt' | 'dragon_fireball' | 'ballista_bolt',
      fallbackHeightPx: number
    ) => {
      let wx = proj.startX;
      let wy = fallbackHeightPx * aspectCorrY * TAN_PITCH;
      let wz = proj.startY;
      const shooter = proj.shooterId !== undefined ? this.activeUnits.get(proj.shooterId) : undefined;
      if (shooter && (shooter.weaponObject || shooter.rightHandBone)) {
        shooter.root.updateMatrixWorld(true);
        const wTarget = shooter.weaponObject || shooter.rightHandBone!;
        wTarget.getWorldPosition(_fxPos);
        wx = _fxPos.x;
        wy = _fxPos.y;
        wz = _fxPos.z;
        if (proj.shooterId !== undefined) {
          this.recentWeaponOrigins.set(proj.shooterId, { x: wx, y: wy, z: wz });
        }
      } else if (proj.shooterId !== undefined && this.recentWeaponOrigins.has(proj.shooterId)) {
        const cached = this.recentWeaponOrigins.get(proj.shooterId)!;
        wx = cached.x;
        wy = cached.y;
        wz = cached.z;
      }
      return computeWeaponSpawnOrigin(wx, wy, wz, proj.targetX, proj.targetY, charWorldHeight, kind);
    };

    for (const proj of projectiles) {
      const endY3d = (proj.targetIsAir ? 36 : 9.5) * aspectCorrY * TAN_PITCH;

      if (proj.kind === 'dragon_fireball') {
        seenFireballIds.add(proj.id);
        let fb = this.activeDragonFireballs.get(proj.id);
        if (!fb) {
          const spawnOrigin = resolveWeaponOrigin(proj, 'dragon_fireball', 20);
          const group = new THREE.Group();
          const coreMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
          const innerMat = new THREE.MeshBasicMaterial({
            color: 0xf97316,
            transparent: true,
            opacity: 0.94,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          });
          const outerMat = new THREE.MeshBasicMaterial({
            color: 0xa855f7,
            transparent: true,
            opacity: 0.62,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          });
          const core = new THREE.Mesh(this.arcaneCoreGeo, coreMat);
          const inner = new THREE.Mesh(this.arcaneCoreGeo, innerMat);
          const outer = new THREE.Mesh(this.arcaneCoreGeo, outerMat);
          core.scale.setScalar(0.68);
          inner.scale.setScalar(1.28);
          outer.scale.setScalar(2.15);
          core.renderOrder = 16;
          inner.renderOrder = 15;
          outer.renderOrder = 15;
          group.add(outer, inner, core);
          this.scene.add(group);
          fb = {
            group,
            core,
            inner,
            outer,
            originX: spawnOrigin.x,
            originY3d: spawnOrigin.y,
            originZ: spawnOrigin.z,
            trailAccum: 0.02,
            team: proj.team
          };
          this.activeDragonFireballs.set(proj.id, fb);
        }

        const pos3d = computeWorldProjectilePoint(
          fb.originX,
          fb.originY3d,
          fb.originZ,
          proj.targetX,
          endY3d,
          proj.targetY,
          proj.progress,
          'dragon_fireball',
          aspectCorrY * TAN_PITCH
        );
        const flicker = 1 + 0.14 * Math.sin(proj.progress * Math.PI * 8 + proj.id);
        fb.group.position.set(pos3d.x, pos3d.y, pos3d.z);
        fb.group.scale.setScalar(fireballUnitScale * flicker);
        fb.trailAccum += dt;
        while (fb.trailAccum >= 0.018) {
          fb.trailAccum -= 0.018;
          this._spawnDragonFireTrailParticle(pos3d.x, pos3d.y, pos3d.z, fireballUnitScale);
        }
        continue;
      }

      if (proj.kind === 'crossbow_bolt') {
        seenBoltIds.add(proj.id);
        let bolt = this.activeCrossbowBolts.get(proj.id);
        if (!bolt) {
          const spawnOrigin = resolveWeaponOrigin(proj, 'crossbow_bolt', 11.5);
          const group = new THREE.Group();
          const shaftMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
          const tipMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
          const glowMat = new THREE.MeshBasicMaterial({
            color: 0xfef08a,
            transparent: true,
            opacity: 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          });
          const fletchMat = new THREE.MeshBasicMaterial({
            color: 0xfde68a,
            transparent: true,
            opacity: 0.92
          });
          const shaft = new THREE.Mesh(this.boltShaftGeo, shaftMat);
          const tip = new THREE.Mesh(this.boltTipGeo, tipMat);
          tip.position.set(0, 0, 2.55);
          const glow = new THREE.Mesh(this.arcaneCoreGeo, glowMat);
          glow.position.set(0, 0, 2.55);
          glow.scale.setScalar(0.82);
          const fletchA = new THREE.Mesh(this.boltFletchGeo, fletchMat);
          fletchA.position.set(0, 0, -1.75);
          const fletchB = new THREE.Mesh(this.boltFletchGeo, fletchMat);
          fletchB.position.set(0, 0, -1.75);
          fletchB.rotation.z = Math.PI / 2;
          shaft.renderOrder = 15;
          tip.renderOrder = 15;
          glow.renderOrder = 15;
          fletchA.renderOrder = 14;
          fletchB.renderOrder = 14;
          group.add(shaft, tip, glow, fletchA, fletchB);
          this.scene.add(group);
          bolt = {
            group,
            shaft,
            tip,
            glow,
            fletchA,
            fletchB,
            originX: spawnOrigin.x,
            originY3d: spawnOrigin.y,
            originZ: spawnOrigin.z,
            trailAccum: 0.014,
            team: proj.team
          };
          this.activeCrossbowBolts.set(proj.id, bolt);
        }

        const pos3d = computeWorldProjectilePoint(
          bolt.originX,
          bolt.originY3d,
          bolt.originZ,
          proj.targetX,
          endY3d,
          proj.targetY,
          proj.progress,
          'crossbow_bolt',
          aspectCorrY * TAN_PITCH
        );
        const look3d = computeWorldProjectilePoint(
          bolt.originX,
          bolt.originY3d,
          bolt.originZ,
          proj.targetX,
          endY3d,
          proj.targetY,
          Math.min(1, proj.progress + 0.08),
          'crossbow_bolt',
          aspectCorrY * TAN_PITCH
        );

        bolt.group.position.set(pos3d.x, pos3d.y, pos3d.z);
        bolt.group.scale.setScalar(boltUnitScale);
        if (Math.hypot(look3d.x - pos3d.x, look3d.z - pos3d.z) > 0.01) {
          bolt.group.lookAt(look3d.x, look3d.y, look3d.z);
        } else {
          bolt.group.rotation.set(0, Math.atan2(proj.targetX - bolt.originX, proj.targetY - bolt.originZ), 0);
        }
        bolt.trailAccum += dt;
        while (bolt.trailAccum >= 0.014) {
          bolt.trailAccum -= 0.014;
          this._spawnBoltTrailParticle(pos3d.x, pos3d.y, pos3d.z, boltUnitScale);
        }
        continue;
      }

      if (proj.kind === 'ballista_bolt') {
        seenBallistaBoltIds.add(proj.id);
        let bBolt = this.activeBallistaBolts.get(proj.id);
        if (!bBolt) {
          const spawnOrigin = resolveWeaponOrigin(proj, 'ballista_bolt', 14);
          const group = new THREE.Group();
          const materials: THREE.Material[] = [];

          if (this.ballistaBoltTemplate) {
            const boltClone = SkeletonUtils.clone(this.ballistaBoltTemplate);
            boltClone.traverse((obj) => {
              const mesh = obj as THREE.Mesh;
              if (mesh.isMesh) {
                mesh.visible = true;
                mesh.frustumCulled = false;
                mesh.renderOrder = 15;
                if (Array.isArray(mesh.material)) {
                  mesh.material = mesh.material.map((m) => {
                    const cm = m.clone();
                    materials.push(cm);
                    return cm;
                  });
                } else if (mesh.material) {
                  const cm = mesh.material.clone();
                  materials.push(cm);
                  mesh.material = cm;
                }
              }
            });
            // Ballista_Bolt.glb tip points along -Z; rotate Math.PI around Y so tip aims along +Z
            const orientHolder = new THREE.Group();
            orientHolder.rotation.y = Math.PI;
            boltClone.position.set(
              -this.ballistaBoltCenter.x,
              -this.ballistaBoltCenter.y,
              -this.ballistaBoltCenter.z
            );
            orientHolder.add(boltClone);
            group.add(orientHolder);
          } else {
            const shaftMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
            const tipMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
            materials.push(shaftMat, tipMat);
            const shaft = new THREE.Mesh(this.boltShaftGeo, shaftMat);
            const tip = new THREE.Mesh(this.boltTipGeo, tipMat);
            tip.position.set(0, 0, 2.55);
            shaft.scale.setScalar(0.32);
            tip.scale.setScalar(0.32);
            group.add(shaft, tip);
          }

          const streakMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.68,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          });
          const streak = new THREE.Mesh(this.ballistaTrailStreakGeo, streakMat);
          streak.position.set(0, 0, -this.ballistaBoltRawLength * 0.85);
          streak.renderOrder = 14;
          group.add(streak);

          this.scene.add(group);
          bBolt = {
            group,
            materials,
            streakMat,
            originX: spawnOrigin.x,
            originY3d: spawnOrigin.y,
            originZ: spawnOrigin.z,
            trailAccum: 0.012,
            team: proj.team
          };
          this.activeBallistaBolts.set(proj.id, bBolt);
        }

        const pos3d = computeWorldProjectilePoint(
          bBolt.originX,
          bBolt.originY3d,
          bBolt.originZ,
          proj.targetX,
          endY3d,
          proj.targetY,
          proj.progress,
          'ballista_bolt',
          aspectCorrY * TAN_PITCH
        );
        const look3d = computeWorldProjectilePoint(
          bBolt.originX,
          bBolt.originY3d,
          bBolt.originZ,
          proj.targetX,
          endY3d,
          proj.targetY,
          Math.min(1, proj.progress + 0.08),
          'ballista_bolt',
          aspectCorrY * TAN_PITCH
        );

        bBolt.group.position.set(pos3d.x, pos3d.y, pos3d.z);
        bBolt.group.scale.setScalar(ballistaBoltScale);
        if (Math.hypot(look3d.x - pos3d.x, look3d.z - pos3d.z) > 0.01) {
          bBolt.group.lookAt(look3d.x, look3d.y, look3d.z);
        } else {
          bBolt.group.rotation.set(0, Math.atan2(proj.targetX - bBolt.originX, proj.targetY - bBolt.originZ), 0);
        }
        bBolt.trailAccum += dt;
        while (bBolt.trailAccum >= 0.014) {
          bBolt.trailAccum -= 0.014;
          this._spawnBallistaBoltTrailParticle(pos3d.x, pos3d.y, pos3d.z, ballistaBoltScale * 1.4);
        }
        continue;
      }

      seenOrbIds.add(proj.id);
      let orb = this.activeArcaneOrbs.get(proj.id);
      if (!orb) {
        const spawnOrigin = resolveWeaponOrigin(proj, 'arcane_orb', 12);
        const group = new THREE.Group();
        const coreMat = new THREE.MeshBasicMaterial({ color: 0xfdf4ff });
        const innerMat = new THREE.MeshBasicMaterial({
          color: proj.team === 'blue' ? 0xe879f9 : 0xf43f5e,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const outerMat = new THREE.MeshBasicMaterial({
          color: proj.team === 'blue' ? 0x9333ea : 0xc026d3,
          transparent: true,
          opacity: 0.48,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const core = new THREE.Mesh(this.arcaneCoreGeo, coreMat);
        const inner = new THREE.Mesh(this.arcaneCoreGeo, innerMat);
        const outer = new THREE.Mesh(this.arcaneCoreGeo, outerMat);
        core.scale.setScalar(0.72);
        inner.scale.setScalar(1.35);
        outer.scale.setScalar(2.35);
        core.renderOrder = 15;
        inner.renderOrder = 15;
        outer.renderOrder = 14;
        group.add(outer, inner, core);
        this.scene.add(group);
        orb = {
          group,
          core,
          inner,
          outer,
          originX: spawnOrigin.x,
          originY3d: spawnOrigin.y,
          originZ: spawnOrigin.z,
          trailAccum: 0.03,
          lastX: spawnOrigin.x,
          lastY3d: spawnOrigin.y,
          lastZ: spawnOrigin.z,
          team: proj.team
        };
        this.activeArcaneOrbs.set(proj.id, orb);
      }

      const orbPos3d = computeWorldProjectilePoint(
        orb.originX,
        orb.originY3d,
        orb.originZ,
        proj.targetX,
        endY3d,
        proj.targetY,
        proj.progress,
        'arcane_orb',
        aspectCorrY * TAN_PITCH
      );
      const pulseScale = computeArcaneOrbFlightPose(
        orb.originX,
        orb.originZ,
        proj.targetX,
        proj.targetY,
        proj.progress,
        proj.targetIsAir
      ).pulseScale;

      orb.group.position.set(orbPos3d.x, orbPos3d.y, orbPos3d.z);
      orb.group.scale.setScalar(orbUnitScale * pulseScale);
      orb.lastX = orbPos3d.x;
      orb.lastY3d = orbPos3d.y;
      orb.lastZ = orbPos3d.z;
      orb.trailAccum += dt;
      while (orb.trailAccum >= 0.022) {
        orb.trailAccum -= 0.022;
        this._spawnArcaneTrailParticle(orbPos3d.x, orbPos3d.y, orbPos3d.z, proj.team, orbUnitScale);
      }
    }

    for (const cachedUnitId of this.recentWeaponOrigins.keys()) {
      if (!seenIds.has(cachedUnitId)) {
        this.recentWeaponOrigins.delete(cachedUnitId);
      }
    }

    for (const [id, orb] of this.activeArcaneOrbs.entries()) {
      if (!seenOrbIds.has(id)) {
        this.scene.remove(orb.group);
        (orb.core.material as THREE.Material).dispose();
        (orb.inner.material as THREE.Material).dispose();
        (orb.outer.material as THREE.Material).dispose();
        this.activeArcaneOrbs.delete(id);
      }
    }

    for (const [id, bolt] of this.activeCrossbowBolts.entries()) {
      if (!seenBoltIds.has(id)) {
        this.scene.remove(bolt.group);
        (bolt.shaft.material as THREE.Material).dispose();
        (bolt.tip.material as THREE.Material).dispose();
        (bolt.glow.material as THREE.Material).dispose();
        (bolt.fletchA.material as THREE.Material).dispose();
        this.activeCrossbowBolts.delete(id);
      }
    }

    for (const [id, fb] of this.activeDragonFireballs.entries()) {
      if (!seenFireballIds.has(id)) {
        this.scene.remove(fb.group);
        (fb.core.material as THREE.Material).dispose();
        (fb.inner.material as THREE.Material).dispose();
        (fb.outer.material as THREE.Material).dispose();
        this.activeDragonFireballs.delete(id);
      }
    }

    for (const [id, bb] of this.activeBallistaBolts.entries()) {
      if (!seenBallistaBoltIds.has(id)) {
        this.scene.remove(bb.group);
        for (const m of bb.materials) m.dispose();
        bb.streakMat.dispose();
        this.activeBallistaBolts.delete(id);
      }
    }

    // 7. Sync 3D Spell Ground Zones (Freeze crystals, Rage pulsing ring & embers, Poison toxic clouds)
    try {
      const seenZoneIds = new Set<number>();
      for (const z of zones) {
        if (!z || typeof z.x !== 'number' || typeof z.y !== 'number') continue;
        const zRadius = typeof z.radius === 'number' && z.radius > 0 ? z.radius : 75;
        const zDuration = typeof z.duration === 'number' && z.duration > 0 ? z.duration : 4;
        const zElapsed = typeof z.elapsed === 'number' ? z.elapsed : 0;
        seenZoneIds.add(z.id);
        let zoneObj = this.activeSpellZones.get(z.id);
        if (!zoneObj) {
          const group = new THREE.Group();
          const ringColor =
            z.kind === 'freeze'
              ? 0x77ddff
              : z.kind === 'rage'
                ? 0xe879f9
                : z.kind === 'magma'
                  ? 0xff4500
                  : 0x44ff55;
          const discColor =
            z.kind === 'freeze'
              ? 0x38bdf8
              : z.kind === 'rage'
                ? 0xc026d3
                : z.kind === 'magma'
                  ? 0xffae00
                  : 0x22c55e;
          const ringMat = new THREE.MeshBasicMaterial({
            color: ringColor,
            transparent: true,
            opacity: z.kind === 'magma' ? 0.88 : 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide
          });
          const discMat = new THREE.MeshBasicMaterial({
            color: discColor,
            transparent: true,
            opacity: z.kind === 'magma' ? 0.38 : z.kind === 'poison' ? 0.22 : 0.14,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide
          });
          const ring = new THREE.Mesh(this.spellZoneRingGeo, ringMat);
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = 0.6;
          ring.scale.set(zRadius, zRadius, 1);
          ring.renderOrder = 3;

          const disc = new THREE.Mesh(this.spellZoneDiscGeo, discMat);
          disc.rotation.x = -Math.PI / 2;
          disc.position.y = 0.45;
          disc.scale.set(zRadius * 0.96, zRadius * 0.96, 1);
          disc.renderOrder = 2;

          group.add(disc, ring);

          const crystals: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; baseScale: number }> = [];
          if (z.kind === 'freeze') {
            for (let c = 0; c < 7; c++) {
              const ang = (Math.PI * 2 * c) / 7 + (c % 2) * 0.2;
              const cr = zRadius * (0.62 + (c % 3) * 0.14);
              const cMat = new THREE.MeshBasicMaterial({
                color: c % 2 === 0 ? 0x77ddff : 0xe0f2fe,
                transparent: true,
                opacity: 0.82,
                blending: THREE.AdditiveBlending,
                depthWrite: false
              });
              const cMesh = new THREE.Mesh(this.frostCrystalGeo, cMat);
              const baseScale = 3.2 + (c % 3) * 1.1;
              cMesh.position.set(Math.cos(ang) * cr, baseScale * 0.75, Math.sin(ang) * cr);
              cMesh.rotation.set(c % 2 === 0 ? 0.22 : -0.18, ang, 0.14);
              cMesh.scale.setScalar(baseScale);
              cMesh.renderOrder = 6;
              group.add(cMesh);
              crystals.push({ mesh: cMesh, mat: cMat, baseScale });
            }
          }

          group.position.set(z.x, 0, z.y);
          this.scene.add(group);
          zoneObj = {
            kind: z.kind,
            group,
            ringMat,
            discMat,
            crystals,
            particleAccum: 0,
            radius: zRadius
          };
          this.activeSpellZones.set(z.id, zoneObj);
        }

        const remaining = Math.max(0, zDuration - zElapsed);
        const fadeIn = Math.min(1, zElapsed / (z.kind === 'magma' ? 0.10 : 0.18));
        const fadeOut = Math.min(1, remaining / (z.kind === 'magma' ? 0.35 : 0.45));
        const fade = Math.max(0, Math.min(fadeIn, fadeOut));
        const pulse = 0.5 + 0.5 * Math.sin(time * (z.kind === 'magma' ? 9.5 : z.kind === 'rage' ? 7.2 : 4.2) + z.id);

        if (z.kind === 'magma') {
          zoneObj.ringMat.opacity = (0.68 + 0.30 * pulse) * fade;
          zoneObj.discMat.opacity = (0.30 + 0.18 * pulse) * fade;
          zoneObj.group.scale.setScalar(0.95 + 0.06 * pulse);
        } else if (z.kind === 'rage') {
          zoneObj.ringMat.opacity = (0.52 + 0.34 * pulse) * fade;
          zoneObj.discMat.opacity = (0.12 + 0.10 * pulse) * fade;
          zoneObj.group.scale.setScalar(0.97 + 0.04 * pulse);
        } else if (z.kind === 'freeze') {
          zoneObj.ringMat.opacity = (0.62 + 0.20 * pulse) * fade;
          zoneObj.discMat.opacity = (0.14 + 0.05 * pulse) * fade;
          for (const cr of zoneObj.crystals) {
            cr.mat.opacity = 0.80 * fade;
            cr.mesh.scale.setScalar(cr.baseScale * (0.85 + 0.15 * fadeIn));
          }
        } else {
          zoneObj.ringMat.opacity = (0.48 + 0.22 * pulse) * fade;
          zoneObj.discMat.opacity = (0.18 + 0.08 * pulse) * fade;
        }

        zoneObj.particleAccum += dt;
        const emitStep = z.kind === 'magma' ? 0.042 : z.kind === 'poison' ? 0.075 : 0.085;
        while (zoneObj.particleAccum >= emitStep) {
          zoneObj.particleAccum -= emitStep;
          if (this.arcaneParticles.length < 180 && fade > 0.12) {
            const ang = Math.random() * Math.PI * 2;
            const dist = Math.sqrt(Math.random()) * zRadius * 0.88;
            const px = z.x + Math.cos(ang) * dist;
            const pz = z.y + Math.sin(ang) * dist;
            const col =
              z.kind === 'magma'
                ? Math.random() < 0.45
                  ? 0xff4500
                  : Math.random() < 0.75
                    ? 0xffae00
                    : 0xfef08a
                : z.kind === 'freeze'
                  ? Math.random() < 0.5
                    ? 0x77ddff
                    : 0xe0f2fe
                  : z.kind === 'rage'
                    ? Math.random() < 0.5
                      ? 0xe879f9
                      : 0xd946ef
                    : Math.random() < 0.5
                      ? 0x44ff55
                      : 0x86efac;
            const mat = new THREE.MeshBasicMaterial({
              color: col,
              transparent: true,
              opacity: 0.90,
              blending: THREE.AdditiveBlending,
              depthWrite: false
            });
            const mesh = new THREE.Mesh(this.arcaneCoreGeo, mat);
            const s =
              z.kind === 'magma'
                ? 1.15 + Math.random() * 1.4
                : z.kind === 'poison'
                  ? 1.5 + Math.random() * 1.6
                  : 1.0 + Math.random() * 1.1;
            mesh.position.set(px, 2 + Math.random() * 3, pz);
            mesh.scale.setScalar(s);
            mesh.renderOrder = 14;
            this.scene.add(mesh);
            this.arcaneParticles.push({
              mesh,
              mat,
              vx: (Math.random() - 0.5) * (z.kind === 'magma' ? 14 : z.kind === 'poison' ? 10 : 6),
              vy:
                z.kind === 'magma'
                  ? 32 + Math.random() * 26
                  : z.kind === 'rage'
                    ? 24 + Math.random() * 18
                    : z.kind === 'poison'
                      ? 10 + Math.random() * 12
                      : 8 + Math.random() * 10,
              vz: (Math.random() - 0.5) * (z.kind === 'magma' ? 14 : z.kind === 'poison' ? 10 : 6),
              gravity: z.kind === 'magma' ? 18 : z.kind === 'rage' ? -6 : 0,
              life: z.kind === 'magma' ? 0.48 : z.kind === 'rage' ? 0.52 : 0.62,
              maxLife: z.kind === 'magma' ? 0.48 : 0.62,
              baseScale: s
            });
          }
        }
      }

      for (const [id, zObj] of this.activeSpellZones.entries()) {
        if (!seenZoneIds.has(id)) {
          this.scene.remove(zObj.group);
          zObj.ringMat.dispose();
          zObj.discMat.dispose();
          for (const cr of zObj.crystals) cr.mat.dispose();
          this.activeSpellZones.delete(id);
        }
      }

      for (let i = this.activeLightningBolts.length - 1; i >= 0; i--) {
        const lb = this.activeLightningBolts[i];
        lb.elapsed += dt;
        const p = lb.elapsed / lb.duration;
        if (p >= 1) {
          this.scene.remove(lb.group);
          for (const m of lb.materials) m.dispose();
          for (const g of lb.geometries) g.dispose();
          this.activeLightningBolts.splice(i, 1);
          continue;
        }
        const flicker = p < 0.25 ? 1 : Math.max(0, 1 - (p - 0.25) / 0.75) * (0.7 + 0.3 * Math.sin(p * 42));
        for (const m of lb.materials) {
          if (m && 'opacity' in m) {
            (m as THREE.MeshBasicMaterial).opacity = flicker;
          }
        }
      }
    } catch (err) {
      console.error('Error updating active 3D spells:', err);
    }

    for (let i = this.arcaneParticles.length - 1; i >= 0; i--) {
      const pt = this.arcaneParticles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        pt.mat.dispose();
        this.arcaneParticles.splice(i, 1);
        continue;
      }
      const ratio = pt.life / pt.maxLife;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      pt.vx *= 0.94;
      pt.vz *= 0.94;
      const g = pt.gravity !== undefined ? pt.gravity : 28;
      pt.vy -= g * dt;
      pt.mesh.scale.setScalar(Math.max(0.15, pt.baseScale * ratio));
      pt.mat.opacity = Math.min(0.95, ratio * 1.15);
    }

    for (let i = this.arcaneImpactBursts.length - 1; i >= 0; i--) {
      const b = this.arcaneImpactBursts[i];
      b.elapsed += dt;
      const p = b.elapsed / b.duration;
      if (p >= 1) {
        this.scene.remove(b.ring);
        this.scene.remove(b.flash);
        b.ringMat.dispose();
        b.flashMat.dispose();
        this.arcaneImpactBursts.splice(i, 1);
        continue;
      }
      const easeOut = 1 - Math.pow(1 - p, 2.2);
      b.ring.scale.setScalar(b.baseScale * (0.28 + 0.95 * easeOut));
      b.ringMat.opacity = Math.max(0, (1 - p) * 0.95);
      const flashScale = p < 0.25 ? (2.8 + 5.6 * (p / 0.25)) : (8.4 * (1 - (p - 0.25) / 0.75));
      b.flash.scale.setScalar(Math.max(0.1, flashScale));
      b.flashMat.opacity = Math.max(0, 1 - p * 1.35);
    }

    for (let i = this.volcanicParticles.length - 1; i >= 0; i--) {
      const vp = this.volcanicParticles[i];
      vp.life -= dt;
      if (vp.life <= 0) {
        this.scene.remove(vp.mesh);
        vp.mat.dispose();
        this.volcanicParticles.splice(i, 1);
        continue;
      }
      const ratio = vp.life / vp.maxLife;
      vp.mesh.position.x += vp.vx * dt;
      vp.mesh.position.y += vp.vy * dt;
      vp.mesh.position.z += vp.vz * dt;
      vp.vx *= 0.94;
      vp.vz *= 0.94;
      if (vp.isSmoke) {
        vp.mesh.scale.setScalar(vp.baseScale * (0.85 + (1 - ratio) * 1.45));
        vp.mat.opacity = 0.40 * ratio;
      } else {
        vp.mesh.scale.setScalar(Math.max(0.12, vp.baseScale * (0.35 + 0.65 * ratio)));
        vp.mat.opacity = Math.min(0.95, ratio * 1.15);
      }
    }

    this._stepJuiceFx(dt);

    this.renderer.render(this.scene, this.camera);
    this.hadRendered3D = true;
  }

  public spawnDeployDust(x: number, y: number, isHeavyStoneGolem = false): void {
    const count = isHeavyStoneGolem ? 8 : 7;
    for (let i = 0; i < count; i++) {
      const slot = this.juiceDustPool[this.juiceDustCursor];
      this.juiceDustCursor = (this.juiceDustCursor + 1) % MAX_JUICE_DUST;
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = (isHeavyStoneGolem ? 36 : 24) + Math.random() * 14;
      const startDist = isHeavyStoneGolem ? 8 : 4;
      slot.active = true;
      slot.x = x + Math.cos(ang) * startDist;
      slot.y = 0.12;
      slot.z = y + Math.sin(ang) * startDist;
      slot.vx = Math.cos(ang) * speed;
      slot.vz = Math.sin(ang) * speed;
      slot.baseScale = (isHeavyStoneGolem ? 3.2 : 2.1) + Math.random() * 1.2;
      slot.elapsed = 0;
      slot.duration = 0.45;
      if (this.juiceDustInstanced) {
        const c = i % 3 === 0 ? DUST_COLOR_C : (i % 2 === 0 ? DUST_COLOR_A : DUST_COLOR_B);
        const slotIdx = (this.juiceDustCursor + MAX_JUICE_DUST - 1) % MAX_JUICE_DUST;
        this.juiceDustInstanced.setColorAt(slotIdx, c);
      }
    }
    if (this.juiceDustInstanced?.instanceColor) {
      this.juiceDustInstanced.instanceColor.needsUpdate = true;
    }

    if (isHeavyStoneGolem) {
      this._spawnJuiceRing(x, 0.08, y, 8, 36, 0xe7dec8, 0.68, 0.45);
    }
  }

  public spawnElixirDrops(x: number, y: number, count = 5): void {
    for (let i = 0; i < count; i++) {
      const slotIdx = this.juiceElixirCursor;
      const slot = this.juiceElixirPool[slotIdx];
      this.juiceElixirCursor = (this.juiceElixirCursor + 1) % MAX_JUICE_ELIXIR;
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
      const horiz = 18 + Math.random() * 24;
      slot.active = true;
      slot.x = x + (Math.random() - 0.5) * 6;
      slot.y = 3.5;
      slot.z = y + (Math.random() - 0.5) * 6;
      slot.vx = Math.cos(ang) * horiz;
      slot.vy = 56 + Math.random() * 26;
      slot.vz = Math.sin(ang) * horiz;
      slot.baseScale = 1.9 + Math.random() * 0.7;
      slot.elapsed = 0;
      slot.duration = 0.6;
      if (this.juiceElixirInstanced) {
        this.juiceElixirInstanced.setColorAt(slotIdx, i % 2 === 0 ? ELIXIR_DROP_COLOR_A : ELIXIR_DROP_COLOR_B);
      }
    }
    if (this.juiceElixirInstanced?.instanceColor) {
      this.juiceElixirInstanced.instanceColor.needsUpdate = true;
    }
  }

  public spawnStoneGolemShockwave(x: number, y: number, team: 'blue' | 'red'): void {
    const colorHex = team === 'blue' ? 0x38bdf8 : 0xf97316;
    this._spawnJuiceRing(x, 0.05, y, 5, 38, colorHex, 0.92, 0.3);
    this._spawnJuiceRing(x, 0.06, y, 3, 24, 0xfef08a, 0.75, 0.22);
  }

  public spawnMagmaColossusShockwave(x: number, y: number, radiusPx = 44): void {
    const outerScale = Math.max(42, radiusPx * 1.12);
    this._spawnJuiceRing(x, 0.05, y, 6, outerScale, 0xff8c24, 0.96, 0.38);
    this._spawnJuiceRing(x, 0.06, y, 3.5, outerScale * 0.68, 0xfef08a, 0.88, 0.28);
  }

  public triggerChestnutImpact(x: number, y: number, radiusPx = 32): void {
    const endScale = Math.max(30, radiusPx * 1.05);
    this._spawnJuiceRing(x, 0.05, y, 4, endScale, 0x84cc16, 0.95, 0.34);
    this._spawnJuiceRing(x, 0.06, y, 2.5, endScale * 0.65, 0xfacc15, 0.80, 0.24);

    const spikeCount = 12;
    let colorDirty = false;
    for (let i = 0; i < spikeCount; i++) {
      const slotIdx = this.chestnutSpikeCursor;
      const slot = this.chestnutSpikePool[slotIdx];
      this.chestnutSpikeCursor = (this.chestnutSpikeCursor + 1) % MAX_CHESTNUT_SPIKES;

      const ang = (Math.PI * 2 * i) / spikeCount + (Math.random() - 0.5) * 0.22;
      const horiz = 52 + Math.random() * 34;
      slot.active = true;
      slot.x = x + Math.cos(ang) * 2.5;
      slot.y = 3.2;
      slot.z = y + Math.sin(ang) * 2.5;
      slot.vx = Math.cos(ang) * horiz;
      slot.vy = 62 + Math.random() * 38;
      slot.vz = Math.sin(ang) * horiz;
      slot.scale = 1.15 + Math.random() * 0.45;
      slot.elapsed = 0;
      slot.duration = 0.56 + Math.random() * 0.14;
      if (this.chestnutSpikeInstanced) {
        this.chestnutSpikeInstanced.setColorAt(slotIdx, CHESTNUT_SPIKE_COLORS[i % CHESTNUT_SPIKE_COLORS.length]);
        colorDirty = true;
      }
    }
    if (colorDirty && this.chestnutSpikeInstanced?.instanceColor) {
      this.chestnutSpikeInstanced.instanceColor.needsUpdate = true;
    }
  }

  private _spawnJuiceRing(
    x: number,
    y: number,
    z: number,
    startScale: number,
    endScale: number,
    colorHex: number,
    baseOpacity: number,
    duration: number
  ): void {
    const slot = this.juiceRingPool[this.juiceRingCursor];
    this.juiceRingCursor = (this.juiceRingCursor + 1) % MAX_JUICE_RINGS;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.baseOpacity = baseOpacity;
    slot.elapsed = 0;
    slot.duration = duration;
    if (slot.mat) {
      slot.mat.color.setHex(colorHex);
      slot.mat.opacity = baseOpacity;
    }
    if (slot.mesh) {
      slot.mesh.visible = true;
      slot.mesh.position.set(x, y, z);
      slot.mesh.scale.setScalar(startScale);
    }
  }

  private _stepJuiceFx(dt: number): void {
    if (this.juiceDustInstanced) {
      let dirty = false;
      for (let i = 0; i < MAX_JUICE_DUST; i++) {
        const d = this.juiceDustPool[i];
        if (!d.active) continue;
        dirty = true;
        d.elapsed += dt;
        const p = d.elapsed / d.duration;
        if (p >= 1) {
          d.active = false;
          this.juiceDustInstanced.setMatrixAt(i, _zeroMat);
          continue;
        }
        d.x += d.vx * dt;
        d.z += d.vz * dt;
        d.vx *= 0.92;
        d.vz *= 0.92;
        const sc = Math.max(0.05, d.baseScale * (1 - p));
        _fxPos.set(d.x, d.y, d.z);
        _fxQuat.identity();
        _fxScale.set(sc, sc * 0.78, sc);
        _fxMat.compose(_fxPos, _fxQuat, _fxScale);
        this.juiceDustInstanced.setMatrixAt(i, _fxMat);
      }
      if (dirty) {
        this.juiceDustInstanced.instanceMatrix.needsUpdate = true;
      }
    }

    if (this.juiceElixirInstanced) {
      let dirty = false;
      for (let i = 0; i < MAX_JUICE_ELIXIR; i++) {
        const e = this.juiceElixirPool[i];
        if (!e.active) continue;
        dirty = true;
        e.elapsed += dt;
        const p = e.elapsed / e.duration;
        if (p >= 1) {
          e.active = false;
          this.juiceElixirInstanced.setMatrixAt(i, _zeroMat);
          continue;
        }
        e.vy -= 255 * dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.z += e.vz * dt;
        if (e.y < 0.8) {
          e.y = 0.8;
          e.vy = Math.abs(e.vy) * 0.35;
          e.vx *= 0.72;
          e.vz *= 0.72;
        }
        const fade = p < 0.65 ? 1 : Math.max(0, 1 - (p - 0.65) / 0.35);
        const sc = Math.max(0.05, e.baseScale * fade);
        _fxPos.set(e.x, e.y, e.z);
        _fxQuat.identity();
        _fxScale.set(sc, sc, sc);
        _fxMat.compose(_fxPos, _fxQuat, _fxScale);
        this.juiceElixirInstanced.setMatrixAt(i, _fxMat);
      }
      if (dirty) {
        this.juiceElixirInstanced.instanceMatrix.needsUpdate = true;
      }
    }

    for (let i = 0; i < MAX_JUICE_RINGS; i++) {
      const r = this.juiceRingPool[i];
      if (!r.active || !r.mesh || !r.mat) continue;
      r.elapsed += dt;
      const p = r.elapsed / r.duration;
      if (p >= 1) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const easeOut = 1 - Math.pow(1 - p, 2.4);
      const sc = THREE.MathUtils.lerp(r.startScale, r.endScale, easeOut);
      r.mesh.position.set(r.x, r.y, r.z);
      r.mesh.scale.setScalar(sc);
      r.mat.opacity = Math.max(0, r.baseOpacity * (1 - p));
    }

    if (this.stoneGravelInstanced) {
      let dirty = false;
      for (let i = 0; i < MAX_STONE_GRAVEL; i++) {
        const g = this.stoneGravelPool[i];
        if (!g.active) continue;
        dirty = true;
        g.vy -= g.gravity * dt;
        g.x += g.vx * dt;
        g.y += g.vy * dt;
        g.z += g.vz * dt;
        if (g.y <= g.groundY) {
          g.active = false;
          this.stoneGravelInstanced.setMatrixAt(i, _zeroMat);
          continue;
        }
        g.rx += g.vrx * dt;
        g.ry += g.vry * dt;
        g.rz += g.vrz * dt;
        _fxPos.set(g.x, g.y, g.z);
        _fxEuler.set(g.rx, g.ry, g.rz);
        _fxQuat.setFromEuler(_fxEuler);
        _fxScale.set(g.scale, g.scale * 0.85, g.scale * 0.92);
        _fxMat.compose(_fxPos, _fxQuat, _fxScale);
        this.stoneGravelInstanced.setMatrixAt(i, _fxMat);
      }
      if (dirty) {
        this.stoneGravelInstanced.instanceMatrix.needsUpdate = true;
      }
    }

    if (this.stoneDustInstanced) {
      let dirty = false;
      for (let i = 0; i < MAX_STONE_DUST_MOTES; i++) {
        const m = this.stoneDustPool[i];
        if (!m.active) continue;
        dirty = true;
        m.elapsed += dt;
        const p = m.elapsed / m.duration;
        if (p >= 1 || m.y <= 0.02) {
          m.active = false;
          this.stoneDustInstanced.setMatrixAt(i, _zeroMat);
          continue;
        }
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.z += m.vz * dt;
        m.vx *= 0.94;
        m.vz *= 0.94;
        const fadeScale = Math.max(0.01, m.baseScale * (1 - p));
        _fxPos.set(m.x, m.y, m.z);
        _fxQuat.identity();
        _fxScale.setScalar(fadeScale);
        _fxMat.compose(_fxPos, _fxQuat, _fxScale);
        this.stoneDustInstanced.setMatrixAt(i, _fxMat);
      }
      if (dirty) {
        this.stoneDustInstanced.instanceMatrix.needsUpdate = true;
      }
    }

    if (this.chestnutSpikeInstanced) {
      let dirty = false;
      for (let i = 0; i < MAX_CHESTNUT_SPIKES; i++) {
        const sp = this.chestnutSpikePool[i];
        if (!sp.active) continue;
        dirty = true;
        sp.elapsed += dt;
        const p = sp.elapsed / sp.duration;
        sp.vy -= 285 * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.z += sp.vz * dt;
        if (p >= 1 || sp.y <= 0.05) {
          sp.active = false;
          this.chestnutSpikeInstanced.setMatrixAt(i, _zeroMat);
          continue;
        }
        _fxPos.set(sp.x, sp.y, sp.z);
        _fxDir.set(sp.vx, sp.vy, sp.vz);
        if (_fxDir.lengthSq() > 1e-5) {
          _fxDir.normalize();
          _fxQuat.setFromUnitVectors(_fxUp, _fxDir);
        } else {
          _fxQuat.identity();
        }
        const fadeScale = Math.max(0.1, sp.scale * (p < 0.75 ? 1 : 1 - (p - 0.75) / 0.25));
        _fxScale.setScalar(fadeScale);
        _fxMat.compose(_fxPos, _fxQuat, _fxScale);
        this.chestnutSpikeInstanced.setMatrixAt(i, _fxMat);
      }
      if (dirty) {
        this.chestnutSpikeInstanced.instanceMatrix.needsUpdate = true;
      }
    }
  }

  private _spawnStoneGravel(
    entry: ActiveUnitEntry,
    unitHeight3d: number,
    aspectCorrX: number,
    count: number,
    burstMode: boolean
  ): void {
    const sinYaw = Math.sin(entry.yaw);
    const cosYaw = Math.cos(entry.yaw);
    const baseX = entry.root.position.x;
    const baseY = entry.root.position.y;
    const baseZ = entry.root.position.z;
    const scaleX = unitHeight3d * aspectCorrX;
    let gravelColorDirty = false;
    let dustColorDirty = false;

    for (let k = 0; k < count; k++) {
      // Random origin around shoulder joints, back, and arms (normalized y ~0.24..0.45)
      const fromShoulderOrArm = Math.random() < 0.55;
      let lx = 0;
      let ly = 0;
      let lz = 0;
      if (fromShoulderOrArm) {
        const side = Math.random() < 0.5 ? -1 : 1;
        lx = side * (0.14 + Math.random() * 0.13);
        ly = 0.24 + Math.random() * 0.20;
        lz = (Math.random() - 0.5) * 0.14;
      } else {
        lx = (Math.random() - 0.5) * 0.30;
        ly = 0.32 + Math.random() * 0.13;
        lz = -0.14 + Math.random() * 0.14;
      }

      const wx = (lx * cosYaw + lz * sinYaw) * scaleX;
      const wz = (-lx * sinYaw + lz * cosYaw) * scaleX;
      const outDirX = Math.abs(lx) > 0.02 ? Math.sign(lx) : (Math.random() < 0.5 ? -1 : 1);

      if (this.stoneGravelInstanced) {
        const idx = this.stoneGravelCursor;
        const slot = this.stoneGravelPool[idx];
        this.stoneGravelCursor = (this.stoneGravelCursor + 1) % MAX_STONE_GRAVEL;

        const sizeNorm = 0.018 + Math.random() * 0.017;
        const localVx = outDirX * (burstMode ? 0.22 + Math.random() * 0.34 : 0.05 + Math.random() * 0.14);
        const localVz = (Math.random() - 0.65) * (burstMode ? 0.45 : 0.16);

        slot.active = true;
        slot.x = baseX + wx;
        slot.y = baseY + ly * unitHeight3d;
        slot.z = baseZ + wz;
        slot.vx = (localVx * cosYaw + localVz * sinYaw) * scaleX;
        slot.vy = (burstMode ? 0.25 + Math.random() * 0.55 : -0.10 + Math.random() * 0.18) * unitHeight3d;
        slot.vz = (-localVx * sinYaw + localVz * cosYaw) * scaleX;
        slot.rx = Math.random() * Math.PI * 2;
        slot.ry = Math.random() * Math.PI * 2;
        slot.rz = Math.random() * Math.PI * 2;
        slot.vrx = (Math.random() - 0.5) * 9;
        slot.vry = (Math.random() - 0.5) * 9;
        slot.vrz = (Math.random() - 0.5) * 9;
        slot.scale = sizeNorm * unitHeight3d;
        slot.groundY = 0.02 * unitHeight3d;
        slot.gravity = 7.2 * unitHeight3d;

        const color = STONE_GRAVEL_COLORS[(idx + k) % STONE_GRAVEL_COLORS.length];
        this.stoneGravelInstanced.setColorAt(idx, color);
        gravelColorDirty = true;
      }

      if (this.stoneDustInstanced) {
        const dIdx = this.stoneDustCursor;
        const dSlot = this.stoneDustPool[dIdx];
        this.stoneDustCursor = (this.stoneDustCursor + 1) % MAX_STONE_DUST_MOTES;

        const localDustVx = outDirX * (0.04 + Math.random() * 0.10);
        const localDustVz = (Math.random() - 0.5) * 0.12;
        dSlot.active = true;
        dSlot.x = baseX + wx + (Math.random() - 0.5) * 1.4;
        dSlot.y = baseY + ly * unitHeight3d;
        dSlot.z = baseZ + wz + (Math.random() - 0.5) * 1.4;
        dSlot.vx = (localDustVx * cosYaw + localDustVz * sinYaw) * scaleX;
        dSlot.vy = -(0.22 + Math.random() * 0.24) * unitHeight3d;
        dSlot.vz = (-localDustVx * sinYaw + localDustVz * cosYaw) * scaleX;
        dSlot.baseScale = (0.014 + Math.random() * 0.014) * unitHeight3d;
        dSlot.elapsed = 0;
        dSlot.duration = 0.42 + Math.random() * 0.22;

        const dColor = STONE_DUST_MOTE_COLORS[(dIdx + k) % STONE_DUST_MOTE_COLORS.length];
        this.stoneDustInstanced.setColorAt(dIdx, dColor);
        dustColorDirty = true;
      }
    }

    if (gravelColorDirty && this.stoneGravelInstanced?.instanceColor) {
      this.stoneGravelInstanced.instanceColor.needsUpdate = true;
    }
    if (dustColorDirty && this.stoneDustInstanced?.instanceColor) {
      this.stoneDustInstanced.instanceColor.needsUpdate = true;
    }
  }

  private _spawnStoneFootstepDust(
    entry: ActiveUnitEntry,
    footSide: 1 | -1,
    unitHeight3d: number,
    aspectCorrX: number
  ): void {
    const sinYaw = Math.sin(entry.yaw);
    const cosYaw = Math.cos(entry.yaw);
    const scaleX = unitHeight3d * aspectCorrX;
    const lx = footSide * 0.16;
    const lz = 0.10;
    const footX = entry.root.position.x + (lx * cosYaw + lz * sinYaw) * scaleX;
    const footZ = entry.root.position.z + (-lx * sinYaw + lz * cosYaw) * scaleX;

    const puffCount = 4;
    for (let i = 0; i < puffCount; i++) {
      const slotIdx = this.juiceDustCursor;
      const slot = this.juiceDustPool[slotIdx];
      this.juiceDustCursor = (this.juiceDustCursor + 1) % MAX_JUICE_DUST;
      const ang = (Math.PI * 2 * i) / puffCount + (Math.random() - 0.5) * 0.7;
      const spd = 12 + Math.random() * 10;
      slot.active = true;
      slot.x = footX + Math.cos(ang) * 2.2;
      slot.y = 0.12;
      slot.z = footZ + Math.sin(ang) * 2.2;
      slot.vx = Math.cos(ang) * spd;
      slot.vz = Math.sin(ang) * spd;
      slot.baseScale = 1.45 + Math.random() * 0.65;
      slot.elapsed = 0;
      slot.duration = 0.30 + Math.random() * 0.08;
      if (this.juiceDustInstanced) {
        this.juiceDustInstanced.setColorAt(slotIdx, i % 2 === 0 ? STONE_FOOT_DUST_A : STONE_FOOT_DUST_B);
      }
    }
    if (this.juiceDustInstanced?.instanceColor) {
      this.juiceDustInstanced.instanceColor.needsUpdate = true;
    }
  }

  private _stepStoneGolemGravelEmitter(
    entry: ActiveUnitEntry,
    u: UnitSyncInput,
    dt: number,
    unitHeight3d: number,
    aspectCorrX: number,
    isNewDamageHit: boolean
  ): void {
    const isAttacking = u.attackProgress >= 0 && !u.stunned;
    const inStrike = isAttacking && u.attackProgress >= 0.45 && u.attackProgress <= 0.78;
    const isWalking = u.isMoving && u.dropLanded && !isAttacking && !u.stunned;

    if (isWalking) {
      const walkPhase = u.walkDist * STONE_GOLEM_STRIDE_MULT;
      const halfStep = Math.floor((walkPhase - Math.PI * 0.5) / Math.PI);
      if (entry.lastFootHalfStep === undefined) {
        entry.lastFootHalfStep = halfStep;
      } else if (halfStep !== entry.lastFootHalfStep) {
        entry.lastFootHalfStep = halfStep;
        const footSide: 1 | -1 = Math.abs(halfStep % 2) === 0 ? 1 : -1;
        this._spawnStoneFootstepDust(entry, footSide, unitHeight3d, aspectCorrX);
      }
    } else {
      entry.lastFootHalfStep = undefined;
    }

    if (!isAttacking) {
      entry.gravelImpactFired = false;
    } else if (u.attackProgress >= 0.68 && !entry.gravelImpactFired) {
      entry.gravelImpactFired = true;
      entry.punchFlashTimer = 0.18;
      this._spawnStoneGravel(entry, unitHeight3d, aspectCorrX, 3, true);
    }

    if (isNewDamageHit) {
      const dmgCount = Math.random() < 0.45 ? 3 : 2;
      this._spawnStoneGravel(entry, unitHeight3d, aspectCorrX, dmgCount, true);
      entry.gravelTimer = Math.min(entry.gravelTimer ?? 0.2, 0.12);
    }

    const rateMult = inStrike ? 1.8 : 1.0;
    entry.gravelTimer = (entry.gravelTimer ?? (0.15 + Math.random() * 0.10)) - dt * rateMult;
    if (entry.gravelTimer <= 0) {
      entry.gravelTimer = 0.15 + Math.random() * 0.10;
      const count = Math.random() < 0.35 ? 2 : 1;
      this._spawnStoneGravel(entry, unitHeight3d, aspectCorrX, count, inStrike);
    }
  }

  private _applyAttackBonePose(
    rig: AttackBoneRig,
    blend: number,
    spineX: number,
    shoulderZ: number,
    armRaiseX: number,
    armSpreadZ: number,
    forearmCurlX: number
  ): void {
    const spineShare = rig.spines.length > 0 ? spineX / rig.spines.length : 0;
    for (const s of rig.spines) {
      _qDeltaX.setFromAxisAngle(_axisX, spineShare);
      _qTarget.copy(s.restQuat).multiply(_qDeltaX);
      s.bone.quaternion.slerp(_qTarget, blend);
    }

    for (const sh of rig.shoulders) {
      const sign = sh.side !== 0 ? sh.side : 1;
      _qDeltaZ.setFromAxisAngle(_axisZ, shoulderZ * sign);
      _qTarget.copy(sh.restQuat).multiply(_qDeltaZ);
      sh.bone.quaternion.slerp(_qTarget, blend);
    }

    for (const arm of rig.upperArms) {
      const sign = arm.side !== 0 ? arm.side : 1;
      _qDeltaX.setFromAxisAngle(_axisX, armRaiseX);
      _qDeltaZ.setFromAxisAngle(_axisZ, armSpreadZ * sign);
      _qTarget.copy(arm.restQuat).multiply(_qDeltaX).multiply(_qDeltaZ);
      arm.bone.quaternion.slerp(_qTarget, blend);
    }

    for (const fa of rig.forearms) {
      _qDeltaX.setFromAxisAngle(_axisX, forearmCurlX);
      _qTarget.copy(fa.restQuat).multiply(_qDeltaX);
      fa.bone.quaternion.slerp(_qTarget, blend);
    }
  }

  /**
   * Drives Gólem Rúnico's real skeleton with locked body/root alignment & smooth THREE.MathUtils.lerp arm motion:
   * - Main container rotation.y points strictly at Math.atan2(dx, dz) with ZERO extra walk/attack yaw (rigYawY = 0).
   * - Central bones (root, pelvis, spine, body_1, body_2, neck, head, or |x| ≈ 0) are strictly excluded from ANY
   *   closing angle or lateral sway — their rotations remain locked facing straight forward.
   * - Only the 4 upper-half lateral arm bones (_l / _r) receive the ±0.28 rad inward hip-tuck offset, smooth
   *   sinusoidal pendulum swing in WALK, and fluid lateral sweeping slap in ATTACK.
   * - NEVER modifies bone.position or bone.scale.
   */
  private _updateRunicUnitAnimation(
    entry: ActiveUnitEntry,
    u: UnitSyncInput,
    dt: number,
    time: number
  ): {
    rigPitchX: number;
    rigYawY: number;
    rigRollZ: number;
    rigBobY: number;
    rigLungeZ: number;
    sx: number;
    sy: number;
    sz: number;
    glowBoost: number;
  } {
    const isAttacking = u.attackProgress >= 0;

    // Alternate sweeping hand (right <-> left) at the start of every new attack swing
    if (isAttacking && (entry.prevAttackProgress < 0 || u.attackProgress < entry.prevAttackProgress - 0.3)) {
      entry.punchSide = entry.punchSide === 1 ? -1 : 1;
    }
    entry.prevAttackProgress = u.attackProgress;

    // 1. Advance Take 001 clip continuously as the stable base animation
    if (entry.mixer && entry.walkAction) {
      entry.walkAction.setEffectiveWeight(1.0);
      entry.walkAction.timeScale = u.stunned ? 0 : 1.0;
      entry.mixer.update(dt);
    }

    const smoothAlpha = Math.min(1, Math.max(0.01, dt * 10));
    const targetWalkBlend = !isAttacking && u.isMoving && u.dropLanded && !u.stunned ? 1.0 : 0.0;
    entry.walkWeight = THREE.MathUtils.lerp(entry.walkWeight, targetWalkBlend, smoothAlpha);

    const targetAttackBlend = isAttacking ? 1.0 : 0.0;
    entry.attackBlend = THREE.MathUtils.lerp(entry.attackBlend, targetAttackBlend, Math.min(1, dt * 12));

    // Strictly lock torso & rig orientation straight forward (ZERO lateral body/root yaw, ZERO pitch, ZERO roll)
    const rigPitchX = 0;
    const rigYawY = 0;
    const rigRollZ = 0;
    const rigBobY = 0;
    let targetRigLungeZ = 0;
    let targetSx = 1;
    let targetSy = 1;
    let targetSz = 1;
    let glowBoost = 1.0;

    const r = entry.runicBones;
    if (!r) {
      if (entry.swipeTrailMesh) entry.swipeTrailMesh.visible = false;
      return {
        rigPitchX,
        rigYawY,
        rigRollZ,
        rigBobY,
        rigLungeZ: 0,
        sx: 1,
        sy: 1,
        sz: 1,
        glowBoost
      };
    }

    // Lock non-clip central bones strictly to their straight-ahead initialQuaternion (never twisted laterally)
    for (const ch of r.centralHandles) {
      if (!ch.hasClipRotation) {
        ch.bone.quaternion.copy(ch.initialQuaternion);
      }
    }

    // Target relative angles for lateral leg bones (X stride only) & the 4 lateral upper-half arm bones (_l / _r)
    let legLX = 0;
    let legRX = 0;
    let kneeLX = 0;
    let kneeRX = 0;
    let footLX = 0;
    let footRX = 0;

    let shLX = 0;
    let shLY = 0;
    let shLZ = 0;
    let shRX = 0;
    let shRY = 0;
    let shRZ = 0;

    let hdLX = 0;
    let hdLY = 0;
    let hdLZ = 0;
    let hdRX = 0;
    let hdRY = 0;
    let hdRZ = 0;

    // 2. WALK targets: continuous sinusoidal front/back pendulum swing strictly on the 4 lateral arm bones & legs
    const wb = entry.walkWeight * (1 - entry.attackBlend * 0.92);
    if (wb > 0.005) {
      const walkPhase = u.walkDist * (u.isGolemite ? 0.35 : 0.24);
      const sinP = Math.sin(walkPhase);
      const stepCushion = 0.5 - 0.5 * Math.cos(walkPhase * 2);

      // Alternating legs: sinP > 0 => left leg forward (-X), right leg back (+X)
      legLX = -0.24 * sinP * wb;
      legRX = +0.24 * sinP * wb;

      // Smooth continuous knee flex
      kneeLX = (0.5 + 0.5 * sinP) * 0.18 * wb;
      kneeRX = (0.5 - 0.5 * sinP) * 0.18 * wb;

      // Level soles on turf
      footLX = +0.12 * sinP * wb;
      footRX = -0.12 * sinP * wb;

      // Subtle vertical step cushioning (feet remain nailed on y = 0, zero pelvis/body yaw)
      targetSy = 1 - 0.020 * stepCushion * wb;
      targetSx = 1 + 0.008 * stepCushion * wb;
      targetSz = 1 + 0.008 * stepCushion * wb;

      // Pure forward/back counter-phase pendulum swing ONLY on the 4 lateral arm bones (_l / _r)
      // Zero outward lateral splay (Z = 0) and zero body yaw (Y = 0)
      hdRX = -0.24 * sinP * wb;
      hdLX = +0.24 * sinP * wb;
      shRX = -0.16 * sinP * wb;
      shLX = +0.16 * sinP * wb;
    }

    // 3. ATTACK targets: fluid wide lateral sweeping slap strictly on the 4 lateral arm bones (body stays straight ahead)
    let swipeOpacity = 0;
    let swipeHead = 0;
    let activeArmAlpha = smoothAlpha;

    if (entry.attackBlend > 0.005) {
      const ab = entry.attackBlend;
      const p = isAttacking ? Math.max(0, Math.min(1, u.attackProgress)) : 1.0;
      const rightLeads = entry.punchSide === 1;
      const sideSign = rightLeads ? 1 : -1;

      let leadRollZ = 0;
      let leadYawY = 0;
      let leadPitchX = 0;
      let shoulderRollZ = 0;
      let shoulderYawY = 0;
      let shoulderPitchX = 0;
      let offPitchX = 0;

      if (p < 0.44) {
        // Smooth wind-up acceleration (easeInOutCubic) opening active arm outward from hip
        const t = p / 0.44;
        const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        leadRollZ = +0.72 * e;
        leadYawY = +0.48 * e;
        leadPitchX = +0.22 * e;
        shoulderRollZ = +0.32 * e;
        shoulderYawY = +0.26 * e;
        shoulderPitchX = +0.14 * e;
        offPitchX = -0.08 * e;

        targetRigLungeZ = -0.02 * e * ab;
        glowBoost = 1.0 + 0.50 * e;
      } else if (p < 0.62) {
        // Rapid sweeping slap across the front of the chest (smooth cubic whip)
        const t = (p - 0.44) / 0.18;
        const e = t * t * (3 - 2 * t);
        const whip = 1 - Math.pow(1 - t, 3);
        leadRollZ = +0.72 - 1.24 * whip;
        leadYawY = +0.48 - 1.04 * whip;
        leadPitchX = +0.22 - 0.76 * e;
        shoulderRollZ = +0.32 - 0.58 * whip;
        shoulderYawY = +0.26 - 0.56 * whip;
        shoulderPitchX = +0.14 - 0.36 * e;
        offPitchX = -0.08 + 0.20 * e;

        activeArmAlpha = Math.min(1, Math.max(smoothAlpha, dt * 16));
        targetRigLungeZ = (-0.02 + 0.09 * e) * ab;
        targetSx = 1 + 0.025 * whip * ab;
        targetSz = 1 + 0.025 * whip * ab;
        glowBoost = 1.50 + 0.55 * whip;
      } else {
        // Fluid deceleration & natural return back to arms-at-hips posture (p: 0.62 -> 1.00)
        const t = (p - 0.62) / 0.38;
        const settle = 1 - Math.pow(1 - t, 3);
        const k = 1 - settle;
        leadRollZ = -0.52 * k;
        leadYawY = -0.56 * k;
        leadPitchX = -0.54 * k;
        shoulderRollZ = -0.26 * k;
        shoulderYawY = -0.30 * k;
        shoulderPitchX = -0.22 * k;
        offPitchX = +0.12 * k;

        targetRigLungeZ = 0.07 * k * ab;
        targetSx = 1 + 0.025 * k * ab;
        targetSz = 1 + 0.025 * k * ab;
        glowBoost = 1.0 + 1.05 * k;
      }

      if (rightLeads) {
        hdRX += leadPitchX * ab;
        hdRY += leadYawY * sideSign * ab;
        hdRZ += leadRollZ * sideSign * ab;
        shRX += shoulderPitchX * ab;
        shRY += shoulderYawY * sideSign * ab;
        shRZ += shoulderRollZ * sideSign * ab;
        hdLX += offPitchX * ab;
        shLX += offPitchX * 0.4 * ab;
      } else {
        hdLX += leadPitchX * ab;
        hdLY += leadYawY * sideSign * ab;
        hdLZ += leadRollZ * sideSign * ab;
        shLX += shoulderPitchX * ab;
        shLY += shoulderYawY * sideSign * ab;
        shLZ += shoulderRollZ * sideSign * ab;
        hdRX += offPitchX * ab;
        shRX += offPitchX * 0.4 * ab;
      }

      // Curved luminous 3D swipe trail sweeps across the front arc from p = 0.43 -> 0.88
      if (p >= 0.43 && p <= 0.88) {
        const swipeT = (p - 0.43) / 0.45;
        swipeHead = 0.08 + Math.pow(swipeT, 0.62) * 1.32;
        const fadeIn = Math.min(1, swipeT / 0.14);
        const fadeOut = swipeT > 0.36 ? Math.max(0, 1 - (swipeT - 0.36) / 0.64) : 1;
        swipeOpacity = fadeIn * fadeOut * ab;
      }
    } else if (u.dropLanded && entry.walkWeight < 0.05) {
      const pulse = 0.95 + 0.05 * Math.sin(time * 2.6 + u.id);
      glowBoost = pulse;
    }

    // 4. Smoothly interpolate lateral leg & arm bones with THREE.MathUtils.lerp (central bones NEVER touched!)
    const handLAlpha = isAttacking && entry.punchSide === -1 ? activeArmAlpha : smoothAlpha;
    const handRAlpha = isAttacking && entry.punchSide === 1 ? activeArmAlpha : smoothAlpha;
    const armMaxCap = entry.attackBlend > 0.05 ? MAX_RUNIC_SLAP_RAD : MAX_RUNIC_WALK_DELTA_RAD;
    const shMaxCap = entry.attackBlend > 0.05 ? MAX_RUNIC_BONE_DELTA_RAD : MAX_RUNIC_WALK_DELTA_RAD;

    stepRunicBoneLerp(r.legL, legLX, 0, 0, smoothAlpha, MAX_RUNIC_WALK_DELTA_RAD);
    stepRunicBoneLerp(r.legR, legRX, 0, 0, smoothAlpha, MAX_RUNIC_WALK_DELTA_RAD);
    stepRunicBoneLerp(r.kneeL, kneeLX, 0, 0, smoothAlpha, MAX_RUNIC_WALK_DELTA_RAD);
    stepRunicBoneLerp(r.kneeR, kneeRX, 0, 0, smoothAlpha, MAX_RUNIC_WALK_DELTA_RAD);
    stepRunicBoneLerp(r.footL, footLX, 0, 0, smoothAlpha, MAX_RUNIC_WALK_DELTA_RAD);
    stepRunicBoneLerp(r.footR, footRX, 0, 0, smoothAlpha, MAX_RUNIC_WALK_DELTA_RAD);

    stepRunicBoneLerp(r.shoulderL, shLX, shLY, shLZ, handLAlpha, shMaxCap);
    stepRunicBoneLerp(r.shoulderR, shRX, shRY, shRZ, handRAlpha, shMaxCap);
    stepRunicBoneLerp(r.handL, hdLX, hdLY, hdLZ, handLAlpha, armMaxCap);
    stepRunicBoneLerp(r.handR, hdRX, hdRY, hdRZ, handRAlpha, armMaxCap);

    // 5. Smoothly lerp rig-level lunge & step cushion scale (rigYawY stays strictly 0!)
    entry.curRigYawY = 0;
    entry.curRigLungeZ = THREE.MathUtils.lerp(entry.curRigLungeZ, targetRigLungeZ, smoothAlpha);
    entry.curSx = THREE.MathUtils.lerp(entry.curSx, targetSx, smoothAlpha);
    entry.curSy = THREE.MathUtils.lerp(entry.curSy, targetSy, smoothAlpha);
    entry.curSz = THREE.MathUtils.lerp(entry.curSz, targetSz, smoothAlpha);

    // Update curved luminous 3D swipe ribbon attached to the Golem
    if (entry.swipeTrailMesh && entry.swipeTrailUniforms) {
      if (swipeOpacity > 0.015) {
        const sideSign = entry.punchSide;
        entry.swipeTrailMesh.visible = true;
        entry.swipeTrailMesh.scale.set(sideSign, 1, 1);
        entry.swipeTrailMesh.rotation.set(0.14, 0, -0.10 * sideSign);
        entry.swipeTrailUniforms.uHead.value = swipeHead;
        entry.swipeTrailUniforms.uOpacity.value = swipeOpacity;
      } else {
        entry.swipeTrailMesh.visible = false;
        entry.swipeTrailUniforms.uOpacity.value = 0;
      }
    }

    return {
      rigPitchX,
      rigYawY,
      rigRollZ,
      rigBobY,
      rigLungeZ: entry.curRigLungeZ,
      sx: entry.curSx,
      sy: entry.curSy,
      sz: entry.curSz,
      glowBoost
    };
  }

  /**
   * Drives each 3D Zombie via its native GLB clips & THREE.AnimationMixer with smooth crossFadeTo.
   * - If the GLB includes a dedicated attack/hit/punch/bite clip, plays it directly.
   * - Otherwise (zombie.glb only has idle/walk/run), drives an alternating left/right slap/claw swing
   *   on the model container (rotation.y ±0.65, position.z +0.18, rotation.x +0.25) with smooth lerp
   *   plus subtle relative rotation ONLY on identifiable shoulder/arm bones (never touching root or bone positions).
   */
  private _updateZombieUnitAnimation(
    entry: ActiveUnitEntry,
    u: UnitSyncInput,
    dt: number
  ): { rigPitchX: number; rigYawY: number; rigLungeZ: number } {
    if (u.frozen) {
      if (entry.mixer) {
        for (const act of [entry.idleAction, entry.walkAction, entry.attackAction]) {
          if (act) act.timeScale = 0;
        }
      }
      return {
        rigPitchX: entry.curRigPitchX,
        rigYawY: entry.curRigYawY,
        rigLungeZ: entry.curRigLungeZ
      };
    }

    const { animTimeScaleMult } = computeUnitSpellModifiers({
      frozen: u.frozen,
      raged: u.raged,
      poisoned: u.poisoned,
      chilled: u.chilled
    });
    const isAttacking = u.attackProgress >= 0;

    // Alternate right/left slap direction at the start of every new attack swing
    if (isAttacking && (entry.prevAttackProgress < 0 || u.attackProgress < entry.prevAttackProgress - 0.3)) {
      entry.punchSide = entry.punchSide === 1 ? -1 : 1;
    }
    entry.prevAttackProgress = u.attackProgress;

    if (entry.mixer) {
      const targetState: 'idle' | 'walk' | 'attack' = isAttacking
        ? 'attack'
        : u.isMoving && u.dropLanded && !u.stunned
          ? 'walk'
          : 'idle';

      const actionFor = (state: 'idle' | 'walk' | 'attack'): THREE.AnimationAction | null => {
        if (state === 'attack') return entry.attackAction || entry.walkAction || entry.idleAction;
        if (state === 'walk') return entry.walkAction || entry.idleAction;
        return entry.idleAction || entry.walkAction;
      };

      if (targetState !== entry.activeAnimState) {
        const prevAction = actionFor(entry.activeAnimState);
        const nextAction = actionFor(targetState);
        if (nextAction && prevAction && nextAction !== prevAction) {
          nextAction.reset();
          nextAction.enabled = true;
          nextAction.setEffectiveWeight(1);
          nextAction.play();
          prevAction.crossFadeTo(nextAction, 0.16, true);
        } else if (nextAction && !prevAction) {
          nextAction.reset();
          nextAction.enabled = true;
          nextAction.setEffectiveWeight(1);
          nextAction.play();
        }
        entry.activeAnimState = targetState;
      }

      const activeAction = actionFor(entry.activeAnimState);
      if (activeAction) {
        if (u.stunned) {
          activeAction.timeScale = 0;
        } else if (entry.activeAnimState === 'attack') {
          activeAction.timeScale = (this.zombieHasDedicatedAttack ? 1.15 : 1.45) * entry.animSpeedJitter * animTimeScaleMult;
        } else if (entry.activeAnimState === 'walk') {
          activeAction.timeScale = 0.94 * entry.animSpeedJitter * animTimeScaleMult;
        } else {
          activeAction.timeScale = 1.0 * entry.animSpeedJitter * animTimeScaleMult;
        }
      }

      entry.mixer.update(dt);
    }

    // Dynamic physical slap/claw swing when no dedicated attack clip exists in zombie.glb
    let targetYawY = 0;
    let targetPitchX = 0;
    let targetLungeZ = 0;
    let activeArmPitchX = 0;
    let activeArmYawY = 0;
    let activeArmRollZ = 0;
    let offArmPitchX = 0;
    let lerpRate = 11;

    if (!this.zombieHasDedicatedAttack && isAttacking && !u.stunned) {
      const p = Math.max(0, Math.min(1, u.attackProgress));
      const side = entry.punchSide; // +1 = right slap sweeping left, -1 = left slap sweeping right

      if (p < 0.34) {
        // Quick wind-up coil opening shoulder back before the slap
        const t = p / 0.34;
        const e = t * t * (3 - 2 * t);
        targetYawY = -0.30 * side * e;
        targetPitchX = -0.06 * e;
        targetLungeZ = -0.04 * e;
        activeArmPitchX = -0.22 * e;
        activeArmYawY = +0.34 * side * e;
        activeArmRollZ = +0.26 * side * e;
        offArmPitchX = +0.12 * e;
        lerpRate = 13;
      } else if (p < 0.64) {
        // Rapid hip/torso slap snap (±0.65 rad) + forward lunge (+0.18) + aggressive lean (+0.25 rad)
        const t = (p - 0.34) / 0.30;
        const whip = 1 - Math.pow(1 - t, 3);
        targetYawY = (-0.30 + 0.95 * whip) * side; // peaks at ±0.65 rad
        targetPitchX = -0.06 + 0.31 * whip;        // peaks at +0.25 rad
        targetLungeZ = -0.04 + 0.22 * whip;        // peaks at +0.18
        activeArmPitchX = -0.22 + 0.56 * whip;
        activeArmYawY = (+0.34 - 0.74 * whip) * side;
        activeArmRollZ = (+0.26 - 0.52 * whip) * side;
        offArmPitchX = +0.12 - 0.24 * whip;
        lerpRate = 22;
      } else {
        // Smooth recovery back to neutral stance
        const t = (p - 0.64) / 0.36;
        const k = 1 - (t * t * (3 - 2 * t));
        targetYawY = +0.65 * side * k;
        targetPitchX = +0.25 * k;
        targetLungeZ = +0.18 * k;
        activeArmPitchX = +0.34 * k;
        activeArmYawY = -0.40 * side * k;
        activeArmRollZ = -0.26 * side * k;
        offArmPitchX = -0.12 * k;
        lerpRate = 11;
      }
    }

    const alpha = Math.min(1, Math.max(0.01, dt * lerpRate));
    entry.curRigYawY = THREE.MathUtils.lerp(entry.curRigYawY, targetYawY, alpha);
    entry.curRigPitchX = THREE.MathUtils.lerp(entry.curRigPitchX, targetPitchX, alpha);
    entry.curRigLungeZ = THREE.MathUtils.lerp(entry.curRigLungeZ, targetLungeZ, alpha);

    // Subtle relative shoulder/arm swing layered cleanly after AnimationMixer (never modifies bone.position or root)
    if (!this.zombieHasDedicatedAttack && entry.zombieArms) {
      const rightLeads = entry.punchSide === 1;
      const armAlpha = Math.min(1, Math.max(0.01, dt * lerpRate));
      if (rightLeads) {
        stepZombieArmLerp(entry.zombieArms.clavicleR, activeArmPitchX * 0.45, activeArmYawY * 0.55, 0, armAlpha);
        stepZombieArmLerp(entry.zombieArms.armR, activeArmPitchX, activeArmYawY, activeArmRollZ, armAlpha);
        stepZombieArmLerp(entry.zombieArms.clavicleL, offArmPitchX * 0.3, 0, 0, armAlpha);
        stepZombieArmLerp(entry.zombieArms.armL, offArmPitchX, 0, 0, armAlpha);
      } else {
        stepZombieArmLerp(entry.zombieArms.clavicleL, activeArmPitchX * 0.45, activeArmYawY * 0.55, 0, armAlpha);
        stepZombieArmLerp(entry.zombieArms.armL, activeArmPitchX, activeArmYawY, activeArmRollZ, armAlpha);
        stepZombieArmLerp(entry.zombieArms.clavicleR, offArmPitchX * 0.3, 0, 0, armAlpha);
        stepZombieArmLerp(entry.zombieArms.armR, offArmPitchX, 0, 0, armAlpha);
      }
    }

    return {
      rigPitchX: entry.curRigPitchX,
      rigYawY: entry.curRigYawY,
      rigLungeZ: entry.curRigLungeZ
    };
  }

  /**
   * Drives Espectro Fúngico (hongo.fbx):
   * - Plays the native FBX clip via THREE.AnimationMixer as the base skeletal motion.
   * - During WALK, adds rhythmic vertical step bounce (Math.abs(Math.sin(walkTime * 8)) * 0.14),
   *   lateral hip/shoulder sway (Math.sin(walkTime * 8) * 0.08), and a forward marching lean (0.12 rad)
   *   so the creature never slides rigidly.
   * - During ATTACK, alternates rapid side-to-side torso whip (rotation.y ±0.55 rad) with a forward lunge
   *   (position.z +0.22) and right branch-arm diagonal swing.
   */
  private _updateFungusUnitAnimation(
    entry: ActiveUnitEntry,
    u: UnitSyncInput,
    dt: number,
    time: number
  ): {
    rigPitchX: number;
    rigYawY: number;
    rigRollZ: number;
    rigBobY: number;
    rigLungeZ: number;
    glowBoost: number;
  } {
    const isAttacking = u.attackProgress >= 0;
    const isWalking = u.isMoving && u.dropLanded && !isAttacking && !u.stunned;

    if (entry.mixer && entry.walkAction) {
      if (u.stunned) {
        entry.walkAction.timeScale = 0;
      } else if (isAttacking) {
        entry.walkAction.timeScale = 1.2;
      } else if (isWalking) {
        entry.walkAction.timeScale = 1.0;
      } else {
        entry.walkAction.timeScale = 0.4;
      }
      entry.mixer.update(dt);
    }

    if (isAttacking && (entry.prevAttackProgress < 0 || u.attackProgress < entry.prevAttackProgress - 0.15)) {
      entry.punchSide = entry.punchSide === 1 ? -1 : 1;
    }
    entry.prevAttackProgress = u.attackProgress;

    let targetYawY = 0;
    let targetPitchX = 0;
    let targetRollZ = 0;
    let targetBobY = 0.05;
    let targetLungeZ = 0;
    let glowBoost = 1.0;
    let lerpRate = 12;

    if (isAttacking && !u.stunned) {
      const side = entry.punchSide;
      const p = Math.max(0, Math.min(1, u.attackProgress));
      if (p < 0.35) {
        const t = p / 0.35;
        const e = t * t * (3 - 2 * t);
        targetYawY = -0.25 * side * e;
        targetPitchX = -0.05 * e;
        targetRollZ = -0.04 * side * e;
        targetBobY = 0.05 + 0.02 * e;
        targetLungeZ = -0.05 * e;
        glowBoost = 1.0 + 0.6 * e;
        lerpRate = 14;
      } else if (p < 0.65) {
        const t = (p - 0.35) / 0.30;
        const whip = 1 - Math.pow(1 - t, 3);
        targetYawY = (-0.25 + 0.75 * whip) * side;
        targetPitchX = -0.05 + 0.30 * whip;
        targetRollZ = (-0.04 + 0.12 * whip) * side;
        targetBobY = 0.05 + 0.06 * whip;
        targetLungeZ = -0.05 + 0.32 * whip;
        glowBoost = 2.4;
        lerpRate = 22;
      } else {
        const t = (p - 0.65) / 0.35;
        const k = 1 - t * t * (3 - 2 * t);
        targetYawY = 0.50 * side * k;
        targetPitchX = 0.25 * k;
        targetRollZ = 0.08 * side * k;
        targetBobY = 0.05 + 0.04 * k;
        targetLungeZ = 0.27 * k;
        glowBoost = 1.0 + 1.2 * k;
        lerpRate = 10;
      }
    } else if (isWalking) {
      entry.walkTime += dt;
      const t = entry.walkTime * 4;
      targetBobY = 0.05 + Math.sin(t) * 0.03;
      targetPitchX = 0.16;
      targetRollZ = Math.sin(t) * 0.04;
      targetYawY = Math.sin(t * 0.5) * 0.05;
      lerpRate = 14;

      if (entry.hasSkinnedMesh && entry.fungusBones) {
        const sw = Math.sin(t);
        for (const leg of entry.fungusBones.legs) {
          leg.bone.quaternion.copy(leg.restQuat).multiply(_qDeltaX.setFromAxisAngle(_axisX, sw * 0.2));
        }
        for (const arm of entry.fungusBones.arms) {
          arm.bone.quaternion.copy(arm.restQuat).multiply(_qDeltaX.setFromAxisAngle(_axisX, -sw * 0.2));
        }
      }
    } else {
      entry.walkTime += dt;
      const t = entry.walkTime * 2;
      targetBobY = 0.05 + Math.sin(t) * 0.02;
      targetPitchX = 0.08;
      targetRollZ = Math.sin(t * 0.8) * 0.02;
      lerpRate = 8;
    }

    const alpha = Math.min(1, Math.max(0.01, dt * lerpRate));
    entry.curRigYawY = THREE.MathUtils.lerp(entry.curRigYawY, targetYawY, alpha);
    entry.curRigPitchX = THREE.MathUtils.lerp(entry.curRigPitchX, targetPitchX, alpha);
    entry.curRigRollZ = THREE.MathUtils.lerp(entry.curRigRollZ, targetRollZ, alpha);
    entry.curRigBobY = THREE.MathUtils.lerp(entry.curRigBobY, targetBobY, alpha);
    entry.curRigLungeZ = THREE.MathUtils.lerp(entry.curRigLungeZ, targetLungeZ, alpha);

    if (entry.fungusArms && !entry.hasSkinnedMesh) {
      stepZombieArmLerp(entry.fungusArms.clavicleR, targetPitchX, targetYawY, 0, alpha, 0.4);
    }

    return {
      rigPitchX: entry.curRigPitchX,
      rigYawY: entry.curRigYawY,
      rigRollZ: entry.curRigRollZ,
      rigBobY: entry.curRigBobY,
      rigLungeZ: entry.curRigLungeZ,
      glowBoost
    };
  }

  private _syncTowerOccluders(
    towers: TowerSyncInput[],
    structureSprites: Record<string, HTMLCanvasElement | HTMLImageElement | undefined>,
    aspectCorrX: number,
    aspectCorrY: number
  ): void {
    if (!this.scene) return;
    const aliveIds = new Set<number>();

    for (const t of towers) {
      if (!t.alive) continue;
      const sprite = structureSprites[t.spriteKey];
      if (!sprite) continue;
      aliveIds.add(t.id);

      let occ = this.towerOccluders.get(t.id);
      if (!occ) {
        const tex = this._getOrCreateSpriteTexture(t.spriteKey, sprite);
        const mat = new THREE.MeshBasicMaterial({
          map: tex,
          alphaTest: 0.35,
          colorWrite: false,
          depthWrite: true,
          depthTest: true,
          side: THREE.DoubleSide
        });
        const mesh = new THREE.Mesh(this.occluderGeo, mat);
        mesh.renderOrder = -1;
        this.scene.add(mesh);
        occ = { mesh, material: mat, spriteKey: t.spriteKey };
        this.towerOccluders.set(t.id, occ);
      } else if (occ.spriteKey !== t.spriteKey) {
        occ.material.map = this._getOrCreateSpriteTexture(t.spriteKey, sprite);
        occ.material.needsUpdate = true;
        occ.spriteKey = t.spriteKey;
      }

      const arenaW_sprite = t.size * aspectCorrX;
      const arenaH_sprite = t.size * aspectCorrY;
      const planeH_Y = arenaH_sprite * TAN_PITCH;
      const centerY = (t.anchorY - 0.5) * planeH_Y;

      occ.mesh.position.set(
        t.x + (t.recoilX || 0),
        centerY,
        t.y + (t.recoilY || 0)
      );
      occ.mesh.scale.set(arenaW_sprite, planeH_Y, 1);
      occ.mesh.rotation.set(0, 0, 0);
    }

    for (const [id, occ] of this.towerOccluders.entries()) {
      if (!aliveIds.has(id)) {
        this.scene.remove(occ.mesh);
        occ.material.dispose();
        this.towerOccluders.delete(id);
      }
    }
  }

  private _getOrCreateSpriteTexture(
    key: string,
    source: HTMLCanvasElement | HTMLImageElement
  ): THREE.Texture {
    let tex = this.spriteTextures.get(key);
    if (!tex) {
      tex = new THREE.Texture(source);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      this.spriteTextures.set(key, tex);
    }
    return tex;
  }

  private _createUnitClone(team: 'blue' | 'red', isGolemite: boolean): ActiveUnitEntry | null {
    if (!this.fbxTemplate) return null;
    const root = new THREE.Group();
    const rig = new THREE.Group();

    // Independent skeletal clone via SkeletonUtils so each Gólem 3D & Golemita animates independently
    const clone = SkeletonUtils.clone(this.fbxTemplate);
    clone.position.set(this.fbxNorm.offsetX, this.fbxNorm.offsetY, this.fbxNorm.offsetZ);
    clone.scale.setScalar(this.fbxNorm.scale);

    const veinHex = team === 'blue' ? BLUE_VEIN_COLOR : RED_VEIN_COLOR;
    const baseTeamColor = new THREE.Color(veinHex);
    const materials: THREE.MeshStandardMaterial[] = [];
    const outlineMaterials: THREE.MeshBasicMaterial[] = [];
    const uniformsList: RockUniformBundle[] = [];
    const meshesToOutline: Array<{ mesh: THREE.Mesh; parent: THREE.Object3D }> = [];

    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.frustumCulled = false;
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = false;

        const { material, uniforms } = createVolcanicRockMaterial(
          veinHex,
          this.rawGeomMin,
          this.rawGeomSize
        );
        mesh.material = material;
        materials.push(material);
        uniformsList.push(uniforms);

        if (mesh.parent) {
          meshesToOutline.push({ mesh, parent: mesh.parent });
        }
      }
    });

    // Attach crisp cartoon Inverted Hull Outline (#111318 BackSide) bound to the exact same skeleton
    const outlineW = this.rawOutlineWidth * (isGolemite ? 1.35 : 1.0);
    for (const { mesh, parent } of meshesToOutline) {
      const outlineMat = createCartoonOutlineMaterial(outlineW);
      outlineMaterials.push(outlineMat);

      let outlineMesh: THREE.Mesh;
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
        const sm = mesh as THREE.SkinnedMesh;
        const skinnedOutline = new THREE.SkinnedMesh(sm.geometry, outlineMat);
        skinnedOutline.bind(sm.skeleton, sm.bindMatrix);
        outlineMesh = skinnedOutline;
      } else {
        outlineMesh = new THREE.Mesh(mesh.geometry, outlineMat);
      }
      outlineMesh.position.copy(mesh.position);
      outlineMesh.quaternion.copy(mesh.quaternion);
      outlineMesh.scale.copy(mesh.scale);
      outlineMesh.frustumCulled = false;
      outlineMesh.castShadow = false;
      outlineMesh.receiveShadow = false;
      parent.add(outlineMesh);
    }

    const bones = collectAttackBones(clone);

    let mixer: THREE.AnimationMixer | null = null;
    let walkAction: THREE.AnimationAction | null = null;
    if (this.walkClip) {
      mixer = new THREE.AnimationMixer(clone);
      walkAction = mixer.clipAction(this.walkClip);
      walkAction.setLoop(THREE.LoopRepeat, Infinity);
      walkAction.play();
      walkAction.time = Math.random() * Math.max(0.1, this.walkClip.duration);
      mixer.update(0);
    }

    rig.add(clone);
    root.add(rig);

    return {
      modelKind: 'fbx',
      root,
      rig,
      model: clone,
      materials,
      outlineMaterials,
      uniformsList,
      runicUniformsList: [],
      swipeTrailMesh: null,
      swipeTrailMat: null,
      swipeTrailUniforms: null,
      mixer,
      walkAction,
      idleAction: null,
      attackAction: null,
      activeAnimState: 'walk',
      animSpeedJitter: 1,
      walkWeight: 1,
      attackBlend: 0,
      bones,
      runicBones: null,
      zombieArms: null,
      fungusArms: null,
      yaw: team === 'blue' ? Math.PI : 0,
      team,
      isGolemite,
      baseTeamColor,
      landedTimer: 0,
      wasLanded: true,
      flashRemainingMs: 0,
      lastInputFlashMs: 0,
      punchSide: 1,
      prevAttackProgress: -1,
      curRigPitchX: 0,
      curRigYawY: 0,
      curRigRollZ: 0,
      curRigBobY: 0,
      curRigLungeZ: 0,
      walkTime: 0,
      curSx: 1,
      curSy: 1,
      curSz: 1
    };
  }

  private _createRunicClone(team: 'blue' | 'red', isGolemite: boolean): ActiveUnitEntry | null {
    if (!this.runicTemplate) return null;
    const root = new THREE.Group();
    const rig = new THREE.Group();
    // Parent holder normalizes scale cleanly while inner model sits at model.position.y = -box.min.y (feet glued to y = 0)
    const modelHolder = new THREE.Group();
    modelHolder.scale.setScalar(this.runicNorm.scale);

    // Independent skeletal clone via SkeletonUtils so each Gólem Rúnico & Golemita Rúnico animates independently
    const clone = SkeletonUtils.clone(this.runicTemplate);
    clone.position.set(this.runicNorm.offsetX, this.runicNorm.offsetY, this.runicNorm.offsetZ);
    modelHolder.add(clone);

    const baseTeamColor = new THREE.Color(team === 'blue' ? BLUE_VEIN_COLOR : RED_VEIN_COLOR);
    const materials: THREE.MeshStandardMaterial[] = [];
    const runicUniformsList: RunicUniformBundle[] = [];

    // Preserve ALL original .glb textures (rock, moss, normal, roughness/AO, glowing runes)
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.frustumCulled = false;
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = false;

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((srcMat) => {
            const { material, uniforms } = cloneRunicMaterial(srcMat, team);
            materials.push(material);
            runicUniformsList.push(uniforms);
            return material;
          });
        } else if (mesh.material) {
          const { material, uniforms } = cloneRunicMaterial(mesh.material, team);
          mesh.material = material;
          materials.push(material);
          runicUniformsList.push(uniforms);
        }
      }
    });

    // Save initialQuaternion & clip rotation metadata for every bone BEFORE mixer playback
    const runicBones = collectRunicBones(clone, this.runicRawHeight, this.runicClip);

    // Play Take 001 clip in LoopRepeat as the floating/breathing base animation
    let mixer: THREE.AnimationMixer | null = null;
    let walkAction: THREE.AnimationAction | null = null;
    if (this.runicClip) {
      mixer = new THREE.AnimationMixer(clone);
      walkAction = mixer.clipAction(this.runicClip);
      walkAction.setLoop(THREE.LoopRepeat, Infinity);
      walkAction.play();
      walkAction.time = Math.random() * Math.max(0.1, this.runicClip.duration);
      mixer.update(0);
    }

    // Curved luminous swipe arc ribbon attached to rig at chest/hand height
    const { material: swipeTrailMat, uniforms: swipeTrailUniforms } = createRunicSwipeArcMaterial(team);
    const swipeTrailMesh = new THREE.Mesh(this.swipeArcGeo, swipeTrailMat);
    swipeTrailMesh.position.set(0, 0.28, 0.08);
    swipeTrailMesh.renderOrder = 5;
    swipeTrailMesh.frustumCulled = false;
    swipeTrailMesh.visible = false;

    rig.add(modelHolder);
    rig.add(swipeTrailMesh);
    root.add(rig);

    return {
      modelKind: 'runic',
      root,
      rig,
      model: clone,
      materials,
      outlineMaterials: [],
      uniformsList: [],
      runicUniformsList,
      swipeTrailMesh,
      swipeTrailMat,
      swipeTrailUniforms,
      mixer,
      walkAction,
      idleAction: null,
      attackAction: null,
      activeAnimState: 'walk',
      animSpeedJitter: 1,
      walkWeight: 0,
      attackBlend: 0,
      bones: { spines: [], shoulders: [], upperArms: [], forearms: [] },
      runicBones,
      zombieArms: null,
      fungusArms: null,
      yaw: team === 'blue' ? Math.PI : 0,
      team,
      isGolemite,
      baseTeamColor,
      landedTimer: 0,
      wasLanded: true,
      flashRemainingMs: 0,
      lastInputFlashMs: 0,
      punchSide: 1,
      prevAttackProgress: -1,
      curRigPitchX: 0,
      curRigYawY: 0,
      curRigRollZ: 0,
      curRigBobY: 0,
      curRigLungeZ: 0,
      walkTime: 0,
      curSx: 1,
      curSy: 1,
      curSz: 1
    };
  }

  /**
   * Instantiates an independent 3D Zombie horde unit using SkeletonUtils.clone(zombieTemplate).
   * - Reuses cached BufferGeometries & textures without reloading the GLB.
   * - Strictly NO onBeforeCompile / NO custom GLSL shaders.
   * - Keeps original texture for Blue team; applies soft reddish tint (0xff7777) via material.color for Red team.
   * - Creates an independent AnimationMixer with randomized initial clip time and subtle speed variance.
   */
  private _createZombieClone(team: 'blue' | 'red'): ActiveUnitEntry | null {
    if (!this.zombieTemplate) return null;
    const root = new THREE.Group();
    const rig = new THREE.Group();
    const modelHolder = new THREE.Group();
    modelHolder.scale.setScalar(this.zombieNorm.scale);

    const clone = SkeletonUtils.clone(this.zombieTemplate);
    clone.position.set(this.zombieNorm.offsetX, this.zombieNorm.offsetY, this.zombieNorm.offsetZ);
    modelHolder.add(clone);

    const isRed = team === 'red';
    const baseTeamColor = new THREE.Color(isRed ? RED_VEIN_COLOR : BLUE_VEIN_COLOR);
    const materials: THREE.MeshStandardMaterial[] = [];

    const cloneStdMat = (src: THREE.Material): THREE.MeshStandardMaterial => {
      const mat = (src as THREE.MeshStandardMaterial).isMeshStandardMaterial
        ? (src.clone() as THREE.MeshStandardMaterial)
        : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.06 });
      if (isRed) {
        mat.color.setHex(ZOMBIE_RED_TINT_HEX);
      } else {
        mat.color.setHex(0xffffff);
      }
      mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 0;
      materials.push(mat);
      return mat;
    };

    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.frustumCulled = false;
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = false;

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => cloneStdMat(m));
        } else if (mesh.material) {
          mesh.material = cloneStdMat(mesh.material);
        }
      }
    });

    const zombieArms = collectZombieArmRig(clone);

    const mixer = new THREE.AnimationMixer(clone);
    let idleAction: THREE.AnimationAction | null = null;
    let walkAction: THREE.AnimationAction | null = null;
    let attackAction: THREE.AnimationAction | null = null;

    if (this.zombieIdleClip) {
      idleAction = mixer.clipAction(this.zombieIdleClip);
      idleAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (this.zombieWalkClip) {
      walkAction =
        this.zombieWalkClip === this.zombieIdleClip && idleAction
          ? idleAction
          : mixer.clipAction(this.zombieWalkClip);
      walkAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (this.zombieAttackClip) {
      attackAction =
        this.zombieAttackClip === this.zombieWalkClip && walkAction
          ? walkAction
          : this.zombieAttackClip === this.zombieIdleClip && idleAction
            ? idleAction
            : mixer.clipAction(this.zombieAttackClip);
      attackAction.setLoop(THREE.LoopRepeat, Infinity);
    }

    const animSpeedJitter = 0.94 + Math.random() * 0.14;
    const initialAction = walkAction || idleAction;
    const initialState: 'idle' | 'walk' = walkAction ? 'walk' : 'idle';
    if (initialAction) {
      const clipDur = Math.max(0.1, initialAction.getClip().duration);
      initialAction.enabled = true;
      initialAction.setEffectiveWeight(1);
      initialAction.timeScale = (initialState === 'walk' ? 1.35 : 1.0) * animSpeedJitter;
      initialAction.play();
      // Desynchronize horde units with a random initial phase offset
      initialAction.time = Math.random() * clipDur;
      mixer.update(0);
    }

    rig.add(modelHolder);
    root.add(rig);

    return {
      modelKind: 'zombie',
      root,
      rig,
      model: clone,
      materials,
      outlineMaterials: [],
      uniformsList: [],
      runicUniformsList: [],
      swipeTrailMesh: null,
      swipeTrailMat: null,
      swipeTrailUniforms: null,
      mixer,
      walkAction,
      idleAction,
      attackAction,
      activeAnimState: initialState,
      animSpeedJitter,
      walkWeight: 1,
      attackBlend: 0,
      bones: { spines: [], shoulders: [], upperArms: [], forearms: [] },
      runicBones: null,
      zombieArms,
      fungusArms: null,
      yaw: team === 'blue' ? Math.PI : 0,
      team,
      isGolemite: false,
      baseTeamColor,
      landedTimer: 0,
      wasLanded: true,
      flashRemainingMs: 0,
      lastInputFlashMs: 0,
      punchSide: Math.random() < 0.5 ? 1 : -1,
      prevAttackProgress: -1,
      curRigPitchX: 0,
      curRigYawY: 0,
      curRigRollZ: 0,
      curRigBobY: 0,
      curRigLungeZ: 0,
      walkTime: 0,
      curSx: 1,
      curSy: 1,
      curSz: 1
    };
  }

  private _createKayKitClone(kind: ModelKind, team: 'blue' | 'red'): ActiveUnitEntry | null {
    const templateKey = resolveKayKitTemplateKey(kind) || 'skeleton_warrior';
    const template = this.kaykitTemplates[templateKey];

    const root = new THREE.Group();
    const rig = new THREE.Group();
    const isRed = team === 'red';
    const baseTeamColor = new THREE.Color(isRed ? 0xff6666 : 0x00e5ff);

    if (!template) {
      const fallbackGroup = new THREE.Group();
      const geom = new THREE.CylinderGeometry(0.14, 0.18, 0.68, 8);
      const mat = new THREE.MeshStandardMaterial({
        color: isRed ? 0xff6666 : 0x38bdf8,
        roughness: 0.6,
        metalness: 0.1
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.y = 0.34;
      mesh.castShadow = true;
      fallbackGroup.add(mesh);
      rig.add(fallbackGroup);
      root.add(rig);
      return {
        modelKind: kind,
        root,
        rig,
        model: fallbackGroup,
        materials: [mat],
        outlineMaterials: [],
        uniformsList: [],
        runicUniformsList: [],
        swipeTrailMesh: null,
        swipeTrailMat: null,
        swipeTrailUniforms: null,
        mixer: null,
        walkAction: null,
        idleAction: null,
        attackAction: null,
        activeAnimState: 'idle',
        animSpeedJitter: 1,
        walkWeight: 1,
        attackBlend: 0,
        bones: { spines: [], shoulders: [], upperArms: [], forearms: [] },
        runicBones: null,
        zombieArms: null,
        fungusArms: null,
        yaw: team === 'blue' ? Math.PI : 0,
        team,
        isGolemite: false,
        baseTeamColor,
        landedTimer: 0,
        wasLanded: true,
        flashRemainingMs: 0,
        lastInputFlashMs: 0,
        punchSide: 1,
        prevAttackProgress: -1,
        curRigPitchX: 0,
        curRigYawY: 0,
        curRigRollZ: 0,
        curRigBobY: 0,
        curRigLungeZ: 0,
        walkTime: 0,
        curSx: 1,
        curSy: 1,
        curSz: 1
      };
    }

    const norm = this.kaykitNorms[templateKey] || { scale: 0.28, offsetX: 0, offsetY: 0, offsetZ: 0 };
    const modelHolder = new THREE.Group();
    modelHolder.scale.setScalar(norm.scale);

    const clone = SkeletonUtils.clone(template);
    clone.position.set(norm.offsetX, norm.offsetY, norm.offsetZ);
    modelHolder.add(clone);
    clone.updateMatrixWorld(true);

    // Rebind all SkinnedMesh parts to the outermost canonical bone hierarchy so AnimationMixer drives every limb and weapon slot
    const canonicalBones = new Map<string, THREE.Bone>();
    const compactBones = new Map<string, THREE.Bone>();
    clone.traverse((child) => {
      child.visible = true;
      child.frustumCulled = false;
      child.renderOrder = 10;
      const nameLower = child.name.toLowerCase();
      if (nameLower.includes('lod1') || nameLower.includes('lod2')) {
        child.visible = false;
      }
      if ((child as THREE.Bone).isBone) {
        if (!canonicalBones.has(nameLower)) canonicalBones.set(nameLower, child as THREE.Bone);
        const compact = nameLower.replace(/[._-]/g, '');
        if (!compactBones.has(compact)) compactBones.set(compact, child as THREE.Bone);
      }
    });

    clone.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        const sm = obj as THREE.SkinnedMesh;
        if (sm.skeleton && Array.isArray(sm.skeleton.bones)) {
          const reboundBones = sm.skeleton.bones.map(
            (b) => canonicalBones.get(b.name.toLowerCase()) || b
          );
          const inverses = sm.skeleton.boneInverses.map((inv) => inv.clone());
          sm.bind(new THREE.Skeleton(reboundBones, inverses), sm.bindMatrix);
        }
      }
    });

    const materials: THREE.MeshStandardMaterial[] = [];

    const applyMaterial = (src: THREE.Material): THREE.MeshStandardMaterial => {
      const mat = (src as THREE.MeshStandardMaterial).isMeshStandardMaterial
        ? (src.clone() as THREE.MeshStandardMaterial)
        : new THREE.MeshStandardMaterial();
      mat.map = this.skeletonTexture;
      if (isRed) {
        mat.color.setHex(0xff6666);
        mat.emissive.setHex(0x331111);
        mat.emissiveIntensity = 0.25;
      } else {
        mat.color.setHex(0xffffff);
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }
      mat.roughness = 0.7;
      mat.metalness = 0.15;
      mat.transparent = false;
      mat.opacity = 1.0;
      mat.depthTest = true;
      mat.depthWrite = true;
      mat.side = THREE.FrontSide;
      mat.needsUpdate = true;
      materials.push(mat);
      return mat;
    };

    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.visible = true;
        mesh.frustumCulled = false;
        mesh.renderOrder = 10;
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = false;

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => applyMaterial(m));
        } else if (mesh.material) {
          mesh.material = applyMaterial(mesh.material);
        }
      }
    });

    const findBone = (boneKeywords: string[]): THREE.Bone | null => {
      for (const kw of boneKeywords) {
        const lower = kw.toLowerCase();
        const exact = canonicalBones.get(lower) || compactBones.get(lower.replace(/[._-]/g, ''));
        if (exact) return exact;
      }
      for (const [bName, bObj] of canonicalBones.entries()) {
        if (boneKeywords.some((kw) => bName.includes(kw.toLowerCase()))) {
          return bObj;
        }
      }
      return null;
    };

    const attachToBone = (
      weaponGroup: THREE.Group | undefined,
      boneKeywords: string[],
      localPos?: [number, number, number],
      localRot?: [number, number, number]
    ): THREE.Object3D | null => {
      if (!weaponGroup) return null;
      const targetBone = findBone(boneKeywords);
      if (targetBone) {
        const wClone = SkeletonUtils.clone(weaponGroup);
        // KayKit weapon FBXs are exported at 100x scale relative to the character rig
        wClone.scale.setScalar(KAYKIT_WEAPON_SCALE);
        if (localPos) wClone.position.set(localPos[0], localPos[1], localPos[2]);
        if (localRot) wClone.rotation.set(localRot[0], localRot[1], localRot[2]);
        wClone.traverse((obj) => {
          obj.visible = true;
          obj.frustumCulled = false;
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.visible = true;
            mesh.frustumCulled = false;
            mesh.renderOrder = 10;
            mesh.castShadow = !this.isSoftwareGl;
            mesh.receiveShadow = false;
            if (Array.isArray(mesh.material)) {
              mesh.material = mesh.material.map((m) => applyMaterial(m));
            } else if (mesh.material) {
              mesh.material = applyMaterial(mesh.material);
            }
          }
        });
        targetBone.add(wClone);
        return wClone;
      }
      return null;
    };

    let weaponObject: THREE.Object3D | null = null;
    const rightHandBone = findBone(['handslot.r', 'handslotr', 'hand.r', 'handr', 'righthand', 'hand_r', 'bip001-r-hand']);

    if (templateKey === 'skeleton_warrior') {
      weaponObject = attachToBone(this.kaykitWeaponTemplates['axe'], ['handslot.r', 'handslotr', 'hand.r', 'handr', 'righthand', 'hand_r', 'bip001-r-hand']);
      attachToBone(this.kaykitWeaponTemplates['shield'], ['handslot.l', 'handslotl', 'hand.l', 'handl', 'lefthand', 'hand_l', 'bip001-l-hand']);
    } else if (templateKey === 'skeleton_mage') {
      weaponObject = attachToBone(this.kaykitWeaponTemplates['staff'], ['handslot.r', 'handslotr', 'hand.r', 'handr', 'righthand', 'hand_r', 'bip001-r-hand']);
    } else if (templateKey === 'skeleton_rogue') {
      // Orient crossbow forward (+Z local of skeleton) with horizontal limbs & grip in right hand slot
      weaponObject = attachToBone(
        this.kaykitWeaponTemplates['crossbow'],
        ['handslot.r', 'handslotr', 'hand.r', 'handr', 'righthand', 'hand_r', 'bip001-r-hand'],
        [0, 0, 0],
        [-Math.PI / 2, 0, Math.PI / 2]
      );
      attachToBone(
        this.kaykitWeaponTemplates['quiver'],
        ['chest', 'spine', 'bip001-spine'],
        [0.06, 0.14, -0.25],
        [0.08, Math.PI, -0.22]
      );
    } else if (templateKey === 'skeleton_minion') {
      weaponObject = attachToBone(this.kaykitWeaponTemplates['blade'], ['handslot.r', 'handslotr', 'hand.r', 'handr', 'righthand', 'hand_r', 'bip001-r-hand']);
    }

    const rogueArms: RogueArmRig | null =
      templateKey === 'skeleton_rogue'
        ? {
            upperArmR: findBone(['upperarmr', 'upperarm.r']),
            lowerArmR: findBone(['lowerarmr', 'lowerarm.r']),
            wristR: findBone(['wristr', 'wrist.r']),
            upperArmL: findBone(['upperarml', 'upperarm.l']),
            lowerArmL: findBone(['lowerarml', 'lowerarm.l']),
            chest: findBone(['chest']),
            head: findBone(['head'])
          }
        : null;

    const mixer = new THREE.AnimationMixer(clone);
    const { idle: idleClip, walk: walkClip, attack: attackClip } = selectKayKitClips(
      this.kaykitClips,
      templateKey
    );
    const hasDedicatedAttackClip =
      templateKey === 'skeleton_rogue' ? isDedicatedRangedClip(attackClip?.name) : Boolean(attackClip);

    let idleAction: THREE.AnimationAction | null = null;
    let walkAction: THREE.AnimationAction | null = null;
    let attackAction: THREE.AnimationAction | null = null;

    if (idleClip) {
      idleAction = mixer.clipAction(idleClip);
      idleAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (walkClip) {
      walkAction = walkClip === idleClip && idleAction ? idleAction : mixer.clipAction(walkClip);
      walkAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (attackClip) {
      attackAction =
        attackClip === walkClip
          ? walkAction
          : attackClip === idleClip && idleAction
            ? idleAction
            : mixer.clipAction(attackClip);
      if (attackAction) attackAction.setLoop(THREE.LoopRepeat, Infinity);
    }

    const animSpeedJitter = 0.95 + Math.random() * 0.1;
    const initialAction = walkAction || idleAction;
    const initialState: 'idle' | 'walk' = walkAction ? 'walk' : 'idle';
    if (initialAction) {
      initialAction.enabled = true;
      initialAction.setEffectiveWeight(1);
      initialAction.timeScale = 1.2 * animSpeedJitter;
      initialAction.play();
      initialAction.time = Math.random() * Math.max(0.1, initialAction.getClip().duration);
      mixer.update(0);
    }

    rig.add(modelHolder);
    root.add(rig);

    return {
      modelKind: kind,
      root,
      rig,
      model: clone,
      materials,
      outlineMaterials: [],
      uniformsList: [],
      runicUniformsList: [],
      swipeTrailMesh: null,
      swipeTrailMat: null,
      swipeTrailUniforms: null,
      mixer,
      walkAction,
      idleAction,
      attackAction,
      activeAnimState: initialState,
      animSpeedJitter,
      walkWeight: 1,
      attackBlend: 0,
      bones: { spines: [], shoulders: [], upperArms: [], forearms: [] },
      runicBones: null,
      zombieArms: null,
      fungusArms: null,
      rogueArms,
      hasDedicatedAttackClip,
      rogueAimBlend: 0,
      weaponObject,
      rightHandBone,
      yaw: team === 'blue' ? Math.PI : 0,
      team,
      isGolemite: false,
      baseTeamColor,
      landedTimer: 0,
      wasLanded: true,
      flashRemainingMs: 0,
      lastInputFlashMs: 0,
      punchSide: 1,
      prevAttackProgress: -1,
      curRigPitchX: 0,
      curRigYawY: 0,
      curRigRollZ: 0,
      curRigBobY: 0,
      curRigLungeZ: 0,
      walkTime: 0,
      curSx: 1,
      curSy: 1,
      curSz: 1
    };
  }

  private _updateKayKitUnitAnimation(
    entry: ActiveUnitEntry,
    u: UnitSyncInput,
    dt: number
  ): { rigPitchX: number; rigYawY: number; rigRollZ: number; rigBobY: number; rigLungeZ: number } {
    if (u.frozen) {
      if (entry.mixer) {
        for (const act of [entry.idleAction, entry.walkAction, entry.attackAction]) {
          if (act) act.timeScale = 0;
        }
      }
      return {
        rigPitchX: entry.curRigPitchX,
        rigYawY: entry.curRigYawY,
        rigRollZ: entry.curRigRollZ,
        rigBobY: entry.curRigBobY,
        rigLungeZ: entry.curRigLungeZ
      };
    }

    const { animTimeScaleMult } = computeUnitSpellModifiers({
      frozen: u.frozen,
      raged: u.raged,
      poisoned: u.poisoned,
      chilled: u.chilled
    });
    const isAttacking = u.attackProgress >= 0;
    const tKey = resolveKayKitTemplateKey(entry.modelKind) || 'skeleton_warrior';
    const isCrossbowRogue = tKey === 'skeleton_rogue';

    if (entry.mixer) {
      const targetState: 'idle' | 'walk' | 'attack' = isAttacking
        ? 'attack'
        : u.isMoving && u.dropLanded && !u.stunned
          ? 'walk'
          : 'idle';

      const actionFor = (state: 'idle' | 'walk' | 'attack'): THREE.AnimationAction | null => {
        if (state === 'attack') return entry.attackAction || entry.walkAction || entry.idleAction;
        if (state === 'walk') return entry.walkAction || entry.idleAction;
        return entry.idleAction || entry.walkAction;
      };

      if (targetState !== entry.activeAnimState) {
        const prevAction = actionFor(entry.activeAnimState);
        const nextAction = actionFor(targetState);
        if (nextAction && prevAction && nextAction !== prevAction) {
          nextAction.reset();
          nextAction.enabled = true;
          nextAction.setEffectiveWeight(1);
          nextAction.play();
          prevAction.crossFadeTo(nextAction, 0.14, true);
        } else if (nextAction && !prevAction) {
          nextAction.reset();
          nextAction.enabled = true;
          nextAction.setEffectiveWeight(1);
          nextAction.play();
        }
        entry.activeAnimState = targetState;
      }

      const activeAction = actionFor(entry.activeAnimState);
      if (activeAction) {
        if (u.stunned) {
          activeAction.timeScale = 0;
        } else if (entry.activeAnimState === 'attack') {
          const clipDur = Math.max(0.25, activeAction.getClip().duration);
          activeAction.timeScale = Math.max(1.1, clipDur / 0.85) * entry.animSpeedJitter * animTimeScaleMult;
        } else if (entry.activeAnimState === 'walk') {
          activeAction.timeScale = computeKayKitWalkTimeScale(tKey, u.speed, entry.animSpeedJitter) * animTimeScaleMult;
        } else {
          activeAction.timeScale = 1.0 * entry.animSpeedJitter * animTimeScaleMult;
        }
      }

      entry.mixer.update(dt);
    }

    // Procedural crossbow aiming & shot recoil in character-local space when no Ranged/Shoot/Aim clip exists
    if (isCrossbowRogue && entry.rogueArms && !entry.hasDedicatedAttackClip) {
      const aimTarget = isAttacking && !u.stunned ? 1 : 0;
      const aimAlpha = Math.min(1, Math.max(0.01, dt * 16));
      entry.rogueAimBlend = THREE.MathUtils.lerp(entry.rogueAimBlend || 0, aimTarget, aimAlpha);
      const b = entry.rogueAimBlend;
      if (b > 0.01) {
        const p = isAttacking ? Math.max(0, Math.min(1, u.attackProgress)) : 0;
        let recoil = 0;
        if (p >= 0.42 && p < 0.72) {
          const rt = (p - 0.42) / 0.30;
          recoil = Math.sin(rt * Math.PI) * 0.22;
        }
        const ra = entry.rogueArms;
        entry.model.updateMatrixWorld(true);
        this._rotateBoneInCloneSpace(entry.model, ra.upperArmR, (-0.95 - recoil * 0.32) * b, 0.22 * b, 0);
        this._rotateBoneInCloneSpace(entry.model, ra.lowerArmR, (-0.25 + recoil * 0.22) * b, 0.12 * b, 0);
        this._rotateBoneInCloneSpace(entry.model, ra.wristR, (1.18 + recoil * 0.10) * b, -0.08 * b, 0);
        this._rotateBoneInCloneSpace(entry.model, ra.upperArmL, -0.65 * b, -0.35 * b, 0);
        this._rotateBoneInCloneSpace(entry.model, ra.lowerArmL, -0.35 * b, -0.15 * b, 0);
      }
    }

    let targetPitchX = 0;
    let targetYawY = 0;
    let targetRollZ = 0;
    let targetBobY = 0;
    let targetLungeZ = 0;

    if (isCrossbowRogue && isAttacking && !u.stunned) {
      // Steady ranged shooter stance with subtle shot kickback instead of melee forward bow
      const p = Math.max(0, Math.min(1, u.attackProgress));
      if (p >= 0.42 && p < 0.66) {
        const rt = (p - 0.42) / 0.24;
        const kick = Math.sin(rt * Math.PI);
        targetPitchX = -0.05 * kick;
        targetLungeZ = -0.04 * kick;
      }
    } else if (isAttacking && !u.stunned) {
      const p = Math.max(0, Math.min(1, u.attackProgress));
      if (p < 0.35) {
        const e = p / 0.35;
        targetPitchX = -0.10 * e;
        targetYawY = -0.18 * e;
        targetLungeZ = -0.04 * e;
      } else if (p < 0.65) {
        const e = (p - 0.35) / 0.30;
        targetPitchX = -0.10 + 0.30 * e;
        targetYawY = -0.18 + 0.38 * e;
        targetLungeZ = -0.04 + 0.18 * e;
        targetBobY = 0.03 * Math.sin(e * Math.PI);
      } else {
        const k = 1 - (p - 0.65) / 0.35;
        targetPitchX = 0.20 * k;
        targetYawY = 0.20 * k;
        targetLungeZ = 0.14 * k;
      }
    } else if (u.isMoving && u.dropLanded && !u.stunned) {
      entry.walkTime += dt * 0.72 * animTimeScaleMult;
      targetPitchX = 0.08;
      targetRollZ = Math.sin(entry.walkTime * 9) * 0.035;
      targetBobY = Math.abs(Math.sin(entry.walkTime * 9)) * 0.025;
    }

    const alpha = Math.min(1, Math.max(0.01, dt * 15));
    entry.curRigPitchX = THREE.MathUtils.lerp(entry.curRigPitchX, targetPitchX, alpha);
    entry.curRigYawY = THREE.MathUtils.lerp(entry.curRigYawY, targetYawY, alpha);
    entry.curRigRollZ = THREE.MathUtils.lerp(entry.curRigRollZ, targetRollZ, alpha);
    entry.curRigBobY = THREE.MathUtils.lerp(entry.curRigBobY, targetBobY, alpha);
    entry.curRigLungeZ = THREE.MathUtils.lerp(entry.curRigLungeZ, targetLungeZ, alpha);

    return {
      rigPitchX: entry.curRigPitchX,
      rigYawY: entry.curRigYawY,
      rigRollZ: entry.curRigRollZ,
      rigBobY: entry.curRigBobY,
      rigLungeZ: entry.curRigLungeZ
    };
  }

  private _rotateBoneInCloneSpace(
    clone: THREE.Object3D,
    bone: THREE.Bone | null,
    rx: number,
    ry: number,
    rz: number
  ): void {
    if (!bone) return;
    if (Math.abs(rx) < 1e-4 && Math.abs(ry) < 1e-4 && Math.abs(rz) < 1e-4) return;
    const cloneQ = new THREE.Quaternion();
    clone.getWorldQuaternion(cloneQ);
    const boneQ = new THREE.Quaternion();
    bone.getWorldQuaternion(boneQ);
    const relQ = boneQ.invert().multiply(cloneQ);

    _qTarget.identity();
    if (Math.abs(ry) > 1e-4) {
      const axY = new THREE.Vector3(0, 1, 0).applyQuaternion(relQ).normalize();
      _qTarget.multiply(_qRunicY.setFromAxisAngle(axY, ry));
    }
    if (Math.abs(rx) > 1e-4) {
      const axX = new THREE.Vector3(1, 0, 0).applyQuaternion(relQ).normalize();
      _qTarget.multiply(_qRunicX.setFromAxisAngle(axX, rx));
    }
    if (Math.abs(rz) > 1e-4) {
      const axZ = new THREE.Vector3(0, 0, 1).applyQuaternion(relQ).normalize();
      _qTarget.multiply(_qRunicZ.setFromAxisAngle(axZ, rz));
    }
    bone.quaternion.multiply(_qTarget);
    bone.updateMatrixWorld(true);
  }

  private _createSkeletonGuardClone(team: 'blue' | 'red'): ActiveUnitEntry | null {
    return this._createKayKitClone('skeletonguard', team);
  }

  private _updateSkeletonGuardUnitAnimation(
    entry: ActiveUnitEntry,
    u: UnitSyncInput,
    dt: number
  ): { rigPitchX: number; rigYawY: number; rigRollZ: number; rigBobY: number; rigLungeZ: number } {
    return this._updateKayKitUnitAnimation(entry, u, dt);
  }

  private _renderKayKitPortrait(kind: string): string | null {
    const template = this.kaykitTemplates[kind];
    if (!template) return null;
    try {
      const w = 200;
      const h = 240;
      const glCanvas = document.createElement('canvas');
      glCanvas.width = w;
      glCanvas.height = h;

      const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        alpha: true,
        antialias: !this.isSoftwareGl,
        preserveDrawingBuffer: true
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.45;
      roomEnv.dispose();
      pmrem.dispose();

      scene.add(new THREE.HemisphereLight(0xdff6ff, 0x1e293b, 1.25));
      const key = new THREE.DirectionalLight(0xffffff, 2.35);
      key.position.set(-2.2, 3.5, 3.0);
      scene.add(key);

      const wrapper = new THREE.Group();
      const clone = SkeletonUtils.clone(template);
      clone.updateMatrixWorld(true);

      const targetH = kind === 'skeleton_minion' ? 1.20 : 1.55;
      const box = new THREE.Box3().setFromObject(clone);
      const size = new THREE.Vector3();
      box.getSize(size);
      const sf = (size.y < 0.05 || !isFinite(size.y)) ? targetH : (targetH / size.y);
      clone.scale.setScalar(sf);
      clone.updateMatrixWorld(true);
      const boxS = new THREE.Box3().setFromObject(clone);
      const cenS = new THREE.Vector3();
      boxS.getCenter(cenS);
      clone.position.set(-cenS.x, -boxS.min.y, -cenS.z);

      const mats: THREE.MeshStandardMaterial[] = [];
      clone.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.frustumCulled = false;
          const mat = new THREE.MeshStandardMaterial({
            map: this.skeletonTexture,
            color: 0xffffff,
            roughness: 0.75,
            metalness: 0.1
          });
          mesh.material = mat;
          mats.push(mat);
        }
      });

      let portraitMixer: THREE.AnimationMixer | null = null;
      const clip = this.kaykitClips.find(c => /idle|walking_a/i.test(c.name)) || this.kaykitClips[0];
      if (clip) {
        portraitMixer = new THREE.AnimationMixer(clone);
        const act = portraitMixer.clipAction(clip);
        act.play();
        portraitMixer.update(0.3);
      }

      wrapper.add(clone);
      wrapper.position.set(0, -0.48, 0);
      wrapper.rotation.set(0.05, -0.25, 0);
      scene.add(wrapper);

      const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 20);
      camera.position.set(0, 0.9, 3.2);
      camera.lookAt(0, 0.8, 0);

      renderer.render(scene, camera);

      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx) return null;

      const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 10, w * 0.5, h * 0.5, h * 0.72);
      bg.addColorStop(0, '#1e293b');
      bg.addColorStop(0.52, '#0f172a');
      bg.addColorStop(1, '#090d16');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.drawImage(glCanvas, 0, 0, w, h);

      const vig = ctx.createLinearGradient(0, h * 0.72, 0, h);
      vig.addColorStop(0, 'rgba(9, 13, 22, 0)');
      vig.addColorStop(1, 'rgba(9, 13, 22, 0.65)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, h * 0.72, w, h);

      const dataUrl = out.toDataURL('image/png');

      if (portraitMixer) {
        portraitMixer.stopAllAction();
        portraitMixer.uncacheRoot(clone);
      }
      for (const m of mats) m.dispose();
      envRT.dispose();
      renderer.dispose();
      return dataUrl;
    } catch (err) {
      console.warn('[KayKit] Portrait failed:', err);
      return null;
    }
  }

  /**
   * Instantiates an independent 3D Espectro Fúngico unit via SkeletonUtils.clone(fungusTemplate).
   * - Clean standard bioluminescent MeshStandardMaterial per team (NO onBeforeCompile / NO custom GLSL).
   * - Plays native FBX animation clip via THREE.AnimationMixer.
   */
  private _createFungusClone(team: 'blue' | 'red'): ActiveUnitEntry | null {
    if (!this.fungusTemplate) return null;
    const root = new THREE.Group();
    const rig = new THREE.Group();
    const modelHolder = new THREE.Group();
    modelHolder.scale.setScalar(this.fungusNorm.scale);

    const clone = SkeletonUtils.clone(this.fungusTemplate);
    clone.position.set(this.fungusNorm.offsetX, this.fungusNorm.offsetY, this.fungusNorm.offsetZ);
    modelHolder.add(clone);

    const isBlue = team === 'blue';
    const baseTeamColor = new THREE.Color(isBlue ? FUNGUS_BLUE_EMISSIVE : FUNGUS_RED_EMISSIVE);
    const materials: THREE.MeshStandardMaterial[] = [];

    let hasSkinnedMesh = false;
    clone.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        hasSkinnedMesh = true;
      }
    });
    const fungusBones = collectFungusBones(clone);

    const makeFungusMat = (): THREE.MeshStandardMaterial => {
      const mat = new THREE.MeshStandardMaterial({
        map: this.fungusTexture,
        color: isBlue ? 0xffffff : 0xff5555,
        roughness: 0.6,
        metalness: 0.0,
        emissive: isBlue ? 0x000000 : 0x330000,
        emissiveIntensity: isBlue ? 0 : 0.2
      });
      materials.push(mat);
      return mat;
    };

    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.frustumCulled = false;
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = false;
        mesh.material = makeFungusMat();
      }
    });

    const fungusArms = collectFungusRightArmRig(clone);

    let mixer: THREE.AnimationMixer | null = null;
    let walkAction: THREE.AnimationAction | null = null;
    if (this.fungusClip) {
      mixer = new THREE.AnimationMixer(clone);
      walkAction = mixer.clipAction(this.fungusClip);
      walkAction.setLoop(THREE.LoopRepeat, Infinity);
      walkAction.play();
      walkAction.time = Math.random() * Math.max(0.1, this.fungusClip.duration);
      mixer.update(0);
    }

    rig.add(modelHolder);
    root.add(rig);

    return {
      modelKind: 'fungus',
      root,
      rig,
      model: clone,
      materials,
      outlineMaterials: [],
      uniformsList: [],
      runicUniformsList: [],
      swipeTrailMesh: null,
      swipeTrailMat: null,
      swipeTrailUniforms: null,
      mixer,
      walkAction,
      idleAction: null,
      attackAction: null,
      activeAnimState: 'walk',
      animSpeedJitter: 1,
      walkWeight: 1,
      attackBlend: 0,
      bones: { spines: [], shoulders: [], upperArms: [], forearms: [] },
      runicBones: null,
      zombieArms: null,
      fungusArms,
      hasSkinnedMesh,
      fungusBones,
      yaw: team === 'blue' ? Math.PI : 0,
      team,
      isGolemite: false,
      baseTeamColor,
      landedTimer: 0,
      wasLanded: true,
      flashRemainingMs: 0,
      lastInputFlashMs: 0,
      punchSide: 1,
      prevAttackProgress: -1,
      curRigPitchX: 0,
      curRigYawY: 0,
      curRigRollZ: 0,
      curRigBobY: 0,
      curRigLungeZ: 0,
      walkTime: Math.random() * Math.PI * 2,
      curSx: 1,
      curSy: 1,
      curSz: 1
    };
  }

  /**
   * Instantiates an independent Bebé Dragón (bbdragon.glb) swarm unit via SkeletonUtils.clone.
   * - Small agile swarm proportions (~0.55x prior dragon) flying low at y = 0.22 above its team ring.
   * - Continuously loops 'Dragons_2000194_2_1' (all .position/.scale stripped; never '_2_6')
   *   and drives wing bones procedurally each frame with fast flapping + forward pitch on attack.
   */
  private _createBabyDragonClone(team: 'blue' | 'red'): ActiveUnitEntry | null {
    if (!this.babyDragonTemplate) return null;
    const root = new THREE.Group();
    const rig = new THREE.Group();
    const modelHolder = new THREE.Group();
    modelHolder.scale.setScalar(this.babyDragonNorm.scale);

    const clone = SkeletonUtils.clone(this.babyDragonTemplate);
    clone.position.set(this.babyDragonNorm.offsetX, this.babyDragonNorm.offsetY, this.babyDragonNorm.offsetZ);
    modelHolder.add(clone);

    const isBlue = team === 'blue';
    const baseTeamColor = new THREE.Color(isBlue ? 0xa855f7 : 0xef4444);
    const materials: THREE.MeshStandardMaterial[] = [];

    let mouthBone: THREE.Bone | null = null;
    let fallbackHeadBone: THREE.Bone | null = null;
    const babyDragonWingRoots: THREE.Bone[] = [];
    const babyDragonWingTips: THREE.Bone[] = [];
    const fallbackWingBones: THREE.Bone[] = [];

    clone.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        const b = obj as THREE.Bone;
        const bn = b.name.toLowerCase();
        if (bn.includes('jaw') || bn.includes('mouth') || bn.includes('bone018')) {
          mouthBone = b;
        } else if (bn.includes('head')) {
          fallbackHeadBone = b;
        }
        // Primary wing joints in bbdragon.glb: Bone006_045 (L) & Bone012_051 (R), tips Bone013_046 & Bone007_052
        if (/^(?:bone006|bone012)(?:_\d+)?$/.test(bn) || /wing|ala/.test(bn)) {
          babyDragonWingRoots.push(b);
        } else if (/^(?:bone013|bone007)(?:_\d+)?$/.test(bn)) {
          babyDragonWingTips.push(b);
        } else if (/arm|l_|r_/.test(bn) && !/leg|thigh|calf|foot|toe|finger|clavicle|forearm|hand/.test(bn)) {
          fallbackWingBones.push(b);
        }
      }

      const mesh = obj as THREE.Mesh;
      const skinned = obj as THREE.SkinnedMesh;
      if (mesh.isMesh || skinned.isSkinnedMesh) {
        mesh.visible = true;
        mesh.frustumCulled = false;
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = false;
        mesh.renderOrder = 13;

        const cloneMat = (src: THREE.Material | null): THREE.MeshStandardMaterial => {
          if (src && (src as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const cm = src.clone() as THREE.MeshStandardMaterial;
            cm.roughnessMap = null;
            cm.metalnessMap = null;
            cm.metalness = 0.14;
            cm.roughness = 0.58;
            if (cm.map) {
              cm.map.colorSpace = THREE.SRGBColorSpace;
              cm.map.needsUpdate = true;
            }
            const baseRgb: [number, number, number] = isBlue ? [1.20, 1.12, 1.26] : [1.34, 0.88, 0.94];
            cm.color.setRGB(baseRgb[0], baseRgb[1], baseRgb[2]);
            cm.emissive = new THREE.Color(isBlue ? 0x3b1764 : 0x6b141a);
            cm.emissiveIntensity = 0.26;
            cm.userData = {
              ...(cm.userData || {}),
              baseRgb,
              baseEmissiveHex: cm.emissive.getHex(),
              baseEmissiveIntensity: cm.emissiveIntensity
            };
            materials.push(cm);
            return cm;
          }
          const baseRgb: [number, number, number] = isBlue ? [1.12, 0.98, 1.22] : [1.28, 0.82, 0.86];
          const fallback = new THREE.MeshStandardMaterial({
            color: isBlue ? 0xa855f7 : 0xdc2626,
            roughness: 0.58,
            metalness: 0.14,
            emissive: isBlue ? 0x3b1764 : 0x6b141a,
            emissiveIntensity: 0.26
          });
          fallback.userData = {
            baseRgb,
            baseEmissiveHex: fallback.emissive.getHex(),
            baseEmissiveIntensity: fallback.emissiveIntensity
          };
          materials.push(fallback);
          return fallback;
        };

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => cloneMat(m));
        } else {
          mesh.material = cloneMat(mesh.material);
        }
      }
    });

    if (babyDragonWingRoots.length === 0 && fallbackWingBones.length > 0) {
      babyDragonWingRoots.push(...fallbackWingBones);
    }

    const mixer = new THREE.AnimationMixer(clone);
    let walkAction: THREE.AnimationAction | null = null;
    if (this.babyDragonWalkClip) {
      walkAction = mixer.clipAction(this.babyDragonWalkClip);
      walkAction.setLoop(THREE.LoopRepeat, Infinity);
    }

    const animSpeedJitter = 0.95 + Math.random() * 0.10;
    if (walkAction) {
      walkAction.enabled = true;
      walkAction.setEffectiveWeight(1);
      walkAction.timeScale = 1.0 * animSpeedJitter;
      walkAction.play();
      walkAction.time = Math.random() * Math.max(0.1, walkAction.getClip().duration);
      mixer.update(0);
    }

    rig.add(modelHolder);
    root.add(rig);

    const resolvedMouth = mouthBone || fallbackHeadBone;
    const babyDragonFlapOffset = Math.random() * Math.PI * 2;

    return {
      modelKind: 'baby_dragon',
      root,
      rig,
      model: clone,
      materials,
      outlineMaterials: [],
      uniformsList: [],
      runicUniformsList: [],
      swipeTrailMesh: null,
      swipeTrailMat: null,
      swipeTrailUniforms: null,
      mixer,
      walkAction,
      idleAction: null,
      attackAction: walkAction,
      activeAnimState: 'walk',
      animSpeedJitter,
      walkWeight: 1,
      attackBlend: 0,
      bones: { spines: [], shoulders: [], upperArms: [], forearms: [] },
      runicBones: null,
      zombieArms: null,
      fungusArms: null,
      weaponObject: resolvedMouth,
      rightHandBone: resolvedMouth,
      yaw: team === 'blue' ? Math.PI : 0,
      team,
      isGolemite: false,
      baseTeamColor,
      landedTimer: 0,
      wasLanded: true,
      flashRemainingMs: 0,
      lastInputFlashMs: 0,
      punchSide: 1,
      prevAttackProgress: -1,
      dragonAttackTiltTimer: 0,
      babyDragonWingRoots,
      babyDragonWingTips,
      babyDragonFlapOffset,
      curRigPitchX: 0,
      curRigYawY: 0,
      curRigRollZ: 0,
      curRigBobY: 0,
      curRigLungeZ: 0,
      walkTime: Math.random() * Math.PI * 2,
      curSx: 1,
      curSy: 1,
      curSz: 1
    };
  }

  private _updateBabyDragonUnitAnimation(
    entry: ActiveUnitEntry,
    u: UnitSyncInput,
    dt: number,
    time: number
  ): { rigPitchX: number; rigYawY: number; rigRollZ: number; rigBobY: number; rigLungeZ: number } {
    if (u.frozen) {
      if (entry.walkAction) entry.walkAction.timeScale = 0;
      return {
        rigPitchX: entry.curRigPitchX,
        rigYawY: entry.curRigYawY,
        rigRollZ: entry.curRigRollZ,
        rigBobY: entry.curRigBobY,
        rigLungeZ: entry.curRigLungeZ
      };
    }

    const { animTimeScaleMult } = computeUnitSpellModifiers({
      frozen: u.frozen,
      raged: u.raged,
      poisoned: u.poisoned,
      chilled: u.chilled
    });

    const FIRE_THRESHOLD = 0.48;
    if (!u.stunned && u.attackProgress >= FIRE_THRESHOLD && entry.prevAttackProgress < FIRE_THRESHOLD) {
      entry.dragonAttackTiltTimer = 0.25;
    }

    if (entry.mixer && entry.walkAction) {
      entry.walkAction.timeScale = u.stunned
        ? 0
        : 1.0 * entry.animSpeedJitter * animTimeScaleMult;
      entry.mixer.update(dt);
    }

    const flapOffset = entry.babyDragonFlapOffset ?? 0;
    if (!u.stunned) {
      const flapAngle = Math.sin(time * 14 + flapOffset) * 0.55;
      if (entry.babyDragonWingRoots) {
        for (const wb of entry.babyDragonWingRoots) {
          wb.rotateZ(flapAngle);
        }
      }
      if (entry.babyDragonWingTips) {
        for (const tip of entry.babyDragonWingTips) {
          tip.rotateZ(flapAngle * 0.35);
        }
      }
    }

    entry.prevAttackProgress = u.attackProgress;

    let targetPitchX = 0;
    const targetYawY = 0;
    let targetRollZ = 0;
    const targetBobY = Math.sin(time * 10 + flapOffset) * 0.04;
    const targetLungeZ = 0;

    const tiltActive = (entry.dragonAttackTiltTimer || 0) > 0 && !u.stunned;
    if (tiltActive) {
      entry.dragonAttackTiltTimer = Math.max(0, (entry.dragonAttackTiltTimer || 0) - dt);
      targetPitchX = 0.28;
    } else if (u.isMoving && u.dropLanded && !u.stunned) {
      targetPitchX = 0.05;
      targetRollZ = Math.sin(time * 5.2 + flapOffset) * 0.04;
    }

    const pitchLambda = tiltActive ? 22 : 12;
    const smoothAlpha = 1 - Math.exp(-14 * dt);
    entry.curRigPitchX = THREE.MathUtils.damp(entry.curRigPitchX, targetPitchX, pitchLambda, dt);
    entry.curRigYawY = THREE.MathUtils.lerp(entry.curRigYawY, targetYawY, smoothAlpha);
    entry.curRigRollZ = THREE.MathUtils.lerp(entry.curRigRollZ, targetRollZ, smoothAlpha);
    entry.curRigBobY = THREE.MathUtils.lerp(entry.curRigBobY, targetBobY, smoothAlpha);
    entry.curRigLungeZ = targetLungeZ;

    return {
      rigPitchX: entry.curRigPitchX,
      rigYawY: entry.curRigYawY,
      rigRollZ: entry.curRigRollZ,
      rigBobY: entry.curRigBobY,
      rigLungeZ: entry.curRigLungeZ
    };
  }

  private _cleanupUnit(entry: ActiveUnitEntry): void {
    if (entry.mixer) {
      entry.mixer.stopAllAction();
      entry.mixer.uncacheRoot(entry.model);
    }
    if (this.scene) {
      this.scene.remove(entry.root);
    }
    this._disposeMaterials(
      entry.materials,
      entry.outlineMaterials,
      entry.swipeTrailMat,
      entry.royalAuraMats,
      entry.volcanicShieldMat,
      entry.volcanicShieldWireMat,
      entry.magmaHpSprite?.material as THREE.SpriteMaterial | undefined,
      entry.magmaHpTexture
    );
  }

  private _cleanupDying(dying: DyingUnitEntry): void {
    if (dying.mixer) {
      dying.mixer.stopAllAction();
      dying.mixer.uncacheRoot(dying.model);
    }
    if (this.scene) {
      this.scene.remove(dying.root);
    }
    this._disposeMaterials(
      dying.materials,
      dying.outlineMaterials,
      dying.swipeTrailMat,
      dying.royalAuraMats,
      dying.volcanicShieldMat,
      dying.volcanicShieldWireMat,
      dying.magmaHpSprite?.material as THREE.SpriteMaterial | undefined,
      dying.magmaHpTexture
    );
  }

  private _disposeMaterials(
    materials: UnitMeshMaterial[],
    outlineMaterials: THREE.MeshBasicMaterial[],
    swipeTrailMat?: THREE.ShaderMaterial | null,
    royalAuraMats?: Array<{ mat: THREE.MeshBasicMaterial | THREE.SpriteMaterial; baseOpacity: number; isWeapon?: boolean }>,
    volcanicShieldMat?: THREE.MeshBasicMaterial | null,
    volcanicShieldWireMat?: THREE.MeshBasicMaterial | null,
    magmaHpMat?: THREE.SpriteMaterial | null,
    magmaHpTexture?: THREE.CanvasTexture | null
  ): void {
    for (const mat of materials) mat.dispose();
    for (const omat of outlineMaterials) omat.dispose();
    if (swipeTrailMat) swipeTrailMat.dispose();
    if (royalAuraMats) {
      for (const item of royalAuraMats) item.mat.dispose();
    }
    if (volcanicShieldMat) volcanicShieldMat.dispose();
    if (volcanicShieldWireMat) volcanicShieldWireMat.dispose();
    if (magmaHpMat) magmaHpMat.dispose();
    if (magmaHpTexture) magmaHpTexture.dispose();
  }

  private _renderCardPortrait(): string | null {
    if (!this.fbxTemplate) return null;
    try {
      const w = 200;
      const h = 240;
      const glCanvas = document.createElement('canvas');
      glCanvas.width = w;
      glCanvas.height = h;

      const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        alpha: true,
        antialias: !this.isSoftwareGl,
        preserveDrawingBuffer: true
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.38;
      roomEnv.dispose();
      pmrem.dispose();

      scene.add(new THREE.HemisphereLight(0xddeeff, 0x222222, 1.1));

      const key = new THREE.DirectionalLight(0xffffff, 2.5);
      key.position.set(-2.4, 3.8, 2.8);
      scene.add(key);

      const cyanRim = new THREE.DirectionalLight(0x00e5ff, 1.45);
      cyanRim.position.set(2.6, 1.8, -1.8);
      scene.add(cyanRim);

      const wrapper = new THREE.Group();
      const clone = SkeletonUtils.clone(this.fbxTemplate);
      clone.position.set(this.fbxNorm.offsetX, this.fbxNorm.offsetY, this.fbxNorm.offsetZ);
      clone.scale.setScalar(this.fbxNorm.scale);

      const mats: THREE.MeshStandardMaterial[] = [];
      const outlineMats: THREE.MeshBasicMaterial[] = [];
      const toOutline: Array<{ mesh: THREE.Mesh; parent: THREE.Object3D }> = [];

      clone.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.frustumCulled = false;
          const { material, uniforms } = createVolcanicRockMaterial(
            BLUE_VEIN_COLOR,
            this.rawGeomMin,
            this.rawGeomSize
          );
          uniforms.uGlowBoost.value = 1.25;
          mesh.material = material;
          mats.push(material);
          if (mesh.parent) toOutline.push({ mesh, parent: mesh.parent });
        }
      });

      for (const { mesh, parent } of toOutline) {
        const omat = createCartoonOutlineMaterial(this.rawOutlineWidth * 0.95);
        outlineMats.push(omat);
        let om: THREE.Mesh;
        if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
          const sm = mesh as THREE.SkinnedMesh;
          const som = new THREE.SkinnedMesh(sm.geometry, omat);
          som.bind(sm.skeleton, sm.bindMatrix);
          om = som;
        } else {
          om = new THREE.Mesh(mesh.geometry, omat);
        }
        om.position.copy(mesh.position);
        om.quaternion.copy(mesh.quaternion);
        om.scale.copy(mesh.scale);
        om.frustumCulled = false;
        parent.add(om);
      }

      let portraitMixer: THREE.AnimationMixer | null = null;
      if (this.walkClip) {
        portraitMixer = new THREE.AnimationMixer(clone);
        const act = portraitMixer.clipAction(this.walkClip);
        act.play();
        portraitMixer.update(0.18);
      }

      wrapper.add(clone);
      wrapper.position.set(0, -0.49, 0);
      wrapper.rotation.set(0.05, -0.46, 0);
      scene.add(wrapper);

      const camera = new THREE.PerspectiveCamera(32, w / h, 0.1, 20);
      camera.position.set(0, 0.12, 2.25);
      camera.lookAt(0, 0.02, 0);

      renderer.render(scene, camera);

      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx) return null;

      const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 10, w * 0.5, h * 0.5, h * 0.72);
      bg.addColorStop(0, '#0c3b5e');
      bg.addColorStop(0.5, '#0f1c2e');
      bg.addColorStop(1, '#090d16');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.5, h * 0.52, 6, w * 0.5, h * 0.52, 76);
      glow.addColorStop(0, 'rgba(0, 229, 255, 0.34)');
      glow.addColorStop(0.55, 'rgba(0, 229, 255, 0.10)');
      glow.addColorStop(1, 'rgba(0, 229, 255, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.drawImage(glCanvas, 0, 0, w, h);

      const vig = ctx.createLinearGradient(0, h * 0.72, 0, h);
      vig.addColorStop(0, 'rgba(9, 13, 22, 0)');
      vig.addColorStop(1, 'rgba(9, 13, 22, 0.62)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, h * 0.72, w, h);

      ctx.save();
      ctx.fillStyle = 'rgba(2, 132, 199, 0.92)';
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(w - 50, 10, 40, 24, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 13px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('3D', w - 30, 22.5);
      ctx.restore();

      const dataUrl = out.toDataURL('image/png');

      if (portraitMixer) {
        portraitMixer.stopAllAction();
        portraitMixer.uncacheRoot(clone);
      }
      for (const m of mats) m.dispose();
      for (const om of outlineMats) om.dispose();
      envRT.dispose();
      renderer.dispose();
      const gl = glCanvas.getContext('webgl2') || glCanvas.getContext('webgl');
      const lose = gl?.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();

      return dataUrl;
    } catch (err) {
      console.warn('[Golem3D] Portrait render failed:', err);
      return null;
    }
  }

  private _renderRunicCardPortrait(): string | null {
    if (!this.runicTemplate) return null;
    try {
      const w = 200;
      const h = 240;
      const glCanvas = document.createElement('canvas');
      glCanvas.width = w;
      glCanvas.height = h;

      const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        alpha: true,
        antialias: !this.isSoftwareGl,
        preserveDrawingBuffer: true
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.45;
      roomEnv.dispose();
      pmrem.dispose();

      scene.add(new THREE.HemisphereLight(0xdff6ff, 0x1e293b, 1.2));

      const key = new THREE.DirectionalLight(0xffffff, 2.3);
      key.position.set(-2.2, 3.6, 3.0);
      scene.add(key);

      const runeRim = new THREE.DirectionalLight(0x22d3ee, 1.5);
      runeRim.position.set(2.5, 1.8, -1.6);
      scene.add(runeRim);

      const wrapper = new THREE.Group();
      const modelHolder = new THREE.Group();
      modelHolder.scale.setScalar(1 / Math.max(1e-4, this.runicRawHeight));
      const clone = SkeletonUtils.clone(this.runicTemplate);
      clone.position.set(this.runicNorm.offsetX, this.runicNorm.offsetY, this.runicNorm.offsetZ);
      modelHolder.add(clone);

      const mats: THREE.MeshStandardMaterial[] = [];
      clone.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.frustumCulled = false;
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => {
              const { material, uniforms } = cloneRunicMaterial(m, 'blue');
              uniforms.uGlowBoost.value = 1.35;
              mats.push(material);
              return material;
            });
          } else if (mesh.material) {
            const { material, uniforms } = cloneRunicMaterial(mesh.material, 'blue');
            uniforms.uGlowBoost.value = 1.35;
            mesh.material = material;
            mats.push(material);
          }
        }
      });

      const portraitBones = collectRunicBones(clone, this.runicRawHeight, this.runicClip);

      let portraitMixer: THREE.AnimationMixer | null = null;
      if (this.runicClip) {
        portraitMixer = new THREE.AnimationMixer(clone);
        const act = portraitMixer.clipAction(this.runicClip);
        act.play();
        portraitMixer.update(0.25);
      }
      // Apply the tucked arms-at-hips base posture to the card portrait so it matches the arena unit
      for (const h of portraitBones.allHandles) {
        if (h.hasClipRotation) {
          h.bone.quaternion.multiply(h.baseOffsetQuat);
        } else {
          h.bone.quaternion.copy(h.baseRotation);
        }
      }

      wrapper.add(modelHolder);
      wrapper.position.set(0, -0.50, 0);
      wrapper.rotation.set(0.06, -0.34, 0);
      scene.add(wrapper);

      // Slightly wider framing so both massive floating fists & mossy shoulders fit cleanly in the card portrait
      const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 20);
      camera.position.set(0, 0.14, 2.85);
      camera.lookAt(0, 0.02, 0);

      renderer.render(scene, camera);

      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx) return null;

      // Deep mossy-emerald to arcane-cyan backdrop distinguishing Gólem Rúnico from volcanic Gólem 3D
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 10, w * 0.5, h * 0.5, h * 0.72);
      bg.addColorStop(0, '#0d4a4e');
      bg.addColorStop(0.52, '#0f252b');
      bg.addColorStop(1, '#081116');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.5, h * 0.50, 8, w * 0.5, h * 0.50, 78);
      glow.addColorStop(0, 'rgba(34, 211, 238, 0.34)');
      glow.addColorStop(0.55, 'rgba(52, 211, 153, 0.12)');
      glow.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.drawImage(glCanvas, 0, 0, w, h);

      const vig = ctx.createLinearGradient(0, h * 0.72, 0, h);
      vig.addColorStop(0, 'rgba(8, 17, 22, 0)');
      vig.addColorStop(1, 'rgba(8, 17, 22, 0.65)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, h * 0.72, w, h);

      ctx.save();
      ctx.fillStyle = 'rgba(13, 148, 136, 0.94)';
      ctx.strokeStyle = 'rgba(165, 243, 252, 0.92)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(w - 64, 10, 54, 24, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 12px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('RUNA', w - 37, 22.5);
      ctx.restore();

      const dataUrl = out.toDataURL('image/png');

      if (portraitMixer) {
        portraitMixer.stopAllAction();
        portraitMixer.uncacheRoot(clone);
      }
      for (const m of mats) m.dispose();
      envRT.dispose();
      renderer.dispose();
      const gl = glCanvas.getContext('webgl2') || glCanvas.getContext('webgl');
      const lose = gl?.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();

      return dataUrl;
    } catch (err) {
      console.warn('[GolemRunic] Portrait render failed:', err);
      return null;
    }
  }

  private _renderZombieCardPortrait(): string | null {
    if (!this.zombieTemplate) return null;
    try {
      const w = 200;
      const h = 240;
      const glCanvas = document.createElement('canvas');
      glCanvas.width = w;
      glCanvas.height = h;

      const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        alpha: true,
        antialias: !this.isSoftwareGl,
        preserveDrawingBuffer: true
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.45;
      roomEnv.dispose();
      pmrem.dispose();

      scene.add(new THREE.HemisphereLight(0xdff6ff, 0x1e293b, 1.25));

      const key = new THREE.DirectionalLight(0xffffff, 2.35);
      key.position.set(-2.2, 3.5, 3.0);
      scene.add(key);

      const rim = new THREE.DirectionalLight(0x84cc16, 1.35);
      rim.position.set(2.4, 1.8, -1.6);
      scene.add(rim);

      const mats: THREE.MeshStandardMaterial[] = [];
      const mixers: THREE.AnimationMixer[] = [];
      const clones: THREE.Object3D[] = [];
      const unitScale = 1 / Math.max(1e-4, this.zombieRawHeight);

      // Render a compact 3-zombie horde cluster for the card portrait (front leader + 2 flanking zombies)
      const cluster = [
        { x: 0, y: -0.48, z: 0.14, rotY: -0.22, sc: 1.0, phase: 0.25 },
        { x: -0.44, y: -0.48, z: -0.26, rotY: 0.14, sc: 0.88, phase: 0.72 },
        { x: 0.44, y: -0.48, z: -0.24, rotY: -0.42, sc: 0.88, phase: 0.50 }
      ];

      for (const spec of cluster) {
        const wrapper = new THREE.Group();
        const holder = new THREE.Group();
        holder.scale.setScalar(unitScale * spec.sc);
        const clone = SkeletonUtils.clone(this.zombieTemplate);
        clone.position.set(this.zombieNorm.offsetX, this.zombieNorm.offsetY, this.zombieNorm.offsetZ);
        clone.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.frustumCulled = false;
            if (Array.isArray(mesh.material)) {
              mesh.material = mesh.material.map((m) => {
                const cm = (m as THREE.MeshStandardMaterial).isMeshStandardMaterial
                  ? (m.clone() as THREE.MeshStandardMaterial)
                  : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.06 });
                mats.push(cm);
                return cm;
              });
            } else if (mesh.material) {
              const cm = (mesh.material as THREE.MeshStandardMaterial).isMeshStandardMaterial
                ? (mesh.material.clone() as THREE.MeshStandardMaterial)
                : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.06 });
              mesh.material = cm;
              mats.push(cm);
            }
          }
        });

        const clip = this.zombieWalkClip || this.zombieIdleClip;
        if (clip) {
          const pm = new THREE.AnimationMixer(clone);
          const act = pm.clipAction(clip);
          act.play();
          pm.update(clip.duration * spec.phase);
          mixers.push(pm);
        }

        clones.push(clone);
        holder.add(clone);
        wrapper.add(holder);
        wrapper.position.set(spec.x, spec.y, spec.z);
        wrapper.rotation.set(0.05, spec.rotY, 0);
        scene.add(wrapper);
      }

      const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 20);
      camera.position.set(0, 0.16, 2.55);
      camera.lookAt(0, 0.02, 0);

      renderer.render(scene, camera);

      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx) return null;

      const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 10, w * 0.5, h * 0.5, h * 0.72);
      bg.addColorStop(0, '#1e3a2f');
      bg.addColorStop(0.52, '#132028');
      bg.addColorStop(1, '#090d16');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.5, h * 0.52, 8, w * 0.5, h * 0.52, 76);
      glow.addColorStop(0, 'rgba(132, 204, 22, 0.28)');
      glow.addColorStop(0.55, 'rgba(56, 189, 248, 0.12)');
      glow.addColorStop(1, 'rgba(132, 204, 22, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.drawImage(glCanvas, 0, 0, w, h);

      const vig = ctx.createLinearGradient(0, h * 0.72, 0, h);
      vig.addColorStop(0, 'rgba(9, 13, 22, 0)');
      vig.addColorStop(1, 'rgba(9, 13, 22, 0.65)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, h * 0.72, w, h);

      ctx.save();
      ctx.fillStyle = 'rgba(22, 163, 74, 0.94)';
      ctx.strokeStyle = 'rgba(187, 247, 208, 0.92)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(w - 56, 10, 46, 24, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 12px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('x8 3D', w - 33, 22.5);
      ctx.restore();

      const dataUrl = out.toDataURL('image/png');

      for (let i = 0; i < mixers.length; i++) {
        mixers[i].stopAllAction();
        mixers[i].uncacheRoot(clones[i]);
      }
      for (const m of mats) m.dispose();
      envRT.dispose();
      renderer.dispose();
      const gl = glCanvas.getContext('webgl2') || glCanvas.getContext('webgl');
      const lose = gl?.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();

      return dataUrl;
    } catch (err) {
      console.warn('[Zombie3D] Portrait render failed:', err);
      return null;
    }
  }

  private _renderFungusCardPortrait(): string | null {
    if (!this.fungusTemplate) return null;
    try {
      const w = 200;
      const h = 240;
      const glCanvas = document.createElement('canvas');
      glCanvas.width = w;
      glCanvas.height = h;

      const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        alpha: true,
        antialias: !this.isSoftwareGl,
        preserveDrawingBuffer: true
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.42;
      roomEnv.dispose();
      pmrem.dispose();

      scene.add(new THREE.HemisphereLight(0xdff6ff, 0x1e293b, 1.15));

      const key = new THREE.DirectionalLight(0xffffff, 2.4);
      key.position.set(-2.2, 3.6, 3.0);
      scene.add(key);

      const bioRim = new THREE.DirectionalLight(0x00d4ff, 1.8);
      bioRim.position.set(2.5, 1.9, -1.6);
      scene.add(bioRim);

      const wrapper = new THREE.Group();
      const modelHolder = new THREE.Group();
      modelHolder.scale.setScalar(1 / Math.max(1e-4, this.fungusRawHeight));
      const clone = SkeletonUtils.clone(this.fungusTemplate);
      clone.position.set(this.fungusNorm.offsetX, this.fungusNorm.offsetY, this.fungusNorm.offsetZ);

      const portraitTex = this.fungusTexture ? this.fungusTexture.clone() : null;
      if (portraitTex) portraitTex.needsUpdate = true;
      const mats: THREE.MeshStandardMaterial[] = [];
      clone.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.frustumCulled = false;
          const m = new THREE.MeshStandardMaterial({
            map: portraitTex,
            color: FUNGUS_BLUE_COLOR,
            roughness: FUNGUS_ROUGHNESS,
            metalness: FUNGUS_METALNESS,
            emissive: FUNGUS_BLUE_EMISSIVE,
            emissiveIntensity: FUNGUS_BLUE_EMISSIVE_INTENSITY
          });
          mesh.material = m;
          mats.push(m);
        }
      });

      let portraitMixer: THREE.AnimationMixer | null = null;
      if (this.fungusClip) {
        portraitMixer = new THREE.AnimationMixer(clone);
        const act = portraitMixer.clipAction(this.fungusClip);
        act.play();
        portraitMixer.update(0.35);
      }

      modelHolder.add(clone);
      wrapper.add(modelHolder);
      wrapper.position.set(0.02, -0.50, 0);
      wrapper.rotation.set(0.05, -0.32, 0);
      scene.add(wrapper);

      const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 20);
      camera.position.set(0, 0.12, 2.55);
      camera.lookAt(0, 0.02, 0);

      renderer.render(scene, camera);

      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx) return null;

      const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 10, w * 0.5, h * 0.5, h * 0.72);
      bg.addColorStop(0, '#162d47');
      bg.addColorStop(0.52, '#1a1b34');
      bg.addColorStop(1, '#080b14');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.5, h * 0.50, 6, w * 0.5, h * 0.50, 76);
      glow.addColorStop(0, 'rgba(0, 212, 255, 0.34)');
      glow.addColorStop(0.55, 'rgba(99, 102, 241, 0.14)');
      glow.addColorStop(1, 'rgba(0, 212, 255, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.drawImage(glCanvas, 0, 0, w, h);

      // Subtle glowing spore specks floating in the card frame
      const sporeDots = [
        [34, 62, 3.2], [164, 78, 2.8], [46, 158, 2.4],
        [152, 162, 3.4], [136, 44, 2.1], [62, 92, 2.0]
      ];
      for (const [sx, sy, sr] of sporeDots) {
        ctx.fillStyle = 'rgba(0, 212, 255, 0.72)';
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }

      const vig = ctx.createLinearGradient(0, h * 0.72, 0, h);
      vig.addColorStop(0, 'rgba(8, 11, 20, 0)');
      vig.addColorStop(1, 'rgba(8, 11, 20, 0.65)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, h * 0.72, w, h);

      ctx.save();
      ctx.fillStyle = 'rgba(14, 116, 144, 0.94)';
      ctx.strokeStyle = 'rgba(165, 243, 252, 0.92)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(w - 50, 10, 40, 24, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 13px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('3D', w - 30, 22.5);
      ctx.restore();

      const dataUrl = out.toDataURL('image/png');

      if (portraitMixer) {
        portraitMixer.stopAllAction();
        portraitMixer.uncacheRoot(clone);
      }
      for (const m of mats) m.dispose();
      if (portraitTex) portraitTex.dispose();
      envRT.dispose();
      renderer.dispose();
      const gl = glCanvas.getContext('webgl2') || glCanvas.getContext('webgl');
      const lose = gl?.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();

      return dataUrl;
    } catch (err) {
      console.warn('[Fungus3D] Portrait render failed:', err);
      return null;
    }
  }

  private _renderBabyDragonCardPortrait(): string | null {
    if (!this.babyDragonTemplate) return null;
    try {
      const w = 200;
      const h = 240;
      const glCanvas = document.createElement('canvas');
      glCanvas.width = w;
      glCanvas.height = h;

      const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        alpha: true,
        antialias: !this.isSoftwareGl,
        preserveDrawingBuffer: true
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.24;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.55;
      roomEnv.dispose();
      pmrem.dispose();

      scene.add(new THREE.HemisphereLight(0xf3e8ff, 0x2e1065, 1.45));

      const key = new THREE.DirectionalLight(0xfffbeb, 2.75);
      key.position.set(-2.0, 3.2, 3.4);
      scene.add(key);

      const plasmaRim = new THREE.DirectionalLight(0xf97316, 2.1);
      plasmaRim.position.set(2.4, 1.8, -1.5);
      scene.add(plasmaRim);

      const violetRim = new THREE.DirectionalLight(0xa855f7, 1.65);
      violetRim.position.set(-2.2, 1.4, -1.8);
      scene.add(violetRim);

      const wrapper = new THREE.Group();
      const modelHolder = new THREE.Group();
      modelHolder.scale.setScalar(this.babyDragonNorm.scale);
      const clone = SkeletonUtils.clone(this.babyDragonTemplate);
      clone.position.set(this.babyDragonNorm.offsetX, this.babyDragonNorm.offsetY, this.babyDragonNorm.offsetZ);

      const mats: THREE.MeshStandardMaterial[] = [];
      clone.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        const skinned = obj as THREE.SkinnedMesh;
        if (mesh.isMesh || skinned.isSkinnedMesh) {
          mesh.visible = true;
          mesh.frustumCulled = false;

          const cloneMat = (src: THREE.Material | null): THREE.MeshStandardMaterial => {
            if (src && (src as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
              const cm = src.clone() as THREE.MeshStandardMaterial;
              cm.roughnessMap = null;
              cm.metalnessMap = null;
              cm.metalness = 0.14;
              cm.roughness = 0.60;
              if (cm.map) {
                cm.map.colorSpace = THREE.SRGBColorSpace;
                cm.map.needsUpdate = true;
              }
              cm.color.setRGB(1.22, 1.14, 1.28);
              cm.emissive = new THREE.Color(0x3b1764);
              cm.emissiveIntensity = 0.28;
              mats.push(cm);
              return cm;
            }
            const fb = new THREE.MeshStandardMaterial({
              color: 0xa855f7,
              metalness: 0.14,
              roughness: 0.58,
              emissive: new THREE.Color(0x3b1764),
              emissiveIntensity: 0.28
            });
            mats.push(fb);
            return fb;
          };

          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => cloneMat(m));
          } else {
            mesh.material = cloneMat(mesh.material);
          }
        }
      });

      let portraitMixer: THREE.AnimationMixer | null = null;
      const poseClip = this.babyDragonWalkClip;
      if (poseClip) {
        portraitMixer = new THREE.AnimationMixer(clone);
        const act = portraitMixer.clipAction(poseClip);
        act.play();
        portraitMixer.update(Math.min(0.32, poseClip.duration * 0.24));
      }
      clone.traverse((obj) => {
        if ((obj as THREE.Bone).isBone) {
          const bn = obj.name.toLowerCase();
          if (/^(?:bone006|bone012)(?:_\d+)?$/.test(bn) || /wing|ala/.test(bn)) {
            (obj as THREE.Bone).rotateZ(-0.32);
          }
        }
      });

      modelHolder.add(clone);
      wrapper.add(modelHolder);
      wrapper.rotation.set(0.10, -0.42, 0.03);
      scene.add(wrapper);
      wrapper.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(wrapper);
      const bSize = new THREE.Vector3(0.45, 0.45, 0.45);
      const bCenter = new THREE.Vector3(0, 0.22, 0);
      if (!box.isEmpty()) {
        box.getSize(bSize);
        box.getCenter(bCenter);
      }

      const camera = new THREE.PerspectiveCamera(34, w / h, 0.05, 30);
      const halfTanV = Math.tan((34 * Math.PI) / 360);
      const halfTanH = halfTanV * (w / h);
      const distV = (bSize.y * 1.42) / (2 * halfTanV);
      const distH = (bSize.x * 1.24) / (2 * halfTanH);
      const dist = Math.max(distV, distH);
      camera.position.set(bCenter.x + 0.05 * bSize.x, bCenter.y + 0.16 * bSize.y, bCenter.z + dist * 1.06);
      camera.lookAt(bCenter.x, bCenter.y, bCenter.z);

      renderer.render(scene, camera);

      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx) return null;

      const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 8, w * 0.5, h * 0.5, h * 0.74);
      bg.addColorStop(0, '#581c87');
      bg.addColorStop(0.50, '#2e1065');
      bg.addColorStop(1, '#140826');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.5, h * 0.46, 6, w * 0.5, h * 0.48, 86);
      glow.addColorStop(0, 'rgba(251, 146, 60, 0.42)');
      glow.addColorStop(0.55, 'rgba(168, 85, 247, 0.24)');
      glow.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.drawImage(glCanvas, 0, 0, w, h);

      const sparkDots: Array<[number, number, number, string]> = [
        [30, 56, 2.8, 'rgba(251, 191, 36, 0.85)'],
        [168, 66, 2.5, 'rgba(192, 132, 252, 0.85)'],
        [42, 166, 2.2, 'rgba(249, 115, 22, 0.82)'],
        [158, 174, 3.0, 'rgba(251, 191, 36, 0.85)'],
        [142, 38, 2.0, 'rgba(216, 180, 254, 0.85)'],
        [56, 94, 1.9, 'rgba(251, 146, 60, 0.80)']
      ];
      for (const [ex, ey, er, fill] of sparkDots) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(ex, ey, er, 0, Math.PI * 2);
        ctx.fill();
      }

      const vig = ctx.createLinearGradient(0, h * 0.74, 0, h);
      vig.addColorStop(0, 'rgba(16, 6, 30, 0)');
      vig.addColorStop(1, 'rgba(16, 6, 30, 0.72)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, h * 0.74, w, h);

      const dataUrl = out.toDataURL('image/png');

      if (portraitMixer) {
        portraitMixer.stopAllAction();
        portraitMixer.uncacheRoot(clone);
      }
      for (const m of mats) m.dispose();
      envRT.dispose();
      renderer.dispose();
      const gl = glCanvas.getContext('webgl2') || glCanvas.getContext('webgl');
      const lose = gl?.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();

      return dataUrl;
    } catch (err) {
      console.warn('[BebeDragon3D] Portrait render failed:', err);
      return null;
    }
  }

  /**
   * Instantiates an independent Funny Skeletons - Classic (esqueleto.glb) swarm unit
   * via SkeletonUtils.clone so each skeleton animates independently on its own team ring at y = 0.
   */
  private _createClassicSkeletonClone(team: 'blue' | 'red'): ActiveUnitEntry | null {
    if (!this.classicSkeletonTemplate) return null;
    const root = new THREE.Group();
    const rig = new THREE.Group();
    const modelHolder = new THREE.Group();
    modelHolder.scale.setScalar(this.classicSkeletonNorm.scale);

    const clone = SkeletonUtils.clone(this.classicSkeletonTemplate);
    clone.position.set(
      this.classicSkeletonNorm.offsetX,
      this.classicSkeletonNorm.offsetY,
      this.classicSkeletonNorm.offsetZ
    );
    modelHolder.add(clone);

    const isRed = team === 'red';
    const baseTeamColor = new THREE.Color(isRed ? RED_VEIN_COLOR : BLUE_VEIN_COLOR);
    const materials: THREE.MeshStandardMaterial[] = [];

    const cloneMat = (src: THREE.Material): THREE.MeshStandardMaterial => {
      const mat = (src as THREE.MeshStandardMaterial).isMeshStandardMaterial
        ? (src.clone() as THREE.MeshStandardMaterial)
        : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.08 });
      mat.color.setHex(isRed ? 0xff7777 : 0xffffff);
      const baseEmissiveHex = isRed ? 0xff4444 : 0xdbeafe;
      const baseEmissiveIntensity = mat.emissiveMap ? (isRed ? 1.6 : 1.4) : 0;
      mat.emissive.setHex(baseEmissiveHex);
      mat.emissiveIntensity = baseEmissiveIntensity;
      mat.userData = {
        ...(mat.userData || {}),
        baseEmissiveHex,
        baseEmissiveIntensity
      };
      materials.push(mat);
      return mat;
    };

    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.visible = true;
        mesh.frustumCulled = false;
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = false;
        mesh.renderOrder = 10;
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => cloneMat(m));
        } else if (mesh.material) {
          mesh.material = cloneMat(mesh.material);
        }
      }
    });

    const mixer = new THREE.AnimationMixer(clone);
    let idleAction: THREE.AnimationAction | null = null;
    let walkAction: THREE.AnimationAction | null = null;
    let attackAction: THREE.AnimationAction | null = null;

    if (this.classicSkeletonIdleClip) {
      idleAction = mixer.clipAction(this.classicSkeletonIdleClip);
      idleAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (this.classicSkeletonWalkClip) {
      walkAction =
        this.classicSkeletonWalkClip === this.classicSkeletonIdleClip && idleAction
          ? idleAction
          : mixer.clipAction(this.classicSkeletonWalkClip);
      walkAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (this.classicSkeletonAttackClip) {
      attackAction =
        this.classicSkeletonAttackClip === this.classicSkeletonWalkClip && walkAction
          ? walkAction
          : this.classicSkeletonAttackClip === this.classicSkeletonIdleClip && idleAction
            ? idleAction
            : mixer.clipAction(this.classicSkeletonAttackClip);
      attackAction.setLoop(THREE.LoopRepeat, Infinity);
    }

    const animSpeedJitter = 0.93 + Math.random() * 0.14;
    const initialAction = walkAction || idleAction;
    const initialState: 'idle' | 'walk' = walkAction ? 'walk' : 'idle';
    if (initialAction) {
      const clipDur = Math.max(0.1, initialAction.getClip().duration);
      initialAction.enabled = true;
      initialAction.setEffectiveWeight(1);
      initialAction.timeScale = (initialState === 'walk' ? 0.95 : 1.0) * animSpeedJitter;
      initialAction.play();
      initialAction.time = Math.random() * clipDur;
      mixer.update(0);
    }

    rig.add(modelHolder);
    root.add(rig);

    return {
      modelKind: 'classic_skeleton',
      root,
      rig,
      model: clone,
      materials,
      outlineMaterials: [],
      uniformsList: [],
      runicUniformsList: [],
      swipeTrailMesh: null,
      swipeTrailMat: null,
      swipeTrailUniforms: null,
      mixer,
      walkAction,
      idleAction,
      attackAction,
      activeAnimState: initialState,
      animSpeedJitter,
      walkWeight: 1,
      attackBlend: 0,
      bones: { spines: [], shoulders: [], upperArms: [], forearms: [] },
      runicBones: null,
      zombieArms: null,
      fungusArms: null,
      yaw: team === 'blue' ? Math.PI : 0,
      team,
      isGolemite: false,
      baseTeamColor,
      landedTimer: 0,
      wasLanded: true,
      flashRemainingMs: 0,
      lastInputFlashMs: 0,
      punchSide: 1,
      prevAttackProgress: -1,
      curRigPitchX: 0,
      curRigYawY: 0,
      curRigRollZ: 0,
      curRigBobY: 0,
      curRigLungeZ: 0,
      walkTime: Math.random() * Math.PI * 2,
      curSx: 1,
      curSy: 1,
      curSz: 1
    };
  }

  private _updateClassicSkeletonUnitAnimation(
    entry: ActiveUnitEntry,
    u: UnitSyncInput,
    dt: number
  ): { rigPitchX: number; rigYawY: number; rigLungeZ: number } {
    if (u.frozen) {
      if (entry.mixer) {
        for (const act of [entry.idleAction, entry.walkAction, entry.attackAction]) {
          if (act) act.timeScale = 0;
        }
      }
      return {
        rigPitchX: entry.curRigPitchX,
        rigYawY: entry.curRigYawY,
        rigLungeZ: 0
      };
    }

    const { animTimeScaleMult } = computeUnitSpellModifiers({
      frozen: u.frozen,
      raged: u.raged,
      poisoned: u.poisoned,
      chilled: u.chilled
    });
    const isAttacking = u.attackProgress >= 0;

    if (entry.mixer) {
      const targetState: 'idle' | 'walk' | 'attack' = isAttacking
        ? 'attack'
        : u.isMoving && u.dropLanded && !u.stunned
          ? 'walk'
          : 'idle';

      const actionFor = (state: 'idle' | 'walk' | 'attack'): THREE.AnimationAction | null => {
        if (state === 'attack') return entry.attackAction || entry.walkAction || entry.idleAction;
        if (state === 'walk') return entry.walkAction || entry.idleAction;
        return entry.idleAction || entry.walkAction;
      };

      if (targetState !== entry.activeAnimState) {
        const prevAction = actionFor(entry.activeAnimState);
        const nextAction = actionFor(targetState);
        if (nextAction && prevAction && nextAction !== prevAction) {
          nextAction.reset();
          nextAction.enabled = true;
          nextAction.setEffectiveWeight(1);
          nextAction.play();
          prevAction.crossFadeTo(nextAction, 0.14, true);
        } else if (nextAction && !prevAction) {
          nextAction.reset();
          nextAction.enabled = true;
          nextAction.setEffectiveWeight(1);
          nextAction.play();
        }
        entry.activeAnimState = targetState;
      }

      const activeAction = actionFor(entry.activeAnimState);
      if (activeAction) {
        if (u.stunned) {
          activeAction.timeScale = 0;
        } else if (entry.activeAnimState === 'attack') {
          const clipDur = Math.max(0.3, activeAction.getClip().duration);
          activeAction.timeScale = (clipDur / 1.6) * entry.animSpeedJitter * animTimeScaleMult;
        } else if (entry.activeAnimState === 'walk') {
          activeAction.timeScale = 0.95 * entry.animSpeedJitter * animTimeScaleMult;
        } else {
          activeAction.timeScale = 1.0 * entry.animSpeedJitter * animTimeScaleMult;
        }
      }

      entry.mixer.update(dt);
    }

    entry.curRigPitchX = THREE.MathUtils.lerp(entry.curRigPitchX, u.isMoving && !isAttacking ? 0.06 : 0, Math.min(1, dt * 10));
    entry.curRigYawY = THREE.MathUtils.lerp(entry.curRigYawY, 0, Math.min(1, dt * 10));
    entry.curRigLungeZ = 0;

    return {
      rigPitchX: entry.curRigPitchX,
      rigYawY: entry.curRigYawY,
      rigLungeZ: 0
    };
  }

  private _renderClassicSkeletonCardPortrait(): string | null {
    if (!this.classicSkeletonTemplate) return null;
    try {
      const w = 200;
      const h = 240;
      const glCanvas = document.createElement('canvas');
      glCanvas.width = w;
      glCanvas.height = h;

      const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        alpha: true,
        antialias: !this.isSoftwareGl,
        preserveDrawingBuffer: true
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.50;
      roomEnv.dispose();
      pmrem.dispose();

      scene.add(new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 1.3));

      const key = new THREE.DirectionalLight(0xffffff, 2.45);
      key.position.set(-2.2, 3.4, 3.0);
      scene.add(key);

      const rim = new THREE.DirectionalLight(0xc084fc, 1.55);
      rim.position.set(2.4, 1.8, -1.6);
      scene.add(rim);

      const mats: THREE.MeshStandardMaterial[] = [];
      const mixers: THREE.AnimationMixer[] = [];
      const clones: THREE.Object3D[] = [];
      const unitScale = 1.24 / Math.max(1e-4, this.classicSkeletonRawHeight);

      // Single imposing Giant Skeleton heroically framed for the Epic Tank portrait
      const cluster = [
        { x: 0, y: -0.58, z: 0.08, rotY: -0.26, sc: 1.0, clip: this.classicSkeletonAttackClip || this.classicSkeletonWalkClip || this.classicSkeletonIdleClip, phase: 0.34 }
      ];

      for (const spec of cluster) {
        const wrapper = new THREE.Group();
        const holder = new THREE.Group();
        holder.scale.setScalar(unitScale * spec.sc);
        const clone = SkeletonUtils.clone(this.classicSkeletonTemplate);
        clone.position.set(
          this.classicSkeletonNorm.offsetX,
          this.classicSkeletonNorm.offsetY,
          this.classicSkeletonNorm.offsetZ
        );
        clone.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.frustumCulled = false;
            const makeMat = (src: THREE.Material) => {
              const cm = (src as THREE.MeshStandardMaterial).isMeshStandardMaterial
                ? (src.clone() as THREE.MeshStandardMaterial)
                : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.08 });
              cm.color.setHex(0xffffff);
              if (cm.emissiveMap) {
                cm.emissive.setHex(0xe9d5ff);
                cm.emissiveIntensity = 1.65;
              }
              mats.push(cm);
              return cm;
            };
            if (Array.isArray(mesh.material)) {
              mesh.material = mesh.material.map((m) => makeMat(m));
            } else if (mesh.material) {
              mesh.material = makeMat(mesh.material);
            }
          }
        });

        if (spec.clip) {
          const pm = new THREE.AnimationMixer(clone);
          const act = pm.clipAction(spec.clip);
          act.play();
          pm.update(spec.clip.duration * spec.phase);
          mixers.push(pm);
        }

        clones.push(clone);
        holder.add(clone);
        wrapper.add(holder);
        wrapper.position.set(spec.x, spec.y, spec.z);
        wrapper.rotation.set(0.06, spec.rotY, 0);
        scene.add(wrapper);
      }

      const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 20);
      camera.position.set(0, 0.16, 2.55);
      camera.lookAt(0, 0.04, 0);

      renderer.render(scene, camera);

      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx) return null;

      const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 10, w * 0.5, h * 0.5, h * 0.72);
      bg.addColorStop(0, '#3b1d5e');
      bg.addColorStop(0.52, '#1e1333');
      bg.addColorStop(1, '#0b0916');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.5, h * 0.50, 8, w * 0.5, h * 0.50, 82);
      glow.addColorStop(0, 'rgba(192, 132, 252, 0.34)');
      glow.addColorStop(0.55, 'rgba(139, 92, 246, 0.14)');
      glow.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.drawImage(glCanvas, 0, 0, w, h);

      const vig = ctx.createLinearGradient(0, h * 0.72, 0, h);
      vig.addColorStop(0, 'rgba(11, 9, 22, 0)');
      vig.addColorStop(1, 'rgba(11, 9, 22, 0.68)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, h * 0.72, w, h);

      const dataUrl = out.toDataURL('image/png');

      for (let i = 0; i < mixers.length; i++) {
        mixers[i].stopAllAction();
        mixers[i].uncacheRoot(clones[i]);
      }
      for (const m of mats) m.dispose();
      envRT.dispose();
      renderer.dispose();
      const gl = glCanvas.getContext('webgl2') || glCanvas.getContext('webgl');
      const lose = gl?.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();

      return dataUrl;
    } catch (err) {
      console.warn('[ClassicSkeleton3D] Portrait render failed:', err);
      return null;
    }
  }

  private _collectStoneGolemBones(clone: THREE.Object3D): StoneGolemBoneRig {
    clone.updateMatrixWorld(true);
    const rootWorldQ = new THREE.Quaternion();
    clone.getWorldQuaternion(rootWorldQ);
    const invRootQ = rootWorldQ.clone().invert();

    const boneSet = new Set<THREE.Bone>();
    clone.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        const sm = obj as THREE.SkinnedMesh;
        if (sm.skeleton && Array.isArray(sm.skeleton.bones)) {
          for (const b of sm.skeleton.bones) {
            if (b) boneSet.add(b);
          }
        }
      }
      if ((obj as THREE.Bone).isBone) {
        boneSet.add(obj as THREE.Bone);
      }
    });
    const bones = Array.from(boneSet);

    const makeHandle = (targetName: string): StoneGolemBoneHandle | null => {
      const bone = findRigifyBoneByNameOrPrefix(bones, targetName);
      if (!bone) return null;
      const boneWorldQ = new THREE.Quaternion();
      bone.getWorldQuaternion(boneWorldQ);
      const boneModelQ = invRootQ.clone().multiply(boneWorldQ);
      const invBoneModelQ = boneModelQ.clone().invert();
      return {
        bone,
        restRotation: bone.quaternion.clone(),
        restPosition: bone.position.clone(),
        restScale: bone.scale.clone(),
        localAxisX: new THREE.Vector3(1, 0, 0).applyQuaternion(invBoneModelQ).normalize(),
        localAxisY: new THREE.Vector3(0, 1, 0).applyQuaternion(invBoneModelQ).normalize(),
        localAxisZ: new THREE.Vector3(0, 0, 1).applyQuaternion(invBoneModelQ).normalize(),
        curPitchX: 0,
        curYawY: 0,
        curRollZ: 0
      };
    };

    return {
      thighL: makeHandle(RIGIFY_STONE_GOLEM_BONES.thighL),
      shinL: makeHandle(RIGIFY_STONE_GOLEM_BONES.shinL),
      thighR: makeHandle(RIGIFY_STONE_GOLEM_BONES.thighR),
      shinR: makeHandle(RIGIFY_STONE_GOLEM_BONES.shinR),
      shoulderL: makeHandle(RIGIFY_STONE_GOLEM_BONES.shoulderL),
      upperArmL: makeHandle(RIGIFY_STONE_GOLEM_BONES.upperArmL),
      forearmL: makeHandle(RIGIFY_STONE_GOLEM_BONES.forearmL),
      handL: makeHandle(RIGIFY_STONE_GOLEM_BONES.handL),
      shoulderR: makeHandle(RIGIFY_STONE_GOLEM_BONES.shoulderR),
      upperArmR: makeHandle(RIGIFY_STONE_GOLEM_BONES.upperArmR),
      forearmR: makeHandle(RIGIFY_STONE_GOLEM_BONES.forearmR),
      handR: makeHandle(RIGIFY_STONE_GOLEM_BONES.handR),
      spine001: makeHandle(RIGIFY_STONE_GOLEM_BONES.spine001),
      spine002: makeHandle(RIGIFY_STONE_GOLEM_BONES.spine002),
      neck: makeHandle(RIGIFY_STONE_GOLEM_BONES.neck),
      head: makeHandle(RIGIFY_STONE_GOLEM_BONES.head),
      defNeckLower: makeHandle('DEF-spine.004_97'),
      orgNeckLower: makeHandle('ORG-spine.004_202'),
      defNeckUpper: makeHandle('DEF-spine.005_96'),
      orgNeckUpper: makeHandle('ORG-spine.005_201'),
      defHead: makeHandle('DEF-spine.006_95'),
      orgHead: makeHandle('ORG-spine.006_200')
    };
  }

  private _createStoneGolemClone(team: 'blue' | 'red'): ActiveUnitEntry | null {
    if (!this.stoneGolemTemplate) return null;
    const root = new THREE.Group();
    const rig = new THREE.Group();
    const modelHolder = new THREE.Group();
    modelHolder.scale.setScalar(this.stoneGolemNorm.scale);

    const clone = SkeletonUtils.clone(this.stoneGolemTemplate);
    clone.position.set(
      this.stoneGolemNorm.offsetX,
      this.stoneGolemNorm.offsetY,
      this.stoneGolemNorm.offsetZ
    );
    modelHolder.add(clone);

    const isRed = team === 'red';
    const baseTeamColor = new THREE.Color(isRed ? RED_VEIN_COLOR : BLUE_VEIN_COLOR);
    const materials: THREE.MeshStandardMaterial[] = [];

    const cloneMat = (src: THREE.Material): THREE.MeshStandardMaterial => {
      const mat = (src as THREE.MeshStandardMaterial).isMeshStandardMaterial
        ? (src.clone() as THREE.MeshStandardMaterial)
        : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0.2 });
      // golemtanque.glb baseColor PNG stores grayscale in alpha (alpha < 0.5 on 99.9% of stone!),
      // so force alphaTest = 0 & transparent = false & DoubleSide to render 100% solid rock
      mat.visible = true;
      mat.transparent = false;
      mat.depthWrite = true;
      mat.alphaTest = 0;
      mat.opacity = 1;
      mat.side = THREE.DoubleSide;
      mat.metalness = 0.2;
      mat.roughness = 0.65;
      if (isRed) {
        mat.color.setRGB(2.0, 1.15, 1.15);
      } else {
        mat.color.setRGB(1.85, 1.9, 2.0);
      }
      const baseEmissiveHex = isRed ? 0xff3b2f : 0x7dd3fc;
      const baseEmissiveIntensity = mat.emissiveMap ? (isRed ? 2.4 : 2.0) : 0;
      mat.emissive.setHex(baseEmissiveHex);
      mat.emissiveIntensity = baseEmissiveIntensity;
      mat.needsUpdate = true;
      mat.userData = {
        ...(mat.userData || {}),
        baseEmissiveHex,
        baseEmissiveIntensity
      };
      materials.push(mat);
      return mat;
    };

    clone.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      const skinned = obj as THREE.SkinnedMesh;
      if (mesh.isMesh || skinned.isSkinnedMesh) {
        mesh.visible = true;
        mesh.frustumCulled = false;
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = false;
        mesh.renderOrder = 10;
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => cloneMat(m));
        } else if (mesh.material) {
          mesh.material = cloneMat(mesh.material);
        }
      }
    });

    const stoneGolemRig = this._collectStoneGolemBones(clone);

    rig.add(modelHolder);
    root.add(rig);

    return {
      modelKind: 'stone_golem',
      root,
      rig,
      model: clone,
      materials,
      outlineMaterials: [],
      uniformsList: [],
      runicUniformsList: [],
      swipeTrailMesh: null,
      swipeTrailMat: null,
      swipeTrailUniforms: null,
      mixer: null,
      walkAction: null,
      idleAction: null,
      attackAction: null,
      activeAnimState: 'walk',
      animSpeedJitter: 0.96 + Math.random() * 0.08,
      walkWeight: 1,
      attackBlend: 0,
      bones: { spines: [], shoulders: [], upperArms: [], forearms: [] },
      runicBones: null,
      zombieArms: null,
      fungusArms: null,
      stoneGolemRig,
      yaw: team === 'blue' ? Math.PI : 0,
      team,
      isGolemite: false,
      baseTeamColor,
      landedTimer: 0,
      wasLanded: true,
      flashRemainingMs: 0,
      lastInputFlashMs: 0,
      punchSide: 1,
      prevAttackProgress: -1,
      curRigPitchX: 0,
      curRigYawY: 0,
      curRigRollZ: 0,
      curRigBobY: 0,
      curRigLungeZ: 0,
      walkTime: Math.random() * Math.PI * 2,
      curSx: 1,
      curSy: 1,
      curSz: 1,
      gravelTimer: 0.15 + Math.random() * 0.10,
      gravelImpactFired: false,
      lastFootHalfStep: undefined,
      punchFlashTimer: 0
    };
  }

  private _updateStoneGolemUnitAnimation(
    entry: ActiveUnitEntry,
    u: UnitSyncInput,
    dt: number
  ): { rigPitchX: number; rigYawY: number; rigBobY: number; rigLungeZ: number } {
    if (u.frozen) {
      return {
        rigPitchX: entry.curRigPitchX,
        rigYawY: entry.curRigYawY,
        rigBobY: entry.curRigBobY,
        rigLungeZ: entry.curRigLungeZ
      };
    }

    const { animTimeScaleMult } = computeUnitSpellModifiers({
      frozen: u.frozen,
      raged: u.raged,
      poisoned: u.poisoned,
      chilled: u.chilled
    });
    const isAttacking = u.attackProgress >= 0 && !u.stunned;
    const isWalking = u.isMoving && u.dropLanded && !isAttacking && !u.stunned;

    // Track alternating punch hand (1 = Left hook, -1 = Right hook)
    if (u.attackHand === 1 || u.attackHand === -1) {
      entry.punchSide = u.attackHand;
    } else if (isAttacking && (entry.prevAttackProgress < 0 || u.attackProgress < entry.prevAttackProgress - 0.3)) {
      entry.punchSide = entry.punchSide === 1 ? -1 : 1;
    }
    entry.prevAttackProgress = u.attackProgress;
    const hand: 1 | -1 = entry.punchSide;

    // Continuous heavy breathing clock even while walking/idle/waiting
    entry.walkTime += dt * animTimeScaleMult;
    const breath = Math.sin(entry.walkTime * 1.85);
    const microSway = Math.sin(entry.walkTime * 0.92 + u.id * 1.7);

    // Relative target look angle for organic neck/head tracking
    const tdx = u.targetDx || 0;
    const tdy = u.targetDy || 0;
    const hasTargetVec = Math.hypot(tdx, tdy) > 1.0;
    const rawLookYaw = hasTargetVec
      ? Math.max(-0.34, Math.min(0.34, wrapAngleDelta(Math.atan2(tdx, tdy) - entry.yaw)))
      : microSway * 0.14;

    let tgtThighL = 0;
    let tgtShinL = 0;
    let tgtThighR = 0;
    let tgtShinR = 0;

    let tgtShoulderL = 0;
    let tgtShoulderLYaw = 0;
    let tgtShoulderLRoll = 0;
    let tgtUpperArmL = 0.04;
    let tgtUpperArmLYaw = 0;
    let tgtUpperArmLRoll = 0.03;
    let tgtForearmL = -0.22;
    let tgtForearmLYaw = 0;
    let tgtHandL = -0.10;

    let tgtShoulderR = 0;
    let tgtShoulderRYaw = 0;
    let tgtShoulderRRoll = 0;
    let tgtUpperArmR = 0.04;
    let tgtUpperArmRYaw = 0;
    let tgtUpperArmRRoll = -0.03;
    let tgtForearmR = -0.22;
    let tgtForearmRYaw = 0;
    let tgtHandR = -0.10;

    let tgtSpine001 = 0;
    let tgtSpine001Yaw = 0;
    let tgtSpine001Roll = 0;
    let tgtSpine002 = 0;
    let tgtSpine002Yaw = 0;
    let tgtSpine002Roll = 0;

    let tgtNeckPitch = breath * 0.025;
    let tgtNeckYaw = rawLookYaw * 0.42;
    let tgtHeadPitch = 0.03 + breath * 0.035;
    let tgtHeadYaw = rawLookYaw * 0.58;
    let tgtHeadRoll = microSway * 0.03;

    let tgtRigPitchX = 0;
    let tgtRigYawY = 0;
    let tgtRigBobY = 0;
    let tgtRigLungeZ = 0;
    let boneRate = 12;

    if (isAttacking) {
      const p = Math.max(0, Math.min(1, u.attackProgress));

      // Compute active-side vs balance-side targets first, then map by hand (+1 Left, -1 Right)
      // All punch poses keep elbow and fist strictly below shoulder level (never lifting into the sky)
      let actShoulderPitch = 0;
      let actShoulderYaw = 0;
      let actShoulderRoll = 0;
      let actUpperPitch = 0.04;
      let actUpperYaw = 0;
      let actUpperRoll = 0.03;
      let actForearmPitch = -0.22;
      let actForearmYaw = 0;
      let actHandPitch = -0.10;

      let offShoulderPitch = 0;
      let offShoulderYaw = 0;
      let offShoulderRoll = 0;
      let offUpperPitch = 0.04;
      let offUpperYaw = 0;
      let offUpperRoll = -0.03;
      let offForearmPitch = -0.22;
      let offHandPitch = -0.10;

      if (p < 0.45) {
        // 1. Wind-up (first 45%): coil torso slightly back; pull fist back at chest/hip height
        const t = p / 0.45;
        const e = t * t * (3 - 2 * t);

        tgtSpine001 = -0.06 * e;
        tgtSpine001Yaw = 0.24 * hand * e;
        tgtSpine001Roll = -0.05 * hand * e;
        tgtSpine002 = -0.05 * e;
        tgtSpine002Yaw = 0.28 * hand * e;
        tgtSpine002Roll = -0.04 * hand * e;

        actShoulderPitch = 0.08 * e;
        actShoulderYaw = 0.22 * hand * e;
        actShoulderRoll = -0.06 * hand * e;

        actUpperPitch = THREE.MathUtils.lerp(0.04, 0.48, e);
        actUpperRoll = THREE.MathUtils.lerp(0.03, 0.14, e) * hand;
        actUpperYaw = 0.14 * hand * e;
        actForearmPitch = THREE.MathUtils.lerp(-0.22, -0.78, e);
        actForearmYaw = -0.08 * hand * e;
        actHandPitch = THREE.MathUtils.lerp(-0.10, -0.20, e);

        // Balance arm stays low and tucked near chest
        offShoulderPitch = 0.02 * e;
        offShoulderYaw = -0.12 * hand * e;
        offUpperPitch = THREE.MathUtils.lerp(0.04, -0.14, e);
        offUpperRoll = THREE.MathUtils.lerp(-0.03, -0.06, e) * hand;
        offForearmPitch = THREE.MathUtils.lerp(-0.22, -0.48, e);
        offHandPitch = -0.12;

        tgtThighL = -0.16 * hand * e;
        tgtThighR = 0.16 * hand * e;
        tgtShinL = 0.18 * e;
        tgtShinR = 0.18 * e;

        tgtRigBobY = -0.025 * e;
        tgtRigLungeZ = -0.05 * e;
        tgtRigYawY = 0.14 * hand * e;
        tgtNeckYaw = rawLookYaw * 0.4 - 0.16 * hand * e;
        tgtHeadYaw = rawLookYaw * 0.6 - 0.22 * hand * e;
        tgtHeadPitch = 0.05 * e;
        boneRate = 12;
      } else if (p < 0.75) {
        // 2. Downward diagonal strike (0.45 -> 0.75, peak impact at p = 0.70):
        // Punch drives forward and diagonally downward toward enemy/ground height; upper torso leans forward
        const uImpact = p < 0.70 ? (p - 0.45) / 0.25 : 1.0;
        const followHold = p >= 0.70 ? (p - 0.70) / 0.05 : 0;
        const strike = 1 - Math.pow(1 - uImpact, 3);
        const rebound = 1 - 0.04 * followHold;
        const s = strike * rebound;

        tgtSpine001 = THREE.MathUtils.lerp(-0.06, 0.18, s);
        tgtSpine001Yaw = THREE.MathUtils.lerp(0.24, -0.32, s) * hand;
        tgtSpine001Roll = THREE.MathUtils.lerp(-0.05, 0.08, s) * hand;
        tgtSpine002 = THREE.MathUtils.lerp(-0.05, 0.28, s);
        tgtSpine002Yaw = THREE.MathUtils.lerp(0.28, -0.38, s) * hand;
        tgtSpine002Roll = THREE.MathUtils.lerp(-0.04, 0.07, s) * hand;

        actShoulderPitch = THREE.MathUtils.lerp(0.08, 0.14, s);
        actShoulderYaw = THREE.MathUtils.lerp(0.22, -0.28, s) * hand;
        actShoulderRoll = THREE.MathUtils.lerp(-0.06, -0.14, s) * hand;

        actUpperPitch = THREE.MathUtils.lerp(0.48, -0.74, s);
        actUpperRoll = THREE.MathUtils.lerp(0.14, -0.46, s) * hand;
        actUpperYaw = THREE.MathUtils.lerp(0.14, -0.24, s) * hand;
        actForearmPitch = THREE.MathUtils.lerp(-0.78, 0.12, s);
        actForearmYaw = THREE.MathUtils.lerp(-0.08, -0.18, s) * hand;
        actHandPitch = THREE.MathUtils.lerp(-0.20, 0.08, s);

        // Balance arm pulls back & low to counterweight the downward smash
        offShoulderPitch = THREE.MathUtils.lerp(0.02, 0.10, s);
        offShoulderYaw = THREE.MathUtils.lerp(-0.12, 0.18, s) * hand;
        offUpperPitch = THREE.MathUtils.lerp(-0.14, 0.34, s);
        offUpperRoll = THREE.MathUtils.lerp(-0.06, -0.05, s) * hand;
        offForearmPitch = THREE.MathUtils.lerp(-0.48, -0.36, s);
        offHandPitch = -0.12;

        tgtThighL = THREE.MathUtils.lerp(-0.16, 0.18, s) * hand;
        tgtThighR = THREE.MathUtils.lerp(0.16, -0.18, s) * hand;
        tgtShinL = THREE.MathUtils.lerp(0.18, 0.28, s);
        tgtShinR = THREE.MathUtils.lerp(0.18, 0.24, s);

        tgtRigBobY = THREE.MathUtils.lerp(-0.025, -0.055, s);
        tgtRigLungeZ = THREE.MathUtils.lerp(-0.05, 0.20, s);
        tgtRigPitchX = 0.09 * s;
        tgtRigYawY = THREE.MathUtils.lerp(0.14, -0.22, s) * hand;

        tgtNeckYaw = rawLookYaw * 0.4 + THREE.MathUtils.lerp(-0.16, 0.20, s) * hand;
        tgtHeadYaw = rawLookYaw * 0.6 + THREE.MathUtils.lerp(-0.22, 0.28, s) * hand;
        tgtHeadPitch = THREE.MathUtils.lerp(0.05, 0.12, s);
        boneRate = 28;
      } else {
        // 3. Recovery (final 25%): return smoothly to heavy guard
        const t = (p - 0.75) / 0.25;
        const k = 1 - t * t * (3 - 2 * t);
        const s = 0.96 * k;

        tgtSpine001 = 0.18 * s;
        tgtSpine001Yaw = -0.32 * hand * s;
        tgtSpine001Roll = 0.08 * hand * s;
        tgtSpine002 = 0.28 * s;
        tgtSpine002Yaw = -0.38 * hand * s;
        tgtSpine002Roll = 0.07 * hand * s;

        actShoulderPitch = 0.14 * s;
        actShoulderYaw = -0.28 * hand * s;
        actShoulderRoll = -0.14 * hand * s;
        actUpperPitch = THREE.MathUtils.lerp(0.04, -0.74, s);
        actUpperRoll = THREE.MathUtils.lerp(0.03, -0.46, s) * hand;
        actUpperYaw = -0.24 * hand * s;
        actForearmPitch = THREE.MathUtils.lerp(-0.22, 0.12, s);
        actForearmYaw = -0.18 * hand * s;
        actHandPitch = THREE.MathUtils.lerp(-0.10, 0.08, s);

        offShoulderPitch = 0.10 * s;
        offShoulderYaw = 0.18 * hand * s;
        offUpperPitch = THREE.MathUtils.lerp(0.04, 0.34, s);
        offUpperRoll = THREE.MathUtils.lerp(-0.03, -0.05, s) * hand;
        offForearmPitch = THREE.MathUtils.lerp(-0.22, -0.36, s);
        offHandPitch = -0.12;

        tgtThighL = 0.18 * hand * s;
        tgtThighR = -0.18 * hand * s;
        tgtShinL = 0.28 * s;
        tgtShinR = 0.24 * s;

        tgtRigBobY = -0.055 * s;
        tgtRigLungeZ = 0.20 * s;
        tgtRigPitchX = 0.09 * s;
        tgtRigYawY = -0.22 * hand * s;

        tgtNeckYaw = rawLookYaw * 0.4 + 0.20 * hand * s;
        tgtHeadYaw = rawLookYaw * 0.6 + 0.28 * hand * s;
        tgtHeadPitch = 0.12 * s;
        boneRate = 10;
      }

      if (hand === 1) {
        tgtShoulderL = actShoulderPitch;
        tgtShoulderLYaw = actShoulderYaw;
        tgtShoulderLRoll = actShoulderRoll;
        tgtUpperArmL = actUpperPitch;
        tgtUpperArmLYaw = actUpperYaw;
        tgtUpperArmLRoll = actUpperRoll;
        tgtForearmL = actForearmPitch;
        tgtForearmLYaw = actForearmYaw;
        tgtHandL = actHandPitch;

        tgtShoulderR = offShoulderPitch;
        tgtShoulderRYaw = offShoulderYaw;
        tgtShoulderRRoll = offShoulderRoll;
        tgtUpperArmR = offUpperPitch;
        tgtUpperArmRYaw = offUpperYaw;
        tgtUpperArmRRoll = offUpperRoll;
        tgtForearmR = offForearmPitch;
        tgtHandR = offHandPitch;
      } else {
        tgtShoulderR = actShoulderPitch;
        tgtShoulderRYaw = actShoulderYaw;
        tgtShoulderRRoll = actShoulderRoll;
        tgtUpperArmR = actUpperPitch;
        tgtUpperArmRYaw = actUpperYaw;
        tgtUpperArmRRoll = actUpperRoll;
        tgtForearmR = actForearmPitch;
        tgtForearmRYaw = actForearmYaw;
        tgtHandR = actHandPitch;

        tgtShoulderL = offShoulderPitch;
        tgtShoulderLYaw = offShoulderYaw;
        tgtShoulderLRoll = offShoulderRoll;
        tgtUpperArmL = offUpperPitch;
        tgtUpperArmLYaw = offUpperYaw;
        tgtUpperArmLRoll = offUpperRoll;
        tgtForearmL = offForearmPitch;
        tgtHandL = offHandPitch;
      }
    } else if (isWalking) {
      // Foot-planted colossal stride strictly synced 1:1 with traveled distance (zero skating)
      const walkPhase = u.walkDist * STONE_GOLEM_STRIDE_MULT;
      const stride = Math.sin(walkPhase);
      const swingL = Math.max(0, Math.cos(walkPhase));
      const swingR = Math.max(0, -Math.cos(walkPhase));
      const heavyArmSwing = Math.sin(walkPhase - 0.35) * 0.16; // <= ±9.2 deg (well under ±12 deg)
      const forearmLag = Math.sin(walkPhase - 0.65);
      const handLag = Math.sin(walkPhase - 0.95);

      // Legs plant straight on heel-strike & bend knee cleanly while swinging forward
      tgtThighL = -stride * 0.46;
      tgtThighR = stride * 0.46;
      tgtShinL = swingL * 0.44 + 0.06;
      tgtShinR = swingR * 0.44 + 0.06;

      // Heavy arms hang at the sides with short, slow weight-dragged sway (never lifting like running)
      tgtShoulderL = heavyArmSwing * 0.25 + breath * 0.02;
      tgtShoulderR = -heavyArmSwing * 0.25 + breath * 0.02;
      tgtShoulderLYaw = -stride * 0.06;
      tgtShoulderRYaw = -stride * 0.06;
      tgtShoulderLRoll = 0.03 + breath * 0.015;
      tgtShoulderRRoll = -0.03 - breath * 0.015;

      tgtUpperArmL = 0.04 + heavyArmSwing;
      tgtUpperArmR = 0.04 - heavyArmSwing;
      tgtUpperArmLRoll = 0.03;
      tgtUpperArmRRoll = -0.03;
      tgtForearmL = -0.22 + forearmLag * 0.09;
      tgtForearmR = -0.22 - forearmLag * 0.09;
      tgtHandL = -0.10 + handLag * 0.08;
      tgtHandR = -0.10 - handLag * 0.08;

      // Heavy lateral torso weight shift (DEF-spine.001_100) + subtle counter-twist & breathing
      tgtSpine001 = 0.08 + Math.abs(stride) * 0.04 + breath * 0.02;
      tgtSpine001Yaw = stride * 0.10;
      tgtSpine001Roll = stride * 0.125;
      tgtSpine002 = 0.05 + breath * 0.02;
      tgtSpine002Yaw = stride * 0.08;
      tgtSpine002Roll = stride * 0.05;

      // Head stabilizes & watches target
      tgtNeckYaw = rawLookYaw * 0.42 - stride * 0.06;
      tgtHeadYaw = rawLookYaw * 0.58 - stride * 0.08;
      tgtHeadPitch = 0.02 + Math.abs(stride) * 0.025 + breath * 0.02;

      tgtRigBobY = Math.abs(stride) * 0.035;
      tgtRigPitchX = 0.035;
      boneRate = 16;
    } else {
      // Idle / waiting: deep chest breathing, heavy hanging arms & target-tracking head
      const armLag = Math.sin(entry.walkTime * 1.85 - 0.45);
      tgtSpine001 = 0.035 + breath * 0.030;
      tgtSpine001Yaw = microSway * 0.032;
      tgtSpine001Roll = microSway * 0.02;
      tgtSpine002 = 0.025 + breath * 0.026;
      tgtSpine002Yaw = microSway * 0.038;

      tgtShoulderL = -0.01 + breath * 0.032;
      tgtShoulderR = -0.01 + breath * 0.032;
      tgtShoulderLRoll = 0.03 + breath * 0.022;
      tgtShoulderRRoll = -0.03 - breath * 0.022;

      tgtUpperArmL = 0.04 + armLag * 0.04 + microSway * 0.02;
      tgtUpperArmR = 0.04 + armLag * 0.04 - microSway * 0.02;
      tgtUpperArmLRoll = 0.03 + breath * 0.02;
      tgtUpperArmRRoll = -0.03 - breath * 0.02;
      tgtForearmL = -0.22 - armLag * 0.04;
      tgtForearmR = -0.22 - armLag * 0.04;
      tgtHandL = -0.10 - armLag * 0.025;
      tgtHandR = -0.10 - armLag * 0.025;

      tgtNeckPitch = 0.02 + breath * 0.03;
      tgtNeckYaw = rawLookYaw * 0.45;
      tgtHeadPitch = 0.04 + breath * 0.035;
      tgtHeadYaw = rawLookYaw * 0.62;
      tgtHeadRoll = microSway * 0.035;

      tgtRigBobY = breath * 0.01;
      boneRate = 8;
    }

    const alpha = Math.min(1, Math.max(0.01, dt * boneRate));
    const applyBone = (
      h: StoneGolemBoneHandle | null | undefined,
      targetPitchX: number,
      targetYawY = 0,
      targetRollZ = 0
    ) => {
      if (!h) return;
      h.curPitchX = THREE.MathUtils.lerp(h.curPitchX, targetPitchX, alpha);
      h.curYawY = THREE.MathUtils.lerp(h.curYawY, targetYawY, alpha);
      h.curRollZ = THREE.MathUtils.lerp(h.curRollZ, targetRollZ, alpha);
      h.bone.quaternion
        .copy(h.restRotation)
        .multiply(_qDeltaX.setFromAxisAngle(h.localAxisX, h.curPitchX));
      if (Math.abs(h.curYawY) > 1e-4) {
        h.bone.quaternion.multiply(_qRunicY.setFromAxisAngle(h.localAxisY, h.curYawY));
      }
      if (Math.abs(h.curRollZ) > 1e-4) {
        h.bone.quaternion.multiply(_qDeltaZ.setFromAxisAngle(h.localAxisZ, h.curRollZ));
      }
    };

    const rig = entry.stoneGolemRig;
    if (rig) {
      applyBone(rig.thighL, tgtThighL);
      applyBone(rig.shinL, tgtShinL);
      applyBone(rig.thighR, tgtThighR);
      applyBone(rig.shinR, tgtShinR);
      applyBone(rig.shoulderL, tgtShoulderL, tgtShoulderLYaw, tgtShoulderLRoll);
      applyBone(rig.upperArmL, tgtUpperArmL, tgtUpperArmLYaw, tgtUpperArmLRoll);
      applyBone(rig.forearmL, tgtForearmL, tgtForearmLYaw);
      applyBone(rig.handL, tgtHandL);
      applyBone(rig.shoulderR, tgtShoulderR, tgtShoulderRYaw, tgtShoulderRRoll);
      applyBone(rig.upperArmR, tgtUpperArmR, tgtUpperArmRYaw, tgtUpperArmRRoll);
      applyBone(rig.forearmR, tgtForearmR, tgtForearmRYaw);
      applyBone(rig.handR, tgtHandR);
      applyBone(rig.spine001, tgtSpine001, tgtSpine001Yaw, tgtSpine001Roll);
      applyBone(rig.spine002, tgtSpine002, tgtSpine002Yaw, tgtSpine002Roll);

      // Subtle continuous chest expansion & vertical lift on DEF-spine.002_99
      if (rig.spine002) {
        const chestExpand = isAttacking ? 0.014 : (isWalking ? 0.018 : 0.028);
        const chestLift = (breath * 0.5 + 0.5) * (isWalking ? 0.008 : 0.014);
        rig.spine002.bone.position.set(
          rig.spine002.restPosition.x,
          rig.spine002.restPosition.y + chestLift,
          rig.spine002.restPosition.z
        );
        rig.spine002.bone.scale.set(
          rig.spine002.restScale.x * (1 + breath * chestExpand),
          rig.spine002.restScale.y,
          rig.spine002.restScale.z * (1 + breath * chestExpand * 1.15)
        );
      }

      // Neck & head controls + paired deforming DEF/ORG bones (keeps skull, glowing eyes & jaw together)
      applyBone(rig.neck, tgtNeckPitch, tgtNeckYaw);
      applyBone(rig.defNeckLower, tgtNeckPitch * 0.55, tgtNeckYaw * 0.55);
      applyBone(rig.orgNeckLower, tgtNeckPitch * 0.55, tgtNeckYaw * 0.55);
      applyBone(rig.defNeckUpper, tgtNeckPitch * 0.45, tgtNeckYaw * 0.45);
      applyBone(rig.orgNeckUpper, tgtNeckPitch * 0.45, tgtNeckYaw * 0.45);

      applyBone(rig.head, tgtHeadPitch, tgtHeadYaw, tgtHeadRoll);
      applyBone(rig.defHead, tgtHeadPitch, tgtHeadYaw, tgtHeadRoll);
      applyBone(rig.orgHead, tgtHeadPitch, tgtHeadYaw, tgtHeadRoll);
    }

    entry.curRigPitchX = THREE.MathUtils.lerp(entry.curRigPitchX, tgtRigPitchX, alpha);
    entry.curRigYawY = THREE.MathUtils.lerp(entry.curRigYawY, tgtRigYawY, alpha);
    entry.curRigBobY = THREE.MathUtils.lerp(entry.curRigBobY, tgtRigBobY, alpha);
    entry.curRigLungeZ = THREE.MathUtils.lerp(entry.curRigLungeZ, tgtRigLungeZ, alpha);

    return {
      rigPitchX: entry.curRigPitchX,
      rigYawY: entry.curRigYawY,
      rigBobY: entry.curRigBobY,
      rigLungeZ: entry.curRigLungeZ
    };
  }

  private _renderStoneGolemCardPortrait(): string | null {
    if (!this.stoneGolemTemplate) return null;
    try {
      const w = 200;
      const h = 240;
      const glCanvas = document.createElement('canvas');
      glCanvas.width = w;
      glCanvas.height = h;

      const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        alpha: true,
        antialias: !this.isSoftwareGl,
        preserveDrawingBuffer: true
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.20;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.52;
      roomEnv.dispose();
      pmrem.dispose();

      scene.add(new THREE.HemisphereLight(0xe2e8f0, 0x1e293b, 1.35));

      const key = new THREE.DirectionalLight(0xffffff, 2.5);
      key.position.set(-2.2, 3.4, 3.0);
      scene.add(key);

      const rim = new THREE.DirectionalLight(0xa855f7, 1.6);
      rim.position.set(2.4, 1.8, -1.6);
      scene.add(rim);

      const mats: THREE.MeshStandardMaterial[] = [];
      const unitScale = 1.16 / Math.max(1e-4, this.stoneGolemRawHeight);

      const wrapper = new THREE.Group();
      const holder = new THREE.Group();
      holder.scale.setScalar(unitScale);

      const clone = SkeletonUtils.clone(this.stoneGolemTemplate);
      clone.position.set(
        this.stoneGolemNorm.offsetX,
        this.stoneGolemNorm.offsetY,
        this.stoneGolemNorm.offsetZ
      );
      clone.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        const skinned = obj as THREE.SkinnedMesh;
        if (mesh.isMesh || skinned.isSkinnedMesh) {
          mesh.visible = true;
          mesh.frustumCulled = false;
          const makeMat = (src: THREE.Material) => {
            const cm = (src as THREE.MeshStandardMaterial).isMeshStandardMaterial
              ? (src.clone() as THREE.MeshStandardMaterial)
              : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0.2 });
            cm.visible = true;
            cm.transparent = false;
            cm.depthWrite = true;
            cm.alphaTest = 0;
            cm.opacity = 1;
            cm.side = THREE.DoubleSide;
            cm.metalness = 0.2;
            cm.roughness = 0.65;
            cm.color.setRGB(1.85, 1.9, 2.0);
            if (cm.emissiveMap) {
              cm.emissive.setHex(0x7dd3fc);
              cm.emissiveIntensity = 2.0;
            }
            cm.needsUpdate = true;
            mats.push(cm);
            return cm;
          };
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => makeMat(m));
          } else if (mesh.material) {
            mesh.material = makeMat(mesh.material);
          }
        }
      });

      // Slight heroic combat hunch & raised fists for the portrait
      const portraitRig = this._collectStoneGolemBones(clone);
      const poseBone = (h: StoneGolemBoneHandle | null, pitch: number) => {
        if (!h) return;
        h.bone.quaternion.copy(h.restRotation).multiply(_qDeltaX.setFromAxisAngle(h.localAxisX, pitch));
      };
      poseBone(portraitRig.upperArmL, -0.45);
      poseBone(portraitRig.forearmL, -0.55);
      poseBone(portraitRig.upperArmR, -0.35);
      poseBone(portraitRig.forearmR, -0.65);
      poseBone(portraitRig.spine001, 0.12);

      holder.add(clone);
      wrapper.add(holder);
      wrapper.position.set(0, -0.56, 0.04);
      wrapper.rotation.set(0.06, -0.24, 0);
      scene.add(wrapper);

      const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 20);
      camera.position.set(0, 0.14, 3.25);
      camera.lookAt(0, 0.04, 0);

      renderer.render(scene, camera);

      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx) return null;

      const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 10, w * 0.5, h * 0.5, h * 0.72);
      bg.addColorStop(0, '#3b1d5e');
      bg.addColorStop(0.52, '#1e1b3a');
      bg.addColorStop(1, '#090b14');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.5, h * 0.50, 8, w * 0.5, h * 0.50, 84);
      glow.addColorStop(0, 'rgba(192, 132, 252, 0.34)');
      glow.addColorStop(0.55, 'rgba(56, 189, 248, 0.16)');
      glow.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.drawImage(glCanvas, 0, 0, w, h);

      const vig = ctx.createLinearGradient(0, h * 0.72, 0, h);
      vig.addColorStop(0, 'rgba(9, 11, 20, 0)');
      vig.addColorStop(1, 'rgba(9, 11, 20, 0.70)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, h * 0.72, w, h);

      const dataUrl = out.toDataURL('image/png');

      for (const m of mats) m.dispose();
      envRT.dispose();
      renderer.dispose();
      const gl = glCanvas.getContext('webgl2') || glCanvas.getContext('webgl');
      const lose = gl?.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();

      return dataUrl;
    } catch (err) {
      console.error('[StoneGolem3D] Portrait render failed:', err);
      return null;
    }
  }

  /**
   * Instantiates an independent Caballero Real (`caballero_opt.glb`) unit normalized strictly by Box3
   * with a robust Clash Royale-style chubby silhouette (`normScale * 1.65, normScale * 1.05, normScale * 1.65`),
   * leaving internal bone scales untouched at (1,1,1) and using vibrant MeshToonMaterial colors.
   */
  private _createRoyalKnightClone(team: 'blue' | 'red'): ActiveUnitEntry | null {
    if (!this.royalKnightTemplate) return null;
    const root = new THREE.Group();
    const rig = new THREE.Group();
    const modelHolder = new THREE.Group();
    const scaleBase = this.royalKnightNorm.scale;
    modelHolder.scale.set(scaleBase * 1.65, scaleBase * 1.05, scaleBase * 1.65);

    const clone = SkeletonUtils.clone(this.royalKnightTemplate);
    clone.position.set(
      this.royalKnightNorm.offsetX,
      this.royalKnightNorm.offsetY,
      this.royalKnightNorm.offsetZ
    );
    modelHolder.add(clone);

    const isRed = team === 'red';
    const baseTeamColor = new THREE.Color(isRed ? 0xef4444 : 0x3b82f6);
    const materials: UnitMeshMaterial[] = [];
    let meshMatIdx = 0;

    clone.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      const skinned = obj as THREE.SkinnedMesh;
      if (mesh.isMesh || skinned.isSkinnedMesh) {
        mesh.visible = true;
        mesh.frustumCulled = false;
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = false;
        mesh.renderOrder = 10;

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => {
            const tm = this._toRoyalKnightMaterial(m, team, meshMatIdx++);
            materials.push(tm);
            return tm;
          });
        } else if (mesh.material) {
          const tm = this._toRoyalKnightMaterial(mesh.material, team, meshMatIdx++);
          materials.push(tm);
          mesh.material = tm;
        }
      }
    });

    const mixer = new THREE.AnimationMixer(clone);
    let idleAction: THREE.AnimationAction | null = null;
    let walkAction: THREE.AnimationAction | null = null;
    let attackAction: THREE.AnimationAction | null = null;

    if (this.royalKnightIdleClip) {
      idleAction = mixer.clipAction(this.royalKnightIdleClip);
      idleAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (this.royalKnightWalkClip) {
      walkAction =
        this.royalKnightWalkClip === this.royalKnightIdleClip && idleAction
          ? idleAction
          : mixer.clipAction(this.royalKnightWalkClip);
      walkAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (this.royalKnightAttackClip) {
      attackAction =
        this.royalKnightAttackClip === this.royalKnightWalkClip && walkAction
          ? walkAction
          : this.royalKnightAttackClip === this.royalKnightIdleClip && idleAction
            ? idleAction
            : mixer.clipAction(this.royalKnightAttackClip);
      attackAction.setLoop(THREE.LoopRepeat, Infinity);
    }

    const animSpeedJitter = 0.95 + Math.random() * 0.1;
    const initialAction = walkAction || idleAction;
    const initialState: 'idle' | 'walk' = walkAction ? 'walk' : 'idle';
    if (initialAction) {
      const clipDur = Math.max(0.1, initialAction.getClip().duration);
      initialAction.enabled = true;
      initialAction.setEffectiveWeight(1);
      initialAction.timeScale = (initialState === 'walk' ? 1.05 : 1.0) * animSpeedJitter;
      initialAction.play();
      initialAction.time = Math.random() * clipDur;
      mixer.update(0);
    }

    rig.add(modelHolder);
    root.add(rig);

    return {
      modelKind: 'royal_knight',
      root,
      rig,
      model: clone,
      materials,
      outlineMaterials: [],
      uniformsList: [],
      runicUniformsList: [],
      swipeTrailMesh: null,
      swipeTrailMat: null,
      swipeTrailUniforms: null,
      mixer,
      walkAction,
      idleAction,
      attackAction,
      activeAnimState: initialState,
      animSpeedJitter,
      walkWeight: 1,
      attackBlend: 0,
      bones: { spines: [], shoulders: [], upperArms: [], forearms: [] },
      runicBones: null,
      zombieArms: null,
      fungusArms: null,
      yaw: team === 'blue' ? Math.PI : 0,
      team,
      isGolemite: false,
      baseTeamColor,
      landedTimer: 0,
      wasLanded: true,
      flashRemainingMs: 0,
      lastInputFlashMs: 0,
      punchSide: 1,
      prevAttackProgress: -1,
      curRigPitchX: 0,
      curRigYawY: 0,
      curRigRollZ: 0,
      curRigBobY: 0,
      curRigLungeZ: 0,
      walkTime: Math.random() * Math.PI * 2,
      curSx: 1,
      curSy: 1,
      curSz: 1
    };
  }

  private _updateRoyalKnightUnitAnimation(
    entry: ActiveUnitEntry,
    u: UnitSyncInput,
    dt: number
  ): { rigPitchX: number; rigYawY: number; rigLungeZ: number } {
    if (u.frozen) {
      if (entry.mixer) {
        for (const act of [entry.idleAction, entry.walkAction, entry.attackAction]) {
          if (act) act.timeScale = 0;
        }
      }
      return {
        rigPitchX: entry.curRigPitchX,
        rigYawY: entry.curRigYawY,
        rigLungeZ: entry.curRigLungeZ
      };
    }

    const { animTimeScaleMult } = computeUnitSpellModifiers({
      frozen: u.frozen,
      raged: u.raged,
      poisoned: u.poisoned,
      chilled: u.chilled
    });
    const isAttacking = u.attackProgress >= 0;

    if (entry.mixer) {
      const targetState: 'idle' | 'walk' | 'attack' = isAttacking
        ? 'attack'
        : u.isMoving && u.dropLanded && !u.stunned
          ? 'walk'
          : 'idle';

      const actionFor = (state: 'idle' | 'walk' | 'attack'): THREE.AnimationAction | null => {
        if (state === 'attack') return entry.attackAction || entry.walkAction || entry.idleAction;
        if (state === 'walk') return entry.walkAction || entry.idleAction;
        return entry.idleAction || entry.walkAction;
      };

      const isNewSwing =
        isAttacking &&
        entry.activeAnimState === 'attack' &&
        u.attackProgress < entry.prevAttackProgress - 0.35;

      if (targetState !== entry.activeAnimState) {
        const prevAction = actionFor(entry.activeAnimState);
        const nextAction = actionFor(targetState);
        if (nextAction && prevAction && nextAction !== prevAction) {
          nextAction.reset();
          nextAction.enabled = true;
          nextAction.setEffectiveWeight(1);
          nextAction.play();
          prevAction.crossFadeTo(nextAction, 0.12, true);
        } else if (nextAction && !prevAction) {
          nextAction.reset();
          nextAction.enabled = true;
          nextAction.setEffectiveWeight(1);
          nextAction.play();
        }
        entry.activeAnimState = targetState;
      } else if (isNewSwing && entry.attackAction) {
        entry.attackAction.reset();
        entry.attackAction.enabled = true;
        entry.attackAction.setEffectiveWeight(1);
        entry.attackAction.play();
      }

      const activeAction = actionFor(entry.activeAnimState);
      if (activeAction) {
        if (u.stunned) {
          activeAction.timeScale = 0;
        } else if (entry.activeAnimState === 'attack') {
          const clipDur = Math.max(0.3, activeAction.getClip().duration);
          activeAction.timeScale = (clipDur / 1.3) * animTimeScaleMult;
        } else if (entry.activeAnimState === 'walk') {
          const speedScale = Math.max(0.82, ((u.speed || 35) / 35) * 1.05);
          activeAction.timeScale = speedScale * entry.animSpeedJitter * animTimeScaleMult;
        } else {
          activeAction.timeScale = 1.0 * entry.animSpeedJitter * animTimeScaleMult;
        }
      }

      entry.mixer.update(dt);
    }

    entry.prevAttackProgress = isAttacking ? u.attackProgress : -1;

    let tgtPitch = u.isMoving && !isAttacking ? 0.06 : 0;
    let tgtLungeZ = 0;

    if (isAttacking) {
      const p = Math.max(0, Math.min(1, u.attackProgress));
      if (p < 0.25) {
        tgtPitch = -0.06 * (p / 0.25);
      } else if (p < 0.55) {
        const strikeT = Math.sin(((p - 0.25) / 0.3) * Math.PI);
        tgtPitch = 0.14 * strikeT;
        tgtLungeZ = 0.08 * strikeT;
      }
    }

    const dampAlpha = Math.min(1, dt * 12);
    entry.curRigPitchX = THREE.MathUtils.lerp(entry.curRigPitchX, tgtPitch, dampAlpha);
    entry.curRigYawY = THREE.MathUtils.lerp(entry.curRigYawY, 0, dampAlpha);
    entry.curRigLungeZ = THREE.MathUtils.lerp(entry.curRigLungeZ, tgtLungeZ, dampAlpha);

    return {
      rigPitchX: entry.curRigPitchX,
      rigYawY: entry.curRigYawY,
      rigLungeZ: entry.curRigLungeZ
    };
  }

  private _renderRoyalKnightCardPortrait(): string | null {
    if (!this.royalKnightTemplate) return null;
    try {
      const w = 200;
      const h = 240;
      const glCanvas = document.createElement('canvas');
      glCanvas.width = w;
      glCanvas.height = h;

      const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        alpha: true,
        antialias: !this.isSoftwareGl,
        preserveDrawingBuffer: true
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.20;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.5;
      roomEnv.dispose();
      pmrem.dispose();

      scene.add(new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 1.45));

      const key = new THREE.DirectionalLight(0xfffbeb, 2.7);
      key.position.set(-2.2, 3.4, 3.2);
      scene.add(key);

      const rim = new THREE.DirectionalLight(0x38bdf8, 1.35);
      rim.position.set(2.4, 2.0, -1.6);
      scene.add(rim);

      const mats: UnitMeshMaterial[] = [];
      const unitScale = 0.92 / Math.max(1e-4, this.royalKnightRawHeight);

      const wrapper = new THREE.Group();
      const holder = new THREE.Group();
      holder.scale.set(unitScale * 1.65, unitScale * 1.05, unitScale * 1.65);

      const clone = SkeletonUtils.clone(this.royalKnightTemplate);
      clone.position.set(
        this.royalKnightNorm.offsetX,
        this.royalKnightNorm.offsetY,
        this.royalKnightNorm.offsetZ
      );
      let meshMatIdx = 0;
      clone.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        const skinned = obj as THREE.SkinnedMesh;
        if (mesh.isMesh || skinned.isSkinnedMesh) {
          mesh.visible = true;
          mesh.frustumCulled = false;
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => {
              const tm = this._toRoyalKnightMaterial(m, 'blue', meshMatIdx++);
              mats.push(tm);
              return tm;
            });
          } else if (mesh.material) {
            const tm = this._toRoyalKnightMaterial(mesh.material, 'blue', meshMatIdx++);
            mats.push(tm);
            mesh.material = tm;
          }
        }
      });

      const poseClip = this.royalKnightAttackClip || this.royalKnightWalkClip || this.royalKnightIdleClip;
      let portraitMixer: THREE.AnimationMixer | null = null;
      if (poseClip) {
        portraitMixer = new THREE.AnimationMixer(clone);
        const act = portraitMixer.clipAction(poseClip);
        act.play();
        portraitMixer.update(poseClip === this.royalKnightAttackClip ? poseClip.duration * 0.18 : 0.25);
      }

      holder.add(clone);
      wrapper.add(holder);
      wrapper.position.set(0.02, -0.50, 0.04);
      wrapper.rotation.set(0.05, -0.30, 0);
      scene.add(wrapper);

      const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 20);
      camera.position.set(0, 0.16, 3.55);
      camera.lookAt(0, 0.0, 0);

      renderer.render(scene, camera);

      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx) return null;

      const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 10, w * 0.5, h * 0.5, h * 0.72);
      bg.addColorStop(0, '#3b2478');
      bg.addColorStop(0.54, '#1b264f');
      bg.addColorStop(1, '#090f24');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.5, h * 0.48, 8, w * 0.5, h * 0.48, 88);
      glow.addColorStop(0, 'rgba(56, 189, 248, 0.30)');
      glow.addColorStop(0.55, 'rgba(168, 85, 247, 0.14)');
      glow.addColorStop(1, 'rgba(59, 130, 246, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.drawImage(glCanvas, 0, 0, w, h);

      const vig = ctx.createLinearGradient(0, h * 0.72, 0, h);
      vig.addColorStop(0, 'rgba(9, 15, 36, 0)');
      vig.addColorStop(1, 'rgba(9, 15, 36, 0.65)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, h * 0.72, w, h);

      const dataUrl = out.toDataURL('image/png');

      if (portraitMixer) {
        portraitMixer.stopAllAction();
        portraitMixer.uncacheRoot(clone);
      }
      for (const m of mats) m.dispose();
      envRT.dispose();
      renderer.dispose();
      const gl = glCanvas.getContext('webgl2') || glCanvas.getContext('webgl');
      const lose = gl?.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();

      return dataUrl;
    } catch (err) {
      console.error('[CaballeroReal3D] Portrait render failed:', err);
      return null;
    }
  }

  private _createVolcanicTitanClone(team: 'blue' | 'red'): ActiveUnitEntry | null {
    if (!this.volcanicTitanTemplate) return null;
    const root = new THREE.Group();
    const rig = new THREE.Group();
    const modelHolder = new THREE.Group();
    modelHolder.scale.setScalar(this.volcanicTitanNorm.scale);

    const clone = SkeletonUtils.clone(this.volcanicTitanTemplate);
    clone.position.set(
      this.volcanicTitanNorm.offsetX,
      this.volcanicTitanNorm.offsetY,
      this.volcanicTitanNorm.offsetZ
    );
    modelHolder.add(clone);

    const isRed = team === 'red';
    const baseTeamColor = new THREE.Color(isRed ? 0xef4444 : 0xff6a00);
    const materials: UnitMeshMaterial[] = [];
    const volcanicEmitterBones: THREE.Bone[] = [];

    clone.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        const b = obj as THREE.Bone;
        const bn = (b.name || '').toLowerCase();
        if (
          bn.includes('shouldershjnt') ||
          bn.includes('chain_01_')
        ) {
          volcanicEmitterBones.push(b);
        }
      }

      const mesh = obj as THREE.Mesh;
      const skinned = obj as THREE.SkinnedMesh;
      if (mesh.isMesh || skinned.isSkinnedMesh) {
        mesh.visible = true;
        mesh.frustumCulled = false;
        mesh.castShadow = !this.isSoftwareGl && !this._isVolcanicHelperMesh(obj);
        mesh.receiveShadow = false;
        mesh.renderOrder = 13;

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => {
            const vm = this._toVolcanicTitanMaterial(m, mesh.name, team);
            materials.push(vm);
            return vm;
          });
        } else if (mesh.material) {
          const vm = this._toVolcanicTitanMaterial(mesh.material, mesh.name, team);
          materials.push(vm);
          mesh.material = vm;
        }
      }
    });

    const volcanicShieldMat = new THREE.MeshBasicMaterial({
      color: 0xff5500,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const volcanicShieldMesh = new THREE.Mesh(this.volcanicShieldSphereGeo, volcanicShieldMat);
    volcanicShieldMesh.position.set(0, 0.34, 0);
    volcanicShieldMesh.visible = false;
    volcanicShieldMesh.renderOrder = 15;

    const volcanicShieldWireMat = new THREE.MeshBasicMaterial({
      color: 0xffae00,
      transparent: true,
      opacity: 0.56,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const volcanicShieldWireMesh = new THREE.Mesh(this.volcanicShieldWireGeo, volcanicShieldWireMat);
    volcanicShieldWireMesh.position.set(0, 0.34, 0);
    volcanicShieldWireMesh.visible = false;
    volcanicShieldWireMesh.renderOrder = 16;

    const mixer = new THREE.AnimationMixer(clone);
    let idleAction: THREE.AnimationAction | null = null;
    let walkAction: THREE.AnimationAction | null = null;
    let walkVariationAction: THREE.AnimationAction | null = null;
    let attackAction: THREE.AnimationAction | null = null;
    let shieldAction: THREE.AnimationAction | null = null;
    let deathAction: THREE.AnimationAction | null = null;

    if (this.volcanicTitanIdleClip) {
      idleAction = mixer.clipAction(this.volcanicTitanIdleClip);
      idleAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (this.volcanicTitanWalkClip) {
      walkAction =
        this.volcanicTitanWalkClip === this.volcanicTitanIdleClip && idleAction
          ? idleAction
          : mixer.clipAction(this.volcanicTitanWalkClip);
      walkAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (this.volcanicTitanWalkVariationClip) {
      walkVariationAction = mixer.clipAction(this.volcanicTitanWalkVariationClip);
      walkVariationAction.setLoop(THREE.LoopOnce, 1);
      walkVariationAction.clampWhenFinished = false;
    }
    if (this.volcanicTitanAttackClip) {
      attackAction = mixer.clipAction(this.volcanicTitanAttackClip);
      attackAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (this.volcanicTitanShieldClip) {
      shieldAction = mixer.clipAction(this.volcanicTitanShieldClip);
      shieldAction.setLoop(THREE.LoopOnce, 1);
      shieldAction.clampWhenFinished = false;
    }
    if (this.volcanicTitanDeathClip) {
      deathAction = mixer.clipAction(this.volcanicTitanDeathClip);
      deathAction.setLoop(THREE.LoopOnce, 1);
      deathAction.clampWhenFinished = true;
    }

    const animSpeedJitter = 0.95 + Math.random() * 0.1;
    const initialAction = walkAction || idleAction;
    const initialState: 'idle' | 'walk' = walkAction ? 'walk' : 'idle';
    if (initialAction) {
      const clipDur = Math.max(0.1, initialAction.getClip().duration);
      initialAction.enabled = true;
      initialAction.setEffectiveWeight(1);
      initialAction.timeScale = animSpeedJitter;
      initialAction.play();
      initialAction.time = Math.random() * clipDur;
      mixer.update(0);
    }

    rig.add(modelHolder);
    rig.add(volcanicShieldMesh);
    rig.add(volcanicShieldWireMesh);
    root.add(rig);

    return {
      modelKind: 'volcanic_titan',
      root,
      rig,
      model: clone,
      materials,
      outlineMaterials: [],
      uniformsList: [],
      runicUniformsList: [],
      swipeTrailMesh: null,
      swipeTrailMat: null,
      swipeTrailUniforms: null,
      mixer,
      walkAction,
      idleAction,
      attackAction,
      walkVariationAction,
      shieldAction,
      deathAction,
      activeAnimState: initialState,
      animSpeedJitter,
      walkWeight: 1,
      attackBlend: 0,
      walkCycleCount: 0,
      usingWalkVariation: false,
      lastWalkLoopTime: 0,
      volcanicShieldPlaying: false,
      volcanicDeathStarted: false,
      volcanicShieldMesh,
      volcanicShieldWireMesh,
      volcanicShieldMat,
      volcanicShieldWireMat,
      volcanicEmitterBones,
      volcanicEmberAccum: Math.random() * 0.04,
      volcanicSmokeAccum: Math.random() * 0.08,
      bones: { spines: [], shoulders: [], upperArms: [], forearms: [] },
      runicBones: null,
      zombieArms: null,
      fungusArms: null,
      yaw: team === 'blue' ? Math.PI : 0,
      team,
      isGolemite: false,
      baseTeamColor,
      landedTimer: 0,
      wasLanded: true,
      flashRemainingMs: 0,
      lastInputFlashMs: 0,
      punchSide: 1,
      prevAttackProgress: -1,
      curRigPitchX: 0,
      curRigYawY: 0,
      curRigRollZ: 0,
      curRigBobY: 0,
      curRigLungeZ: 0,
      walkTime: Math.random() * Math.PI * 2,
      curSx: 1,
      curSy: 1,
      curSz: 1
    };
  }

  private _updateVolcanicTitanUnitAnimation(
    entry: ActiveUnitEntry,
    u: UnitSyncInput,
    dt: number,
    time: number,
    unitHeight3d: number,
    aspectCorrX: number
  ): {
    rigPitchX: number;
    rigYawY: number;
    rigRollZ: number;
    rigBobY: number;
    rigLungeZ: number;
    glowBoost: number;
  } {
    const getCurrentActiveAction = (): THREE.AnimationAction | null => {
      if (entry.volcanicDeathStarted && entry.deathAction) return entry.deathAction;
      if (entry.volcanicShieldPlaying && entry.shieldAction) return entry.shieldAction;
      if (entry.activeAnimState === 'attack') return entry.attackAction || entry.walkAction || entry.idleAction;
      if (entry.activeAnimState === 'walk') {
        if (entry.usingWalkVariation && entry.walkVariationAction) return entry.walkVariationAction;
        return entry.walkAction || entry.idleAction;
      }
      return entry.idleAction || entry.walkAction;
    };

    const crossFadeTo = (
      prev: THREE.AnimationAction | null | undefined,
      next: THREE.AnimationAction | null | undefined,
      fadeDur = 0.28
    ) => {
      if (!next) return;
      next.reset();
      next.enabled = true;
      next.setEffectiveWeight(1);
      if (prev && prev !== next) {
        next.crossFadeFrom(prev, fadeDur, true).play();
      } else {
        next.play();
      }
    };

    if (u.isDying) {
      if (entry.volcanicShieldMesh) entry.volcanicShieldMesh.visible = false;
      if (entry.volcanicShieldWireMesh) entry.volcanicShieldWireMesh.visible = false;
      if (entry.mixer && entry.deathAction) {
        if (!entry.volcanicDeathStarted) {
          const prev = getCurrentActiveAction();
          entry.volcanicDeathStarted = true;
          entry.volcanicShieldPlaying = false;
          entry.usingWalkVariation = false;
          entry.deathAction.timeScale = 1.0;
          crossFadeTo(prev, entry.deathAction, 0.25);
        }
        entry.mixer.update(dt);
      }
      const dp = Math.max(0, Math.min(1, u.deathProgress || 0));
      return {
        rigPitchX: dp * 0.14,
        rigYawY: 0,
        rigRollZ: 0,
        rigBobY: -0.05 * dp,
        rigLungeZ: 0,
        glowBoost: 1.0 + 1.4 * Math.sin(dp * Math.PI)
      };
    }

    if (u.frozen) {
      if (entry.mixer) {
        for (const act of [
          entry.idleAction,
          entry.walkAction,
          entry.walkVariationAction,
          entry.attackAction,
          entry.shieldAction
        ]) {
          if (act) act.timeScale = 0;
        }
      }
      if (entry.volcanicShieldMesh) entry.volcanicShieldMesh.visible = Boolean(u.volcanicShieldActive);
      if (entry.volcanicShieldWireMesh) entry.volcanicShieldWireMesh.visible = Boolean(u.volcanicShieldActive);
      return {
        rigPitchX: entry.curRigPitchX,
        rigYawY: entry.curRigYawY,
        rigRollZ: entry.curRigRollZ,
        rigBobY: entry.curRigBobY,
        rigLungeZ: entry.curRigLungeZ,
        glowBoost: 0.7
      };
    }

    const { animTimeScaleMult } = computeUnitSpellModifiers({
      frozen: u.frozen,
      raged: u.raged,
      poisoned: u.poisoned,
      chilled: u.chilled
    });
    const isAttacking = u.attackProgress >= 0;
    const isCastingShield = Boolean(u.volcanicShieldCast && entry.shieldAction);

    if (entry.mixer) {
      if (isCastingShield && entry.shieldAction) {
        if (!entry.volcanicShieldPlaying) {
          const prev = getCurrentActiveAction();
          entry.volcanicShieldPlaying = true;
          entry.usingWalkVariation = false;
          entry.shieldAction.timeScale = 1.0 * animTimeScaleMult;
          crossFadeTo(prev, entry.shieldAction, 0.26);
        } else {
          entry.shieldAction.timeScale = 1.0 * animTimeScaleMult;
        }
        entry.mixer.update(dt);
      } else {
        if (entry.volcanicShieldPlaying) {
          const prevShield = entry.shieldAction;
          entry.volcanicShieldPlaying = false;
          const nextState: 'idle' | 'walk' | 'attack' = isAttacking
            ? 'attack'
            : u.isMoving && u.dropLanded && !u.stunned
              ? 'walk'
              : 'idle';
          const resumeAct =
            nextState === 'attack'
              ? entry.attackAction || entry.walkAction || entry.idleAction
              : nextState === 'walk'
                ? entry.walkAction || entry.idleAction
                : entry.idleAction || entry.walkAction;
          crossFadeTo(prevShield, resumeAct, 0.28);
          entry.activeAnimState = nextState;
        }

        const targetState: 'idle' | 'walk' | 'attack' = isAttacking
          ? 'attack'
          : u.isMoving && u.dropLanded && !u.stunned
            ? 'walk'
            : 'idle';

        if (targetState !== entry.activeAnimState) {
          const prevAction = getCurrentActiveAction();
          entry.usingWalkVariation = false;
          const nextAction =
            targetState === 'attack'
              ? entry.attackAction || entry.walkAction || entry.idleAction
              : targetState === 'walk'
                ? entry.walkAction || entry.idleAction
                : entry.idleAction || entry.walkAction;
          crossFadeTo(prevAction, nextAction, 0.28);
          entry.activeAnimState = targetState;
          entry.lastWalkLoopTime = 0;
        } else if (entry.activeAnimState === 'walk' && entry.walkAction && entry.walkVariationAction) {
          if (entry.usingWalkVariation) {
            const varDur = entry.walkVariationAction.getClip().duration;
            if (!entry.walkVariationAction.isRunning() || entry.walkVariationAction.time >= varDur - 0.12) {
              entry.usingWalkVariation = false;
              crossFadeTo(entry.walkVariationAction, entry.walkAction, 0.28);
              entry.lastWalkLoopTime = 0;
            }
          } else {
            const curTime = entry.walkAction.time;
            const prevTime = entry.lastWalkLoopTime ?? 0;
            if (curTime < prevTime) {
              entry.walkCycleCount = (entry.walkCycleCount || 0) + 1;
              if (entry.walkCycleCount % 3 === 2) {
                entry.usingWalkVariation = true;
                crossFadeTo(entry.walkAction, entry.walkVariationAction, 0.28);
              }
            }
            entry.lastWalkLoopTime = curTime;
          }
        }

        const activeAction = getCurrentActiveAction();
        if (activeAction) {
          if (u.stunned) {
            activeAction.timeScale = 0;
          } else if (entry.activeAnimState === 'attack') {
            const clipDur = Math.max(0.4, activeAction.getClip().duration);
            activeAction.timeScale = (clipDur / 2.0) * animTimeScaleMult;
          } else if (entry.activeAnimState === 'walk') {
            activeAction.timeScale = 1.0 * entry.animSpeedJitter * animTimeScaleMult;
          } else {
            activeAction.timeScale = 1.0 * entry.animSpeedJitter * animTimeScaleMult;
          }
        }
        entry.mixer.update(dt);
      }
    }

    entry.prevAttackProgress = isAttacking ? u.attackProgress : -1;

    // Volcanic Shield aura around body
    const shieldOn = Boolean(u.volcanicShieldActive);
    if (entry.volcanicShieldMesh && entry.volcanicShieldWireMesh && entry.volcanicShieldMat && entry.volcanicShieldWireMat) {
      entry.volcanicShieldMesh.visible = shieldOn;
      entry.volcanicShieldWireMesh.visible = shieldOn;
      if (shieldOn) {
        const pulse = 0.5 + 0.5 * Math.sin(time * 9.0 + u.id);
        const sc = 1.0 + 0.07 * pulse;
        entry.volcanicShieldMesh.scale.setScalar(sc);
        entry.volcanicShieldWireMesh.scale.setScalar(sc * 1.02);
        entry.volcanicShieldWireMesh.rotation.y += dt * 2.2;
        entry.volcanicShieldWireMesh.rotation.x = Math.sin(time * 2.4) * 0.18;
        entry.volcanicShieldMat.opacity = 0.22 + 0.12 * pulse;
        entry.volcanicShieldWireMat.opacity = 0.45 + 0.25 * pulse;
      }
    }

    // Continuous embers (#ff9800) & dark smoke rising from shoulders and chains
    if (u.dropLanded && !u.stunned && this.scene && entry.volcanicEmitterBones && entry.volcanicEmitterBones.length > 0) {
      entry.root.updateMatrixWorld(true);
      entry.volcanicEmberAccum = (entry.volcanicEmberAccum || 0) + dt;
      entry.volcanicSmokeAccum = (entry.volcanicSmokeAccum || 0) + dt;

      const bodyScale = Math.max(12, unitHeight3d * Math.max(0.8, aspectCorrX));

      while (entry.volcanicEmberAccum >= 0.048) {
        entry.volcanicEmberAccum -= 0.048;
        if (this.volcanicParticles.length < 220) {
          const bone = entry.volcanicEmitterBones[Math.floor(Math.random() * entry.volcanicEmitterBones.length)];
          bone.getWorldPosition(_fxPos);
          const col = Math.random() < 0.72 ? 0xff9800 : 0xffcc33;
          const mat = new THREE.MeshBasicMaterial({
            color: col,
            transparent: true,
            opacity: 0.92,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          });
          const mesh = new THREE.Mesh(this.volcanicParticleGeo, mat);
          const s = (0.016 + Math.random() * 0.015) * bodyScale;
          mesh.position.set(
            _fxPos.x + (Math.random() - 0.5) * 4,
            _fxPos.y + (Math.random() - 0.5) * 3,
            _fxPos.z + (Math.random() - 0.5) * 4
          );
          mesh.scale.setScalar(s);
          mesh.renderOrder = 15;
          this.scene.add(mesh);
          const maxLife = 0.55 + Math.random() * 0.35;
          this.volcanicParticles.push({
            mesh,
            mat,
            vx: (Math.random() - 0.5) * 14,
            vy: 18 + Math.random() * 18,
            vz: (Math.random() - 0.5) * 14,
            life: maxLife,
            maxLife,
            baseScale: s,
            isSmoke: false
          });
        }
      }

      while (entry.volcanicSmokeAccum >= 0.095) {
        entry.volcanicSmokeAccum -= 0.095;
        if (this.volcanicParticles.length < 220) {
          const bone = entry.volcanicEmitterBones[Math.floor(Math.random() * entry.volcanicEmitterBones.length)];
          bone.getWorldPosition(_fxPos);
          const mat = new THREE.MeshBasicMaterial({
            color: Math.random() < 0.5 ? 0x262220 : 0x171412,
            transparent: true,
            opacity: 0.40,
            depthWrite: false
          });
          const mesh = new THREE.Mesh(this.volcanicParticleGeo, mat);
          const s = (0.024 + Math.random() * 0.020) * bodyScale;
          mesh.position.set(
            _fxPos.x + (Math.random() - 0.5) * 5,
            _fxPos.y + 1 + Math.random() * 3,
            _fxPos.z + (Math.random() - 0.5) * 5
          );
          mesh.scale.setScalar(s);
          mesh.renderOrder = 14;
          this.scene.add(mesh);
          const maxLife = 0.70 + Math.random() * 0.40;
          this.volcanicParticles.push({
            mesh,
            mat,
            vx: (Math.random() - 0.5) * 9,
            vy: 12 + Math.random() * 10,
            vz: (Math.random() - 0.5) * 9,
            life: maxLife,
            maxLife,
            baseScale: s,
            isSmoke: true
          });
        }
      }
    }

    let tgtPitchX = u.isMoving && !isAttacking ? 0.04 : 0;
    let tgtBobY = Math.sin(time * 2.6 + u.id * 1.1) * 0.05;
    let glowBoost = 1.0 + 0.16 * Math.sin(time * 4.5 + u.id);

    if (isCastingShield) {
      glowBoost = 1.65;
      tgtBobY += 0.04;
    } else if (isAttacking) {
      const p = Math.max(0, Math.min(1, u.attackProgress));
      if (p < 0.42) {
        const e = p / 0.42;
        tgtPitchX = -0.07 * e;
        tgtBobY += 0.03 * e;
        glowBoost = 1.1 + 0.55 * e;
      } else if (p < 0.65) {
        const s = Math.sin(((p - 0.42) / 0.23) * Math.PI);
        tgtPitchX = 0.10 * s;
        glowBoost = 1.75;
      }
    }

    const alpha = Math.min(1, Math.max(0.01, dt * 10));
    entry.curRigPitchX = THREE.MathUtils.lerp(entry.curRigPitchX, tgtPitchX, alpha);
    entry.curRigYawY = THREE.MathUtils.lerp(entry.curRigYawY, 0, alpha);
    entry.curRigRollZ = THREE.MathUtils.lerp(entry.curRigRollZ, Math.sin(time * 2.4 + u.id) * 0.02, alpha);
    entry.curRigBobY = THREE.MathUtils.lerp(entry.curRigBobY, tgtBobY, alpha);
    entry.curRigLungeZ = 0;

    return {
      rigPitchX: entry.curRigPitchX,
      rigYawY: entry.curRigYawY,
      rigRollZ: entry.curRigRollZ,
      rigBobY: entry.curRigBobY,
      rigLungeZ: entry.curRigLungeZ,
      glowBoost
    };
  }

  private _renderVolcanicTitanCardPortrait(): string | null {
    if (!this.volcanicTitanTemplate) return null;
    try {
      const w = 200;
      const h = 240;
      const glCanvas = document.createElement('canvas');
      glCanvas.width = w;
      glCanvas.height = h;

      const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        alpha: true,
        antialias: !this.isSoftwareGl,
        preserveDrawingBuffer: true
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.45;
      roomEnv.dispose();
      pmrem.dispose();

      scene.add(new THREE.HemisphereLight(0xffe9d6, 0x3b1d12, 1.45));

      const key = new THREE.DirectionalLight(0xfff5eb, 1.80);
      key.position.set(-2.0, 3.0, 3.5);
      scene.add(key);

      const warmFill = new THREE.DirectionalLight(0xffedd5, 0.80);
      warmFill.position.set(2.2, 1.4, 2.0);
      scene.add(warmFill);

      const wrapper = new THREE.Group();
      const holder = new THREE.Group();
      const unitScale = 1.36 / Math.max(1e-4, this.volcanicTitanRawHeight);
      holder.scale.setScalar(unitScale);

      const clone = SkeletonUtils.clone(this.volcanicTitanTemplate);
      clone.position.set(
        this.volcanicTitanNorm.offsetX,
        this.volcanicTitanNorm.offsetY,
        this.volcanicTitanNorm.offsetZ
      );

      const mats: UnitMeshMaterial[] = [];
      clone.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        const skinned = obj as THREE.SkinnedMesh;
        if (mesh.isMesh || skinned.isSkinnedMesh) {
          mesh.visible = true;
          mesh.frustumCulled = false;
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => {
              const vm = this._toVolcanicTitanMaterial(m, mesh.name, 'blue');
              mats.push(vm);
              return vm;
            });
          } else if (mesh.material) {
            const vm = this._toVolcanicTitanMaterial(mesh.material, mesh.name, 'blue');
            mats.push(vm);
            mesh.material = vm;
          }
        }
      });

      const poseClip =
        this.volcanicTitanAttackClip ||
        this.volcanicTitanShieldClip ||
        this.volcanicTitanIdleClip ||
        this.volcanicTitanWalkClip;
      let portraitMixer: THREE.AnimationMixer | null = null;
      if (poseClip) {
        portraitMixer = new THREE.AnimationMixer(clone);
        const act = portraitMixer.clipAction(poseClip);
        act.play();
        portraitMixer.update(
          poseClip === this.volcanicTitanAttackClip ? poseClip.duration * 0.35 : 0.25
        );
      }

      holder.add(clone);
      wrapper.add(holder);
      wrapper.position.set(0, -0.62, 0);
      wrapper.rotation.set(0.06, -0.26, 0);
      scene.add(wrapper);
      wrapper.updateMatrixWorld(true);

      const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 20);
      camera.position.set(0, 0.20, 2.72);
      camera.lookAt(0, 0.04, 0);

      renderer.render(scene, camera);

      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx) return null;

      const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 10, w * 0.5, h * 0.5, h * 0.74);
      bg.addColorStop(0, '#7c2d12');
      bg.addColorStop(0.52, '#3b1106');
      bg.addColorStop(1, '#120604');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.5, h * 0.48, 8, w * 0.5, h * 0.48, 88);
      glow.addColorStop(0, 'rgba(255, 138, 0, 0.38)');
      glow.addColorStop(0.55, 'rgba(239, 68, 68, 0.18)');
      glow.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.drawImage(glCanvas, 0, 0, w, h);

      const embers = [
        [28, 62, 2.8], [170, 54, 2.4], [38, 168, 2.2],
        [162, 164, 3.0], [146, 36, 2.0], [52, 108, 1.8]
      ];
      for (const [ex, ey, er] of embers) {
        ctx.fillStyle = 'rgba(255, 174, 0, 0.82)';
        ctx.beginPath();
        ctx.arc(ex, ey, er, 0, Math.PI * 2);
        ctx.fill();
      }

      const vig = ctx.createLinearGradient(0, h * 0.72, 0, h);
      vig.addColorStop(0, 'rgba(18, 6, 4, 0)');
      vig.addColorStop(1, 'rgba(18, 6, 4, 0.72)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, h * 0.72, w, h);

      const dataUrl = out.toDataURL('image/png');

      if (portraitMixer) {
        portraitMixer.stopAllAction();
        portraitMixer.uncacheRoot(clone);
      }
      for (const m of mats) m.dispose();
      envRT.dispose();
      renderer.dispose();
      const gl = glCanvas.getContext('webgl2') || glCanvas.getContext('webgl');
      const lose = gl?.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();

      return dataUrl;
    } catch (err) {
      console.error('[TitanVolcanico3D] Portrait render failed:', err);
      return null;
    }
  }

  private _createSpinyChestnutClone(team: 'blue' | 'red'): ActiveUnitEntry | null {
    if (!this.spinyChestnutTemplate) return null;
    const root = new THREE.Group();
    const rig = new THREE.Group();
    const modelHolder = new THREE.Group();
    modelHolder.scale.setScalar(this.spinyChestnutNorm.scale);

    // espinas_opt.glb faces -Z in bind pose; wrap centered clone with Y=PI so it faces +Z forward
    const facingFix = new THREE.Group();
    facingFix.rotation.y = Math.PI;

    const clone = SkeletonUtils.clone(this.spinyChestnutTemplate);
    clone.position.set(
      this.spinyChestnutNorm.offsetX,
      this.spinyChestnutNorm.offsetY,
      this.spinyChestnutNorm.offsetZ
    );
    facingFix.add(clone);
    modelHolder.add(facingFix);

    const isRed = team === 'red';
    const baseTeamColor = new THREE.Color(isRed ? 0xef4444 : 0x84cc16);
    const materials: UnitMeshMaterial[] = [];

    clone.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      const skinned = obj as THREE.SkinnedMesh;
      if (mesh.isMesh || skinned.isSkinnedMesh) {
        mesh.visible = true;
        mesh.frustumCulled = false;
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = false;
        mesh.renderOrder = 12;

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => {
            const vm = this._toSpinyChestnutMaterial(m, mesh, team);
            materials.push(vm);
            return vm;
          });
        } else if (mesh.material) {
          const vm = this._toSpinyChestnutMaterial(mesh.material, mesh, team);
          materials.push(vm);
          mesh.material = vm;
        }
      }
    });

    const mixer = new THREE.AnimationMixer(clone);
    let walkAction: THREE.AnimationAction | null = null;
    let idleAction: THREE.AnimationAction | null = null;

    if (this.spinyChestnutRunClip) {
      walkAction = mixer.clipAction(this.spinyChestnutRunClip);
      walkAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (this.spinyChestnutIdleClip) {
      idleAction =
        this.spinyChestnutIdleClip === this.spinyChestnutRunClip && walkAction
          ? walkAction
          : mixer.clipAction(this.spinyChestnutIdleClip);
      idleAction.setLoop(THREE.LoopRepeat, Infinity);
    }

    const animSpeedJitter = 0.96 + Math.random() * 0.08;
    const initialAction = walkAction || idleAction;
    if (initialAction) {
      const clipDur = Math.max(0.1, initialAction.getClip().duration);
      initialAction.enabled = true;
      initialAction.setEffectiveWeight(1);
      initialAction.timeScale = 1.4 * animSpeedJitter;
      initialAction.play();
      initialAction.time = Math.random() * clipDur;
      mixer.update(0);
    }

    rig.add(modelHolder);
    root.add(rig);

    return {
      modelKind: 'spiny_chestnut',
      root,
      rig,
      model: clone,
      materials,
      outlineMaterials: [],
      uniformsList: [],
      runicUniformsList: [],
      swipeTrailMesh: null,
      swipeTrailMat: null,
      swipeTrailUniforms: null,
      mixer,
      walkAction,
      idleAction,
      attackAction: walkAction,
      activeAnimState: walkAction ? 'walk' : 'idle',
      animSpeedJitter,
      walkWeight: 1,
      attackBlend: 0,
      bones: { spines: [], shoulders: [], upperArms: [], forearms: [] },
      runicBones: null,
      zombieArms: null,
      fungusArms: null,
      yaw: team === 'blue' ? Math.PI : 0,
      team,
      isGolemite: false,
      baseTeamColor,
      landedTimer: 0,
      wasLanded: true,
      flashRemainingMs: 0,
      lastInputFlashMs: 0,
      punchSide: 1,
      prevAttackProgress: -1,
      curRigPitchX: 0,
      curRigYawY: 0,
      curRigRollZ: 0,
      curRigBobY: 0,
      curRigLungeZ: 0,
      walkTime: Math.random() * Math.PI * 2,
      curSx: 1,
      curSy: 1,
      curSz: 1
    };
  }

  private _updateSpinyChestnutUnitAnimation(
    entry: ActiveUnitEntry,
    u: UnitSyncInput,
    dt: number,
    time: number
  ): {
    rigPitchX: number;
    rigYawY: number;
    rigRollZ: number;
    rigBobY: number;
    rigLungeZ: number;
  } {
    if (u.frozen) {
      if (entry.mixer) {
        if (entry.walkAction) entry.walkAction.timeScale = 0;
        if (entry.idleAction) entry.idleAction.timeScale = 0;
      }
      return {
        rigPitchX: entry.curRigPitchX,
        rigYawY: entry.curRigYawY,
        rigRollZ: entry.curRigRollZ,
        rigBobY: entry.curRigBobY,
        rigLungeZ: entry.curRigLungeZ
      };
    }

    const { animTimeScaleMult } = computeUnitSpellModifiers({
      frozen: u.frozen,
      raged: u.raged,
      poisoned: u.poisoned,
      chilled: u.chilled
    });
    const isAttacking = u.attackProgress >= 0;
    const isRunning = !u.stunned && (u.isMoving || isAttacking) && u.dropLanded;
    const targetState: 'idle' | 'walk' = isRunning ? 'walk' : 'idle';

    if (entry.mixer) {
      if (targetState !== entry.activeAnimState) {
        const prevAct = entry.activeAnimState === 'walk' ? entry.walkAction : entry.idleAction;
        const nextAct = targetState === 'walk' ? entry.walkAction : entry.idleAction;
        if (nextAct && prevAct && nextAct !== prevAct) {
          nextAct.reset();
          nextAct.enabled = true;
          nextAct.setEffectiveWeight(1);
          nextAct.play();
          prevAct.crossFadeTo(nextAct, 0.12, true);
        } else if (nextAct) {
          nextAct.reset();
          nextAct.enabled = true;
          nextAct.setEffectiveWeight(1);
          nextAct.play();
        }
        entry.activeAnimState = targetState;
      }

      const activeAct = targetState === 'walk' ? entry.walkAction || entry.idleAction : entry.idleAction || entry.walkAction;
      if (activeAct) {
        if (u.stunned) {
          activeAct.timeScale = 0;
        } else if (isAttacking) {
          activeAct.timeScale = 1.65 * entry.animSpeedJitter * animTimeScaleMult;
        } else if (targetState === 'walk') {
          activeAct.timeScale = 1.4 * entry.animSpeedJitter * animTimeScaleMult;
        } else {
          activeAct.timeScale = 1.0 * animTimeScaleMult;
        }
      }
      entry.mixer.update(dt);
    }

    let tgtBobY = 0;
    let tgtPitchX = 0;
    let tgtRollZ = 0;
    let tgtLungeZ = 0;

    if (isAttacking) {
      const p = Math.max(0, Math.min(1, u.attackProgress));
      tgtBobY = Math.sin(p * Math.PI) * 0.34;
      tgtPitchX = 0.24 * p;
      tgtLungeZ = 0.26 * p;
    } else if (isRunning) {
      const hop = Math.abs(Math.sin(time * 10 + u.id * 0.7)) * 0.15;
      tgtBobY = hop;
      tgtPitchX = 0.12;
      tgtRollZ = Math.sin(time * 10 + u.id * 0.7) * 0.08;
    }

    const alpha = Math.min(1, Math.max(0.01, dt * 16));
    entry.curRigBobY = THREE.MathUtils.lerp(entry.curRigBobY, tgtBobY, alpha);
    entry.curRigPitchX = THREE.MathUtils.lerp(entry.curRigPitchX, tgtPitchX, alpha);
    entry.curRigRollZ = THREE.MathUtils.lerp(entry.curRigRollZ, tgtRollZ, alpha);
    entry.curRigLungeZ = THREE.MathUtils.lerp(entry.curRigLungeZ, tgtLungeZ, alpha);

    return {
      rigPitchX: entry.curRigPitchX,
      rigYawY: 0,
      rigRollZ: entry.curRigRollZ,
      rigBobY: entry.curRigBobY,
      rigLungeZ: entry.curRigLungeZ
    };
  }

  private _renderSpinyChestnutCardPortrait(): string | null {
    if (!this.spinyChestnutTemplate) return null;
    try {
      const w = 200;
      const h = 240;
      const glCanvas = document.createElement('canvas');
      glCanvas.width = w;
      glCanvas.height = h;

      const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        alpha: true,
        antialias: !this.isSoftwareGl,
        preserveDrawingBuffer: true
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;

      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xf7fee7, 0x1a2e05, 1.45));

      const key = new THREE.DirectionalLight(0xffffff, 2.2);
      key.position.set(-2.0, 3.2, 3.6);
      scene.add(key);

      const rim = new THREE.DirectionalLight(0xfacc15, 1.4);
      rim.position.set(2.5, 1.6, -1.8);
      scene.add(rim);

      const wrapper = new THREE.Group();
      const holder = new THREE.Group();
      const unitScale = 1.08 / Math.max(1e-4, this.spinyChestnutRawHeight);
      holder.scale.setScalar(unitScale);

      const facingFix = new THREE.Group();
      facingFix.rotation.y = Math.PI;

      const clone = SkeletonUtils.clone(this.spinyChestnutTemplate);
      clone.position.set(
        this.spinyChestnutNorm.offsetX,
        this.spinyChestnutNorm.offsetY,
        this.spinyChestnutNorm.offsetZ
      );

      const mats: THREE.MeshToonMaterial[] = [];
      clone.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        const skinned = obj as THREE.SkinnedMesh;
        if (mesh.isMesh || skinned.isSkinnedMesh) {
          mesh.visible = true;
          mesh.frustumCulled = false;
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => {
              const vm = this._toSpinyChestnutMaterial(m, mesh, 'blue');
              mats.push(vm);
              return vm;
            });
          } else if (mesh.material) {
            const vm = this._toSpinyChestnutMaterial(mesh.material, mesh, 'blue');
            mats.push(vm);
            mesh.material = vm;
          }
        }
      });

      const poseClip = this.spinyChestnutIdleClip || this.spinyChestnutRunClip;
      let portraitMixer: THREE.AnimationMixer | null = null;
      if (poseClip) {
        portraitMixer = new THREE.AnimationMixer(clone);
        const act = portraitMixer.clipAction(poseClip);
        act.play();
        portraitMixer.update(0);
      }

      facingFix.add(clone);
      holder.add(facingFix);
      wrapper.add(holder);
      wrapper.position.set(0, -0.52, 0);
      wrapper.rotation.set(0.08, -0.28, 0);
      scene.add(wrapper);
      wrapper.updateMatrixWorld(true);

      const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 20);
      camera.position.set(0, 0.14, 2.35);
      camera.lookAt(0, 0.02, 0);

      renderer.render(scene, camera);

      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx) return null;

      const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 10, w * 0.5, h * 0.5, h * 0.74);
      bg.addColorStop(0, '#365314');
      bg.addColorStop(0.54, '#1a2e05');
      bg.addColorStop(1, '#091103');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.5, h * 0.48, 8, w * 0.5, h * 0.48, 84);
      glow.addColorStop(0, 'rgba(132, 204, 22, 0.42)');
      glow.addColorStop(0.55, 'rgba(250, 204, 21, 0.16)');
      glow.addColorStop(1, 'rgba(132, 204, 22, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.drawImage(glCanvas, 0, 0, w, h);

      const vig = ctx.createLinearGradient(0, h * 0.74, 0, h);
      vig.addColorStop(0, 'rgba(9, 17, 3, 0)');
      vig.addColorStop(1, 'rgba(9, 17, 3, 0.68)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, h * 0.74, w, h);

      const dataUrl = out.toDataURL('image/png');

      if (portraitMixer) {
        portraitMixer.stopAllAction();
        portraitMixer.uncacheRoot(clone);
      }
      for (const m of mats) m.dispose();
      renderer.dispose();
      const gl = glCanvas.getContext('webgl2') || glCanvas.getContext('webgl');
      const lose = gl?.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();

      return dataUrl;
    } catch (err) {
      console.error('[CastanoEspinoso3D] Portrait render failed:', err);
      return null;
    }
  }

  private _createBallistaClone(team: 'blue' | 'red'): ActiveUnitEntry | null {
    if (!this.ballistaTemplate) return null;
    const root = new THREE.Group();
    const rig = new THREE.Group();
    const modelHolder = new THREE.Group();
    modelHolder.scale.setScalar(this.ballistaNorm.scale);

    // Ballista_Fire.glb bow aims toward -Z; rotate Math.PI so +Z aims toward target
    const facingFix = new THREE.Group();
    facingFix.rotation.y = Math.PI;

    const clone = SkeletonUtils.clone(this.ballistaTemplate);
    clone.position.set(this.ballistaNorm.offsetX, this.ballistaNorm.offsetY, this.ballistaNorm.offsetZ);
    facingFix.add(clone);
    modelHolder.add(facingFix);

    const isBlue = team === 'blue';
    const baseTeamColor = new THREE.Color(isBlue ? 0x3b82f6 : 0xef4444);
    const materials: THREE.MeshStandardMaterial[] = [];

    let weaponObject: THREE.Object3D | null = null;
    let fallbackAimPitch: THREE.Object3D | null = null;

    clone.traverse((obj) => {
      const oname = obj.name || '';
      if (oname === 'Projectile_Anchor' || oname === 'SOCKET_Ballista_Bolt') {
        weaponObject = obj;
      } else if (oname === 'Aim_Pitch') {
        fallbackAimPitch = obj;
      }

      const mesh = obj as THREE.Mesh;
      const skinned = obj as THREE.SkinnedMesh;
      if (mesh.isMesh || skinned.isSkinnedMesh) {
        mesh.visible = true;
        mesh.frustumCulled = false;
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = false;
        mesh.renderOrder = 11;

        const cloneMat = (src: THREE.Material | null): THREE.MeshStandardMaterial => {
          const baseRgb: [number, number, number] = isBlue ? [1.0, 1.04, 1.12] : [1.18, 0.90, 0.90];
          if (src && (src as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const cm = src.clone() as THREE.MeshStandardMaterial;
            if (cm.map) {
              cm.map.colorSpace = THREE.SRGBColorSpace;
              cm.map.needsUpdate = true;
            }
            cm.color.multiply(new THREE.Color(baseRgb[0], baseRgb[1], baseRgb[2]));
            const savedRgb: [number, number, number] = [cm.color.r, cm.color.g, cm.color.b];
            cm.emissive = new THREE.Color(isBlue ? 0x0c1e38 : 0x450a0a);
            cm.emissiveIntensity = 0.16;
            cm.userData = {
              ...(cm.userData || {}),
              baseRgb: savedRgb,
              baseEmissiveHex: cm.emissive.getHex(),
              baseEmissiveIntensity: cm.emissiveIntensity
            };
            materials.push(cm);
            return cm;
          }
          const fallback = new THREE.MeshStandardMaterial({
            color: isBlue ? 0x94a3b8 : 0xb91c1c,
            roughness: 0.65,
            metalness: 0.35,
            emissive: isBlue ? 0x0c1e38 : 0x450a0a,
            emissiveIntensity: 0.16
          });
          fallback.userData = {
            baseRgb,
            baseEmissiveHex: fallback.emissive.getHex(),
            baseEmissiveIntensity: fallback.emissiveIntensity
          };
          materials.push(fallback);
          return fallback;
        };

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => cloneMat(m));
        } else {
          mesh.material = cloneMat(mesh.material);
        }
      }
    });

    const mixer = new THREE.AnimationMixer(clone);
    let attackAction: THREE.AnimationAction | null = null;
    if (this.ballistaFireClip) {
      attackAction = mixer.clipAction(this.ballistaFireClip);
      attackAction.setLoop(THREE.LoopOnce, 1);
      attackAction.clampWhenFinished = true;
      attackAction.enabled = true;
      attackAction.setEffectiveWeight(1);
      attackAction.timeScale = 0;
      attackAction.time = 0;
      attackAction.play();
      mixer.update(0);
    }

    rig.add(modelHolder);
    root.add(rig);

    return {
      modelKind: 'ballista',
      root,
      rig,
      model: clone,
      materials,
      outlineMaterials: [],
      uniformsList: [],
      runicUniformsList: [],
      swipeTrailMesh: null,
      swipeTrailMat: null,
      swipeTrailUniforms: null,
      mixer,
      walkAction: null,
      idleAction: null,
      attackAction,
      activeAnimState: 'idle',
      animSpeedJitter: 1,
      walkWeight: 0,
      attackBlend: 0,
      bones: { spines: [], shoulders: [], upperArms: [], forearms: [] },
      runicBones: null,
      zombieArms: null,
      fungusArms: null,
      weaponObject: weaponObject || fallbackAimPitch,
      rightHandBone: null,
      yaw: team === 'blue' ? Math.PI : 0,
      team,
      isGolemite: false,
      baseTeamColor,
      landedTimer: 0,
      wasLanded: true,
      flashRemainingMs: 0,
      lastInputFlashMs: 0,
      punchSide: 1,
      prevAttackProgress: -1,
      curRigPitchX: 0,
      curRigYawY: 0,
      curRigRollZ: 0,
      curRigBobY: 0,
      curRigLungeZ: 0,
      walkTime: 0,
      curSx: 1,
      curSy: 1,
      curSz: 1
    };
  }

  private _updateBallistaUnitAnimation(
    entry: ActiveUnitEntry,
    u: UnitSyncInput,
    dt: number
  ): { rigPitchX: number; rigYawY: number; rigRollZ: number; rigBobY: number; rigLungeZ: number } {
    if (entry.mixer && entry.attackAction) {
      if (u.frozen || u.stunned) {
        entry.attackAction.timeScale = 0;
      } else if (u.attackProgress >= 0) {
        const clipDur = Math.max(0.2, entry.attackAction.getClip().duration || 1.0);
        // Active bowstring snap & recoil occurs across t = 0..0.60 of SCENE_Ballista_Fire
        const sampleTime = Math.min(clipDur - 0.002, Math.max(0, u.attackProgress) * Math.min(clipDur, 0.60));
        entry.attackAction.enabled = true;
        entry.attackAction.setEffectiveWeight(1);
        entry.attackAction.timeScale = 0;
        entry.attackAction.time = sampleTime;
        entry.mixer.update(0);
      } else {
        // Cocked & ready rest pose at t = 0
        entry.attackAction.enabled = true;
        entry.attackAction.setEffectiveWeight(1);
        entry.attackAction.timeScale = 0;
        entry.attackAction.time = 0;
        entry.mixer.update(0);
      }
    }

    let targetRecoilZ = 0;
    if (!u.frozen && !u.stunned && u.attackProgress >= 0.22 && u.attackProgress <= 0.65) {
      const k = (u.attackProgress - 0.22) / 0.43;
      targetRecoilZ = -Math.sin(k * Math.PI) * 0.045;
    }
    const smoothAlpha = 1 - Math.exp(-20 * dt);
    entry.curRigLungeZ = THREE.MathUtils.lerp(entry.curRigLungeZ, targetRecoilZ, smoothAlpha);

    return {
      rigPitchX: 0,
      rigYawY: 0,
      rigRollZ: 0,
      rigBobY: 0,
      rigLungeZ: entry.curRigLungeZ
    };
  }

  private _renderBallistaCardPortrait(): string | null {
    if (!this.ballistaTemplate) return null;
    try {
      const w = 200;
      const h = 240;
      const glCanvas = document.createElement('canvas');
      glCanvas.width = w;
      glCanvas.height = h;

      const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        alpha: true,
        antialias: !this.isSoftwareGl,
        preserveDrawingBuffer: true
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.55;

      scene.add(new THREE.HemisphereLight(0xffedd5, 0x1e293b, 1.35));

      const key = new THREE.DirectionalLight(0xffffff, 2.3);
      key.position.set(-2.2, 3.4, 3.4);
      scene.add(key);

      const rim = new THREE.DirectionalLight(0xfb923c, 1.45);
      rim.position.set(2.5, 1.8, -1.8);
      scene.add(rim);

      const wrapper = new THREE.Group();
      const holder = new THREE.Group();
      const unitScale = 0.92 / Math.max(1e-4, this.ballistaRawHeight);
      holder.scale.setScalar(unitScale);

      const facingFix = new THREE.Group();
      facingFix.rotation.y = Math.PI;

      const clone = SkeletonUtils.clone(this.ballistaTemplate);
      clone.position.set(
        this.ballistaNorm.offsetX,
        this.ballistaNorm.offsetY,
        this.ballistaNorm.offsetZ
      );

      const mats: THREE.Material[] = [];
      clone.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        const skinned = obj as THREE.SkinnedMesh;
        if (mesh.isMesh || skinned.isSkinnedMesh) {
          mesh.visible = true;
          mesh.frustumCulled = false;
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => {
              const cm = m.clone();
              mats.push(cm);
              return cm;
            });
          } else if (mesh.material) {
            const cm = mesh.material.clone();
            mats.push(cm);
            mesh.material = cm;
          }
        }
      });

      let portraitMixer: THREE.AnimationMixer | null = null;
      if (this.ballistaFireClip) {
        portraitMixer = new THREE.AnimationMixer(clone);
        const act = portraitMixer.clipAction(this.ballistaFireClip);
        act.play();
        portraitMixer.update(0);
      }

      facingFix.add(clone);
      holder.add(facingFix);
      wrapper.add(holder);
      wrapper.position.set(0, -0.44, 0);
      wrapper.rotation.set(0.20, -0.46, 0);
      scene.add(wrapper);
      wrapper.updateMatrixWorld(true);

      const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 20);
      camera.position.set(0, 0.22, 2.35);
      camera.lookAt(0, 0.0, 0);

      renderer.render(scene, camera);

      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx) return null;

      const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 10, w * 0.5, h * 0.5, h * 0.74);
      bg.addColorStop(0, '#431407');
      bg.addColorStop(0.54, '#271108');
      bg.addColorStop(1, '#0f0a09');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.5, h * 0.48, 8, w * 0.5, h * 0.48, 84);
      glow.addColorStop(0, 'rgba(249, 115, 22, 0.36)');
      glow.addColorStop(0.55, 'rgba(251, 191, 36, 0.14)');
      glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.drawImage(glCanvas, 0, 0, w, h);

      const vig = ctx.createLinearGradient(0, h * 0.74, 0, h);
      vig.addColorStop(0, 'rgba(15, 10, 9, 0)');
      vig.addColorStop(1, 'rgba(15, 10, 9, 0.68)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, h * 0.74, w, h);

      const dataUrl = out.toDataURL('image/png');

      if (portraitMixer) {
        portraitMixer.stopAllAction();
        portraitMixer.uncacheRoot(clone);
      }
      for (const m of mats) m.dispose();
      envRT.dispose();
      roomEnv.dispose();
      pmrem.dispose();
      renderer.dispose();
      const gl = glCanvas.getContext('webgl2') || glCanvas.getContext('webgl');
      const lose = gl?.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();

      return dataUrl;
    } catch (err) {
      console.error('[Ballesta3D] Portrait render failed:', err);
      return null;
    }
  }

  private _updateMagmaColossusHpBar(
    entry: ActiveUnitEntry,
    hp: number,
    maxHp: number,
    team: 'blue' | 'red',
    visible: boolean
  ): void {
    const sprite = entry.magmaHpSprite;
    const canvas = entry.magmaHpCanvas;
    const ctx = entry.magmaHpCtx;
    const tex = entry.magmaHpTexture;
    if (!sprite || !canvas || !ctx || !tex) return;

    sprite.visible = visible;
    if (!visible) return;

    const clampedHp = Math.max(0, Math.ceil(hp));
    const safeMax = Math.max(1, Math.ceil(maxHp));
    const key = `${clampedHp}/${safeMax}/${team}`;
    if (entry.magmaHpLastKey === key) return;
    entry.magmaHpLastKey = key;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Numeric HP label centered above the bar
    const txt = `${clampedHp}`;
    ctx.font = '800 22px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.95)';
    ctx.strokeText(txt, w * 0.5, 28);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(txt, w * 0.5, 28);

    // Health bar track & team-colored fill
    const barW = 114;
    const barH = 14;
    const bx = (w - barW) * 0.5;
    const by = 32;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.beginPath();
    ctx.roundRect(bx - 3, by - 3, barW + 6, barH + 6, 6);
    ctx.fill();

    const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
    if (ratio > 0) {
      ctx.fillStyle = team === 'blue' ? '#3b82f6' : '#ef4444';
      ctx.beginPath();
      ctx.roundRect(bx, by, barW * ratio, barH, 4);
      ctx.fill();
    }

    tex.needsUpdate = true;
  }

  private _createMagmaColossusClone(team: 'blue' | 'red'): ActiveUnitEntry | null {
    if (!this.magmaColossusTemplate) return null;
    const root = new THREE.Group();
    const rig = new THREE.Group();
    const model = new THREE.Group();
    model.scale.setScalar(this.magmaColossusNorm.scale);

    const clone = SkeletonUtils.clone(this.magmaColossusTemplate);
    model.add(clone);

    const isRed = team === 'red';
    const baseTeamColor = new THREE.Color(isRed ? 0xef4444 : 0xff8c24);
    const materials: UnitMeshMaterial[] = [];

    clone.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      const skinned = obj as THREE.SkinnedMesh;
      if (mesh.isMesh || skinned.isSkinnedMesh) {
        mesh.visible = true;
        mesh.frustumCulled = false;
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = false;
        mesh.renderOrder = 12;

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => {
            const vm = this._toMagmaColossusMaterial(m, team);
            materials.push(vm);
            return vm;
          });
        } else if (mesh.material) {
          const vm = this._toMagmaColossusMaterial(mesh.material, team);
          materials.push(vm);
          mesh.material = vm;
        }
      }
    });

    const mixer = new THREE.AnimationMixer(clone);
    let idleAction: THREE.AnimationAction | null = null;
    let walkAction: THREE.AnimationAction | null = null;
    let attackAction: THREE.AnimationAction | null = null;
    let deathAction: THREE.AnimationAction | null = null;

    if (this.magmaColossusIdleClip) {
      idleAction = mixer.clipAction(this.magmaColossusIdleClip);
      idleAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (this.magmaColossusRunClip) {
      walkAction =
        this.magmaColossusRunClip === this.magmaColossusIdleClip && idleAction
          ? idleAction
          : mixer.clipAction(this.magmaColossusRunClip);
      walkAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (this.magmaColossusAttackClip) {
      attackAction = mixer.clipAction(this.magmaColossusAttackClip);
      attackAction.setLoop(THREE.LoopOnce, 1);
      attackAction.clampWhenFinished = true;
    }
    if (this.magmaColossusDeathClip) {
      deathAction = mixer.clipAction(this.magmaColossusDeathClip);
      deathAction.setLoop(THREE.LoopOnce, 1);
      deathAction.clampWhenFinished = true;
    }

    // Start Idle pose and compute Box3 AFTER scaling so feet plant solidly at y = 0 inside the team ring
    rig.add(model);
    if (idleAction) {
      idleAction.enabled = true;
      idleAction.setEffectiveWeight(1);
      idleAction.play();
      mixer.update(0.05);
    }
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const boxCenter = new THREE.Vector3();
    if (!box.isEmpty()) {
      box.getCenter(boxCenter);
      model.position.x -= boxCenter.x;
      model.position.z -= boxCenter.z;
      model.position.y -= box.min.y;
    }
    model.updateMatrixWorld(true);
    const groundedBox = new THREE.Box3().setFromObject(model);
    const hpBarY = (!groundedBox.isEmpty() ? groundedBox.max.y : MAGMA_COLOSSUS_SCALE_FACTOR) + 0.35;

    // Now switch cleanly to initial locomotion action if available
    const animSpeedJitter = 0.96 + Math.random() * 0.08;
    const initialAction = walkAction || idleAction;
    const initialState: 'idle' | 'walk' = walkAction ? 'walk' : 'idle';
    if (initialAction) {
      if (idleAction && initialAction !== idleAction) {
        idleAction.stop();
      }
      const clipDur = Math.max(0.1, initialAction.getClip().duration);
      initialAction.reset();
      initialAction.enabled = true;
      initialAction.setEffectiveWeight(1);
      initialAction.timeScale = animSpeedJitter;
      initialAction.play();
      initialAction.time = Math.random() * clipDur;
      mixer.update(0);
    }

    // 3D overhead HP bar Sprite positioned above real Box3 max height with depthTest=false & renderOrder=999
    const hpCanvas = document.createElement('canvas');
    hpCanvas.width = 160;
    hpCanvas.height = 56;
    const hpCtx = hpCanvas.getContext('2d');
    const hpTex = new THREE.CanvasTexture(hpCanvas);
    hpTex.colorSpace = THREE.SRGBColorSpace;
    hpTex.minFilter = THREE.LinearFilter;
    hpTex.magFilter = THREE.LinearFilter;
    const hpMat = new THREE.SpriteMaterial({
      map: hpTex,
      transparent: true,
      depthTest: false,
      depthWrite: false
    });
    const hpSprite = new THREE.Sprite(hpMat);
    hpSprite.renderOrder = 999;
    hpSprite.position.set(0, hpBarY, 0);
    hpSprite.scale.set(0.68, 0.24, 1);
    hpSprite.visible = false;
    rig.add(hpSprite);
    root.add(rig);

    return {
      modelKind: 'magma_colossus',
      root,
      rig,
      model: clone,
      materials,
      outlineMaterials: [],
      uniformsList: [],
      runicUniformsList: [],
      swipeTrailMesh: null,
      swipeTrailMat: null,
      swipeTrailUniforms: null,
      mixer,
      walkAction,
      idleAction,
      attackAction,
      deathAction,
      activeAnimState: initialState,
      animSpeedJitter,
      walkWeight: 1,
      attackBlend: 0,
      magmaDeathStarted: false,
      magmaHpSprite: hpSprite,
      magmaHpTexture: hpTex,
      magmaHpCanvas: hpCanvas,
      magmaHpCtx: hpCtx,
      magmaHpLastKey: '',
      bones: { spines: [], shoulders: [], upperArms: [], forearms: [] },
      runicBones: null,
      zombieArms: null,
      fungusArms: null,
      yaw: team === 'blue' ? Math.PI : 0,
      team,
      isGolemite: false,
      baseTeamColor,
      landedTimer: 0,
      wasLanded: true,
      flashRemainingMs: 0,
      lastInputFlashMs: 0,
      punchSide: 1,
      prevAttackProgress: -1,
      curRigPitchX: 0,
      curRigYawY: 0,
      curRigRollZ: 0,
      curRigBobY: 0,
      curRigLungeZ: 0,
      walkTime: Math.random() * Math.PI * 2,
      curSx: 1,
      curSy: 1,
      curSz: 1
    };
  }

  private _updateMagmaColossusUnitAnimation(
    entry: ActiveUnitEntry,
    u: UnitSyncInput,
    dt: number
  ): {
    rigPitchX: number;
    rigYawY: number;
    rigRollZ: number;
    rigBobY: number;
    rigLungeZ: number;
    glowBoost: number;
  } {
    const actionFor = (state: 'idle' | 'walk' | 'attack'): THREE.AnimationAction | null => {
      if (state === 'attack') return entry.attackAction || entry.walkAction || entry.idleAction;
      if (state === 'walk') return entry.walkAction || entry.idleAction;
      return entry.idleAction || entry.walkAction;
    };

    const crossFadeTo = (
      prev: THREE.AnimationAction | null | undefined,
      next: THREE.AnimationAction | null | undefined,
      fadeDur = 0.25
    ) => {
      if (!next) return;
      next.reset();
      next.enabled = true;
      next.setEffectiveWeight(1);
      if (prev && prev !== next) {
        next.crossFadeFrom(prev, fadeDur, true).play();
      } else {
        next.play();
      }
    };

    if (u.isDying) {
      if (entry.mixer && entry.deathAction) {
        if (!entry.magmaDeathStarted) {
          const prev = actionFor(entry.activeAnimState);
          entry.magmaDeathStarted = true;
          entry.deathAction.timeScale = 1.0;
          crossFadeTo(prev, entry.deathAction, 0.25);
        }
        entry.mixer.update(dt);
      }
      const dp = Math.max(0, Math.min(1, u.deathProgress || 0));
      return {
        rigPitchX: 0,
        rigYawY: 0,
        rigRollZ: 0,
        rigBobY: 0,
        rigLungeZ: 0,
        glowBoost: 1.0 + 0.85 * Math.sin(dp * Math.PI)
      };
    }

    if (u.frozen) {
      if (entry.mixer) {
        for (const act of [entry.idleAction, entry.walkAction, entry.attackAction, entry.deathAction]) {
          if (act) act.timeScale = 0;
        }
      }
      return {
        rigPitchX: entry.curRigPitchX,
        rigYawY: entry.curRigYawY,
        rigRollZ: entry.curRigRollZ,
        rigBobY: entry.curRigBobY,
        rigLungeZ: entry.curRigLungeZ,
        glowBoost: 0.75
      };
    }

    const { animTimeScaleMult } = computeUnitSpellModifiers({
      frozen: u.frozen,
      raged: u.raged,
      poisoned: u.poisoned,
      chilled: u.chilled
    });
    const isAttacking = u.attackProgress >= 0;

    if (entry.mixer) {
      const targetState: 'idle' | 'walk' | 'attack' = isAttacking
        ? 'attack'
        : u.isMoving && u.dropLanded && !u.stunned
          ? 'walk'
          : 'idle';

      const isNewSwing =
        isAttacking &&
        entry.activeAnimState === 'attack' &&
        u.attackProgress < entry.prevAttackProgress - 0.35;

      if (targetState !== entry.activeAnimState) {
        const prevAction = actionFor(entry.activeAnimState);
        const nextAction = actionFor(targetState);
        crossFadeTo(prevAction, nextAction, 0.25);
        entry.activeAnimState = targetState;
      } else if (isNewSwing && entry.attackAction) {
        entry.attackAction.reset();
        entry.attackAction.enabled = true;
        entry.attackAction.setEffectiveWeight(1);
        entry.attackAction.play();
      }

      const activeAction = actionFor(entry.activeAnimState);
      if (activeAction) {
        if (u.stunned) {
          activeAction.timeScale = 0;
        } else if (entry.activeAnimState === 'attack') {
          const clipDur = Math.max(0.4, activeAction.getClip().duration);
          activeAction.timeScale = (clipDur / 2.2) * animTimeScaleMult;
        } else if (entry.activeAnimState === 'walk') {
          const walkMult = Math.max(0.65, ((u.speed || 14) / 14) * 0.92);
          activeAction.timeScale = walkMult * entry.animSpeedJitter * animTimeScaleMult;
        } else {
          activeAction.timeScale = 1.0 * entry.animSpeedJitter * animTimeScaleMult;
        }
      }
      entry.mixer.update(dt);
    }

    entry.prevAttackProgress = isAttacking ? u.attackProgress : -1;

    let glowBoost = 1.0;
    let tgtLungeZ = 0;
    if (isAttacking) {
      const p = Math.max(0, Math.min(1, u.attackProgress));
      if (p >= 0.45 && p <= 0.72) {
        const s = Math.sin(((p - 0.45) / 0.27) * Math.PI);
        glowBoost = 1.0 + 0.95 * s;
        tgtLungeZ = 0.05 * s;
      } else {
        glowBoost = 1.15;
      }
    }
    const alpha = Math.min(1, Math.max(0.01, dt * 10));
    entry.curRigLungeZ = THREE.MathUtils.lerp(entry.curRigLungeZ, tgtLungeZ, alpha);

    return {
      rigPitchX: 0,
      rigYawY: 0,
      rigRollZ: 0,
      rigBobY: 0,
      rigLungeZ: entry.curRigLungeZ,
      glowBoost
    };
  }

  private _renderMagmaColossusCardPortrait(): string | null {
    if (!this.magmaColossusTemplate) return null;
    try {
      const w = 200;
      const h = 240;
      const glCanvas = document.createElement('canvas');
      glCanvas.width = w;
      glCanvas.height = h;

      const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        alpha: true,
        antialias: !this.isSoftwareGl,
        preserveDrawingBuffer: true
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.42;

      scene.add(new THREE.HemisphereLight(0xffe9d6, 0x431407, 1.50));

      const key = new THREE.DirectionalLight(0xfff5eb, 1.85);
      key.position.set(-2.0, 3.2, 3.4);
      scene.add(key);

      const warmFill = new THREE.DirectionalLight(0xfb923c, 1.05);
      warmFill.position.set(2.4, 1.6, 1.8);
      scene.add(warmFill);

      const wrapper = new THREE.Group();
      const holder = new THREE.Group();
      const unitScale = 1.38 / Math.max(1e-4, this.magmaColossusRawHeight);
      holder.scale.setScalar(unitScale);

      const clone = SkeletonUtils.clone(this.magmaColossusTemplate);

      const mats: UnitMeshMaterial[] = [];
      clone.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        const skinned = obj as THREE.SkinnedMesh;
        if (mesh.isMesh || skinned.isSkinnedMesh) {
          mesh.visible = true;
          mesh.frustumCulled = false;
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => {
              const vm = this._toMagmaColossusMaterial(m, 'blue');
              mats.push(vm);
              return vm;
            });
          } else if (mesh.material) {
            const vm = this._toMagmaColossusMaterial(mesh.material, 'blue');
            mats.push(vm);
            mesh.material = vm;
          }
        }
      });

      const poseClip = this.magmaColossusIdleClip || this.magmaColossusRunClip;
      let portraitMixer: THREE.AnimationMixer | null = null;
      if (poseClip) {
        portraitMixer = new THREE.AnimationMixer(clone);
        const act = portraitMixer.clipAction(poseClip);
        act.play();
        portraitMixer.update(0.35);
      }

      holder.add(clone);
      holder.updateMatrixWorld(true);
      const pBox = new THREE.Box3().setFromObject(holder);
      const pCenter = new THREE.Vector3();
      if (!pBox.isEmpty()) {
        pBox.getCenter(pCenter);
        holder.position.set(-pCenter.x, -pBox.min.y, -pCenter.z);
      }
      wrapper.add(holder);
      wrapper.position.set(0, -0.64, 0);
      wrapper.rotation.set(0.08, -0.28, 0);
      scene.add(wrapper);
      wrapper.updateMatrixWorld(true);

      const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 20);
      camera.position.set(0, 0.22, 2.75);
      camera.lookAt(0, 0.04, 0);

      renderer.render(scene, camera);

      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx) return null;

      const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 10, w * 0.5, h * 0.5, h * 0.74);
      bg.addColorStop(0, '#9a3412');
      bg.addColorStop(0.54, '#431407');
      bg.addColorStop(1, '#140804');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.5, h * 0.48, 8, w * 0.5, h * 0.48, 88);
      glow.addColorStop(0, 'rgba(255, 140, 36, 0.42)');
      glow.addColorStop(0.55, 'rgba(234, 88, 12, 0.18)');
      glow.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.drawImage(glCanvas, 0, 0, w, h);

      const embers = [
        [28, 62, 2.8], [170, 54, 2.4], [38, 168, 2.2],
        [162, 164, 3.0], [146, 36, 2.0], [52, 108, 1.8]
      ];
      for (const [ex, ey, er] of embers) {
        ctx.fillStyle = 'rgba(253, 224, 71, 0.85)';
        ctx.beginPath();
        ctx.arc(ex, ey, er, 0, Math.PI * 2);
        ctx.fill();
      }

      const vig = ctx.createLinearGradient(0, h * 0.72, 0, h);
      vig.addColorStop(0, 'rgba(20, 8, 4, 0)');
      vig.addColorStop(1, 'rgba(20, 8, 4, 0.72)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, h * 0.72, w, h);

      const dataUrl = out.toDataURL('image/png');

      if (portraitMixer) {
        portraitMixer.stopAllAction();
        portraitMixer.uncacheRoot(clone);
      }
      for (const m of mats) m.dispose();
      envRT.dispose();
      roomEnv.dispose();
      pmrem.dispose();
      renderer.dispose();
      const gl = glCanvas.getContext('webgl2') || glCanvas.getContext('webgl');
      const lose = gl?.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();

      return dataUrl;
    } catch (err) {
      console.error('[ColosoMagma3D] Portrait render failed:', err);
      return null;
    }
  }
}

const bridge = new Golem3DOverlayManager();
bridge.preloadClassicSkeleton('assets/esqueleto.glb');
bridge.preloadZombie('assets/personajes/zombie.glb');
bridge.preloadStoneGolem('assets/personajes/golemtanque.glb');
bridge.preloadRoyalKnight('assets/personajes/caballero_opt.glb');
bridge.preloadSkeletonGuard('assets/esqueleto.glb');
bridge.preloadBabyDragon('assets/personajes/bbdragon.glb');
bridge.preloadVolcanicTitan('assets/personajes/volcado.glb');
bridge.preloadMagmaColossus('assets/personajes/golemlava.glb');
bridge.preloadSpinyChestnut('assets/personajes/espinas_opt.glb');
bridge.preloadBallista('assets/personajes/Ballista_Fire.glb', 'assets/personajes/Ballista_Bolt.glb');

declare global {
  interface Window {
    __golem3dBridge?: Golem3DOverlayManager;
    __spellHelpers?: {
      selectLightningTargets: typeof selectLightningTargets;
      computeUnitSpellModifiers: typeof computeUnitSpellModifiers;
    };
  }
}

window.__golem3dBridge = bridge;
window.__spellHelpers = {
  selectLightningTargets,
  computeUnitSpellModifiers
};
window.dispatchEvent(new CustomEvent('golem3d-bridge-ready', { detail: bridge }));

export default bridge;
