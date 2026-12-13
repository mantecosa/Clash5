export type KayKitKind =
  | 'skeletonguard'
  | 'skeleton_warrior'
  | 'skeleton_mage'
  | 'skeleton_rogue'
  | 'skeleton_minion';

export type KayKitTemplateKey =
  | 'skeleton_warrior'
  | 'skeleton_mage'
  | 'skeleton_rogue'
  | 'skeleton_minion';

// Clash Royale-like arena proportions: ~1.0 to 1.25 grass tiles tall (~21px on 360px arena)
export const KAYKIT_SCALE_FACTOR = 0.38;
// Minions are ~70% of Guard's height (0.27 / 0.38 = 0.71) for a compact horde
export const KAYKIT_MINION_SCALE_FACTOR = 0.27;
// Funny Skeletons - Classic Giant Tank: ~1.5x taller than Guard/Crossbowman (1.5 * 0.38 = 0.57)
export const CLASSIC_SKELETON_SCALE_FACTOR = 0.57;
// Gólem Piedra (golemtanque.glb): ~1.45x taller than Guard (1.45 * 0.38 = 0.551) and extra wide
export const STONE_GOLEM_SCALE_FACTOR = 0.551;
// Caballero Real (caballero_opt.glb): ~1.21x taller than Guard (~1.25 tiles heroic knight)
export const ROYAL_KNIGHT_SCALE_FACTOR = 0.437;
// Synchronizes Gólem Piedra leg cycle 1:1 with arena distance traveled (2*PI / ~27.1px full stride)
export const STONE_GOLEM_STRIDE_MULT = 0.232;
// KayKit weapon FBXs are exported at 100x scale relative to the character rig
export const KAYKIT_WEAPON_SCALE = 0.01;

// 30% smaller arcane orb & impact burst for Mago Oseo
export const ARCANE_ORB_SCALE_FACTOR = 0.0098;
export const ARCANE_IMPACT_BASE_SCALE = 16.8;

// Bebé Dragón (bbdragon.glb): 5-unit agile swarm (~0.55x prior dragon scale) flying low at y = 0.22
export const BABY_DRAGON_SCALE_FACTOR = KAYKIT_SCALE_FACTOR * 1.1 * 0.55;
export const BABY_DRAGON_FLIGHT_Y = 0.22;
export const DRAGON_FIREBALL_SCALE_FACTOR = 0.015;
export const DRAGON_FIRE_IMPACT_BASE_SCALE = 16.0;

// Legendary Titán Volcánico (volcado.glb): colossal ~1.75x Guard height (0.665) hovering low at y = 0.15
export const VOLCANIC_TITAN_SCALE_FACTOR = KAYKIT_SCALE_FACTOR * 1.75;
export const VOLCANIC_TITAN_FLIGHT_Y = 0.15;

// Castaño Espinoso (espinas_opt.glb): ~0.65x Ballestero (0.247), nimble ground siege unit
export const SPINY_CHESTNUT_SCALE_FACTOR = KAYKIT_SCALE_FACTOR * 0.65;

// Ballesta (Ballista_Fire.glb + Ballista_Bolt.glb): medium defensive turret seated at y = 0
export const BALLISTA_SCALE_FACTOR = 0.46;
export const BALLISTA_BOLT_LENGTH_RATIO = 0.044;

// Coloso de Magma (golemlava.glb): imposing ~1.65x Guard height (0.627) seated firmly at y = 0
export const MAGMA_COLOSSUS_SCALE_FACTOR = KAYKIT_SCALE_FACTOR * 1.65;

export const DISCARDED_CARD_IDS = [
  'golem',
  'golem3d',
  'golemite3d',
  'golemrunic',
  'golemiterunic',
  'fungus',
  'knight',
  'wolf',
  'cannon',
  'archer',
  'dragon',
  'fire_dragon',
  'ice_dragon'
] as const;

export function isKayKitModelKind(kind: string | undefined | null): kind is KayKitKind {
  return (
    kind === 'skeletonguard' ||
    kind === 'skeleton_warrior' ||
    kind === 'skeleton_mage' ||
    kind === 'skeleton_rogue' ||
    kind === 'skeleton_minion'
  );
}

export function resolveKayKitTemplateKey(kind: string | undefined | null): KayKitTemplateKey | null {
  if (kind === 'skeletonguard' || kind === 'skeleton_warrior' || kind === 'skeleton_guard') {
    return 'skeleton_warrior';
  }
  if (kind === 'skeleton_mage') return 'skeleton_mage';
  if (kind === 'skeleton_rogue') return 'skeleton_rogue';
  if (kind === 'skeleton_minion') return 'skeleton_minion';
  return null;
}

export function getKayKitScaleFactor(templateKey: KayKitTemplateKey): number {
  return templateKey === 'skeleton_minion' ? KAYKIT_MINION_SCALE_FACTOR : KAYKIT_SCALE_FACTOR;
}

export function computeKayKitWalkTimeScale(
  templateKey: KayKitTemplateKey,
  unitSpeed: number,
  jitter = 1
): number {
  const safeSpeed = Math.max(10, unitSpeed || 36);
  const usesRunClip = templateKey === 'skeleton_minion' || templateKey === 'skeleton_rogue';
  if (usesRunClip) {
    const raw = 0.94 * (safeSpeed / 42);
    return Math.min(1.12, Math.max(0.80, raw)) * jitter;
  }
  const raw = 0.88 * (safeSpeed / 36);
  return Math.min(1.05, Math.max(0.76, raw)) * jitter;
}

export function isDedicatedRangedClip(clipName?: string | null): boolean {
  if (!clipName) return false;
  return /ranged|shoot|aim/i.test(clipName);
}

export interface ArcaneOrbFlightPose {
  x: number;
  y: number;
  heightPx: number;
  pulseScale: number;
}

export function computeArcaneOrbFlightPose(
  startX: number,
  startY: number,
  targetX: number,
  targetY: number,
  progress: number,
  targetIsAir = false
): ArcaneOrbFlightPose {
  const p = Math.min(1, Math.max(0, progress));
  const startH = 12;
  const endH = targetIsAir ? 26 : 10;
  const arcLift = Math.sin(p * Math.PI) * 8;
  return {
    x: startX + (targetX - startX) * p,
    y: startY + (targetY - startY) * p,
    heightPx: startH + (endH - startH) * p + arcLift,
    pulseScale: 1 + 0.12 * Math.sin(p * Math.PI * 6)
  };
}

export interface CrossbowBoltFlightPose {
  x: number;
  y: number;
  heightPx: number;
  yawRad: number;
}

export function computeCrossbowBoltFlightPose(
  startX: number,
  startY: number,
  targetX: number,
  targetY: number,
  progress: number,
  targetIsAir = false
): CrossbowBoltFlightPose {
  const p = Math.min(1, Math.max(0, progress));
  const startH = 11.5;
  const endH = targetIsAir ? 26 : 9.5;
  const microArc = Math.sin(p * Math.PI) * 3.2;
  return {
    x: startX + (targetX - startX) * p,
    y: startY + (targetY - startY) * p,
    heightPx: startH + (endH - startH) * p + microArc,
    yawRad: Math.atan2(targetX - startX, targetY - startY)
  };
}

export interface WorldPoint3D {
  x: number;
  y: number;
  z: number;
}

export type Projectile3DKind = 'arcane_orb' | 'crossbow_bolt' | 'dragon_fireball' | 'ballista_bolt';

/**
 * Computes the 3D projectile spawn point from a unit's weapon/mouth world position:
 * - crossbow_bolt: +0.45 character units horizontally toward target at weapon Y height (never feet/body center)
 * - ballista_bolt: +0.28 character units forward from the ballista rail muzzle at rail Y height
 * - arcane_orb: +0.55 character units up in Y and +0.35 character units toward target (top gem of the staff)
 * - dragon_fireball: +0.26 character units forward from Bebé Dragón's mouth/head toward the target
 */
export function computeWeaponSpawnOrigin(
  weaponWorldX: number,
  weaponWorldY: number,
  weaponWorldZ: number,
  targetX: number,
  targetZ: number,
  charWorldHeight: number,
  kind: Projectile3DKind
): WorldPoint3D {
  const dx = targetX - weaponWorldX;
  const dz = targetZ - weaponWorldZ;
  const dist = Math.hypot(dx, dz);
  const dirX = dist > 1e-4 ? dx / dist : 0;
  const dirZ = dist > 1e-4 ? dz / dist : 1;
  const unitH = Math.max(1, charWorldHeight);

  if (kind === 'crossbow_bolt') {
    const forwardDist = 0.45 * unitH;
    return {
      x: weaponWorldX + dirX * forwardDist,
      y: Math.max(weaponWorldY, unitH * 0.28),
      z: weaponWorldZ + dirZ * forwardDist
    };
  }

  if (kind === 'ballista_bolt') {
    const forwardDist = 0.28 * unitH;
    return {
      x: weaponWorldX + dirX * forwardDist,
      y: Math.max(weaponWorldY, unitH * 0.42),
      z: weaponWorldZ + dirZ * forwardDist
    };
  }

  if (kind === 'dragon_fireball') {
    const forwardDist = 0.26 * unitH;
    return {
      x: weaponWorldX + dirX * forwardDist,
      y: Math.max(weaponWorldY, unitH * 0.55),
      z: weaponWorldZ + dirZ * forwardDist
    };
  }

  const forwardDist = 0.35 * unitH;
  const upDist = 0.55 * unitH;
  return {
    x: weaponWorldX + dirX * forwardDist,
    y: Math.max(weaponWorldY, unitH * 0.25) + upDist,
    z: weaponWorldZ + dirZ * forwardDist
  };
}

/**
 * Computes the 3D projectile position along its flight from a 3D weapon/mouth origin to the target.
 */
export function computeWorldProjectilePoint(
  originX: number,
  originY: number,
  originZ: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  progress: number,
  kind: Projectile3DKind,
  arcScale = 1
): WorldPoint3D {
  const p = Math.min(1, Math.max(0, progress));
  const arcBase =
    kind === 'arcane_orb'
      ? 5.0
      : kind === 'dragon_fireball'
        ? 1.4
        : kind === 'ballista_bolt'
          ? 0.9
          : 2.2;
  const arcLift = Math.sin(p * Math.PI) * arcBase * arcScale;
  return {
    x: originX + (targetX - originX) * p,
    y: originY + (targetY - originY) * p + arcLift,
    z: originZ + (targetZ - originZ) * p
  };
}

export function sanitizeDeckIds(
  savedIds: unknown,
  validIds: readonly string[],
  defaultDeck: readonly string[],
  deckSize = 8
): string[] {
  const validSet = new Set(validIds);
  const result: string[] = [];
  if (Array.isArray(savedIds)) {
    for (const rawId of savedIds) {
      const id =
        rawId === 'phoenix'
          ? 'balloon'
          : rawId === 'dragon' || rawId === 'fire_dragon' || rawId === 'ice_dragon'
            ? 'baby_dragon'
            : String(rawId || '');
      if (validSet.has(id) && !result.includes(id)) {
        result.push(id);
        if (result.length >= deckSize) return result;
      }
    }
  }
  const preferredFillOrder = ['skeleton_guard', 'skeleton_rogue', ...defaultDeck];
  for (const id of preferredFillOrder) {
    if (validSet.has(id) && !result.includes(id)) {
      result.push(id);
      if (result.length >= deckSize) return result;
    }
  }
  for (const id of validIds) {
    if (!result.includes(id)) {
      result.push(id);
      if (result.length >= deckSize) return result;
    }
  }
  return result;
}

export interface KayKitClipSelection<T extends { name: string }> {
  idle: T | null;
  walk: T | null;
  attack: T | null;
}

export function selectKayKitClips<T extends { name: string }>(
  clips: T[],
  templateKey: KayKitTemplateKey
): KayKitClipSelection<T> {
  if (!clips.length) {
    return { idle: null, walk: null, attack: null };
  }

  const byExact = (name: string): T | undefined =>
    clips.find((c) => c.name.toLowerCase() === name.toLowerCase());

  const idle =
    byExact('Idle_Combat') ||
    byExact('Idle_A') ||
    byExact('Idle_B') ||
    clips.find((c) => /^idle/i.test(c.name)) ||
    clips[0] ||
    null;

  const preferRun = templateKey === 'skeleton_minion' || templateKey === 'skeleton_rogue';
  const walk = preferRun
    ? byExact('Running_A') ||
      byExact('Walking_A') ||
      clips.find((c) => /^walking_a|^running_a/i.test(c.name)) ||
      idle
    : byExact('Walking_A') ||
      byExact('Running_A') ||
      clips.find((c) => /^walking_a|^running_a/i.test(c.name)) ||
      idle;

  let attack: T | null = null;
  if (templateKey === 'skeleton_rogue') {
    // Search for Ranged/Shoot/Aim clips; if missing, fall back to steady Idle_Combat/Idle_A (never Throw/Interact/Hit/Use_Item)
    attack =
      byExact('1H_Ranged_Shoot') ||
      byExact('2H_Ranged_Shoot') ||
      byExact('1H_Ranged_Aiming') ||
      clips.find((c) => /ranged|shoot|aim/i.test(c.name)) ||
      byExact('Idle_Combat') ||
      byExact('Idle_A') ||
      byExact('Idle_B') ||
      idle ||
      walk;
  } else {
    attack =
      byExact('Throw') ||
      byExact('Use_Item') ||
      byExact('Interact') ||
      byExact('Hit_A') ||
      clips.find((c) => /^(attack|melee|cast|shoot|slash|punch|throw|hit_a)/i.test(c.name)) ||
      walk;
  }

  return { idle, walk, attack };
}

export interface KayKitNormalizationResult {
  scale: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
}

export function computeKayKitNormalization(
  templateKey: KayKitTemplateKey,
  minY: number,
  sizeY: number,
  centerX: number,
  centerZ: number
): KayKitNormalizationResult {
  const safeHeight = Math.max(0.001, sizeY);
  const scaleFactor = getKayKitScaleFactor(templateKey);
  return {
    scale: scaleFactor / safeHeight,
    offsetX: -centerX || 0,
    offsetY: -minY || 0,
    offsetZ: -centerZ || 0
  };
}

export const FREEZE_TINT_HEX = 0x77ddff;
export const POISON_TINT_HEX = 0x44ff55;
export const RAGE_TINT_HEX = 0xd946ef;

export interface SpellTargetCandidate {
  id: number;
  hp: number;
  entityType: string;
  x: number;
  y: number;
  radius: number;
  team: string;
  alive: boolean;
}

/**
 * Selects up to `maxTargets` alive enemy troops, buildings, or towers inside a circular spell area,
 * prioritized strictly by highest current HP descending (Clash Royale Lightning behavior).
 */
export function selectLightningTargets<T extends SpellTargetCandidate>(
  candidates: readonly T[],
  centerX: number,
  centerY: number,
  radius: number,
  enemyTeam: string,
  maxTargets = 3
): T[] {
  const inRange: Array<{ item: T; dist: number }> = [];
  for (const c of candidates) {
    if (!c.alive || c.team !== enemyTeam) continue;
    const dist = Math.hypot(c.x - centerX, c.y - centerY);
    if (dist <= radius + (c.radius || 0)) {
      inRange.push({ item: c, dist });
    }
  }
  inRange.sort((a, b) => {
    if (b.item.hp !== a.item.hp) return b.item.hp - a.item.hp;
    if (Math.abs(a.dist - b.dist) > 1e-4) return a.dist - b.dist;
    return a.item.id - b.item.id;
  });
  return inRange.slice(0, Math.max(0, maxTargets)).map((entry) => entry.item);
}

export interface UnitSpellModifiers {
  moveMult: number;
  attackSpeedMult: number;
  animTimeScaleMult: number;
}

/**
 * Computes effective movement, attack cadence, and AnimationMixer playback multipliers
 * from Freeze (paralyzes completely), Ice Dragon Chill (-50% move & attack speed),
 * Rage (+35% move & attack speed), and Poison (-15% move speed).
 */
export function computeUnitSpellModifiers(flags: {
  frozen?: boolean;
  raged?: boolean;
  poisoned?: boolean;
  chilled?: boolean;
}): UnitSpellModifiers {
  if (flags.frozen) {
    return { moveMult: 0, attackSpeedMult: 0, animTimeScaleMult: 0 };
  }
  const rageMult = flags.raged ? 1.35 : 1.0;
  const poisonSlow = flags.poisoned ? 0.85 : 1.0;
  const chillSlow = flags.chilled ? 0.5 : 1.0;
  return {
    moveMult: rageMult * poisonSlow * chillSlow,
    attackSpeedMult: rageMult * chillSlow,
    animTimeScaleMult: rageMult * chillSlow
  };
}

/**
 * Detects Blender rig helper widget meshes/nodes (Circle_0, *Shape*, or 'material_0')
 * that must be hidden/excluded before computing bounds or rendering dragon_opt.glb.
 */
export function isBlenderWidgetObject(
  objectName: string,
  materialNames: readonly string[] = []
): boolean {
  if (materialNames.some((m) => m.trim().toLowerCase() === 'material_0')) {
    return true;
  }
  const lower = (objectName || '').toLowerCase();
  return /^circle(?:_\d+)?$/.test(lower) || lower.includes('shape');
}

/**
 * Returns true if an AnimationClip track name targets a skeleton/scene root
 * translation (.position) property (e.g. Root_Bone_149.position, Root Bone_149.position,
 * Armature_151.position, Pelvis_140.position, Hips.position), accounting for Three.js
 * PropertyBinding sanitization of spaces and dots.
 */
export function isRootMotionPositionTrack(trackName: string): boolean {
  const lower = (trackName || '').trim().toLowerCase();
  if (!lower.endsWith('.position')) return false;
  const nodePart = lower.slice(0, -'.position'.length);
  const rawNodeSegment = nodePart.split(/[\/|]/).pop() || nodePart;
  const segment = nodePart.split(/[./|]/).pop() || nodePart;
  const normalized = segment.replace(/[^a-z0-9]+/g, ' ').trim();
  return (
    /(?:^|\b)(?:root(?:\s*bone)?|armature|pelvis|hips|master)(?:\b|$)/.test(normalized) ||
    /(?:hips|pelvis|armature|rootbone|master)(?:_\d+|\d+)?$/.test(segment) ||
    /^_?rootjoint(?:_\d+)?$/i.test(segment) ||
    /^rootshjnt(?:_\d+)?$/i.test(segment) ||
    /^trajectoryshjnt(?:_\d+)?$/i.test(segment) ||
    /^bodybone(?:_\d+)?$/i.test(segment) ||
    /^bip001(?:_\d+)?$/i.test(segment) ||
    /^bip001[\s_]*pelvis(?:_\d+)?$/i.test(segment) ||
    /^spine004(?:_\d+)?$/i.test(segment) ||
    /^spine\.004(?:_\d+)?$/i.test(rawNodeSegment) ||
    /^gltf\s*(?:created|scenerootnode)\b/.test(normalized) ||
    /^c2793(?:_\d+)?$/.test(segment) ||
    /^sketchfab\s*model\b/.test(normalized)
  );
}

/**
 * Strips Root / Armature / Pelvis / Hips translation (.position) tracks from an AnimationClip
 * while keeping all .quaternion rotations intact so the dragon stays centered above its team ring.
 */
export function stripRootMotionPositionTracks<T extends { tracks: Array<{ name: string }> }>(
  clip: T,
  cloneFn?: (c: T) => T
): T {
  const target = cloneFn ? cloneFn(clip) : ({ ...clip } as T);
  target.tracks = clip.tracks.filter((tr) => !isRootMotionPositionTrack(tr.name));
  return target;
}

export function isPositionOrScaleTrack(trackName: string): boolean {
  const lower = (trackName || '').trim().toLowerCase();
  return lower.endsWith('.position') || lower.endsWith('.scale');
}

export function isRootMotionPositionOrScaleTrack(trackName: string): boolean {
  const trimmed = (trackName || '').trim();
  const lower = trimmed.toLowerCase();
  if (lower.endsWith('.position')) {
    return isRootMotionPositionTrack(trimmed);
  }
  if (lower.endsWith('.scale')) {
    return isRootMotionPositionTrack(`${trimmed.slice(0, -'.scale'.length)}.position`);
  }
  return false;
}

/**
 * Strips root/trajectory .position and .scale tracks from an AnimationClip while keeping
 * limb positions and all .quaternion rotations intact so units stay grounded and centered.
 */
export function stripRootMotionPositionAndScaleTracks<T extends { tracks: Array<{ name: string }> }>(
  clip: T,
  cloneFn?: (c: T) => T
): T {
  const target = cloneFn ? cloneFn(clip) : ({ ...clip } as T);
  target.tracks = clip.tracks.filter((tr) => !isRootMotionPositionOrScaleTrack(tr.name));
  return target;
}

/**
 * Strips ALL bone .position and .scale tracks from an AnimationClip while keeping
 * .quaternion rotations intact so rigs like Dragón de Hielo never twist or deform.
 */
export function stripAllPositionAndScaleTracks<T extends { tracks: Array<{ name: string }> }>(
  clip: T,
  cloneFn?: (c: T) => T
): T {
  const target = cloneFn ? cloneFn(clip) : ({ ...clip } as T);
  target.tracks = clip.tracks.filter((tr) => !isPositionOrScaleTrack(tr.name));
  return target;
}

/**
 * Strips ALL .position and .scale tracks from every skeleton bone of Coloso de Magma (`golemlava.glb`)
 * plus the container rotation track `10275.quaternion` on `'Idle'` so `'Idle'` and `'Run'` share the same
 * upright ground orientation without lifting or tipping the mesh.
 */
export function stripMagmaColossusClipTracks<T extends { tracks: Array<{ name: string }> }>(
  clip: T,
  cloneFn?: (c: T) => T
): T {
  const target = cloneFn ? cloneFn(clip) : ({ ...clip } as T);
  target.tracks = clip.tracks.filter((tr) => {
    const lower = (tr.name || '').trim().toLowerCase();
    if (lower.endsWith('.position') || lower.endsWith('.scale')) return false;
    if (lower === '10275.quaternion') return false;
    return true;
  });
  return target;
}

export function selectDragonClips<T extends { name: string }>(
  clips: readonly T[]
): { walk: T | null; attack: T | null } {
  const usable = clips.filter((c) => !/poselib/i.test(c.name));
  if (!usable.length) {
    return { walk: null, attack: null };
  }
  // Always discard ground walk/run clips when aerial or action clips are available
  const nonWalkClips = usable.filter((c) => !/\b(walk|run)\b|walk\s*loop/i.test(c.name));
  const aerialPool = nonWalkClips.length ? nonWalkClips : usable;

  const fly =
    aerialPool.find((c) => /fly|flight|glide|hover|wing|flap|soar|\bair\b/i.test(c.name)) ||
    aerialPool.find((c) => /^action\.001$/i.test(c.name.trim())) ||
    aerialPool.find((c) => /^action/i.test(c.name.trim())) ||
    aerialPool[0] ||
    null;

  const attack =
    aerialPool.find((c) => /attack|fire|breath|bite|roar|cast/i.test(c.name)) ||
    aerialPool.find((c) => /^action\.001$/i.test(c.name.trim())) ||
    aerialPool.find((c) => /^action/i.test(c.name.trim())) ||
    fly;

  return { walk: fly, attack };
}

/**
 * Selects only the continuous flight clip from Bebé Dragón (`bbdragon.glb`):
 * - walk/fly & attack: 'Dragons_2000194_2_1' (continuous LoopRepeat; never 'Dragons_2000194_2_6')
 */
export function selectBabyDragonClips<T extends { name: string }>(
  clips: readonly T[]
): { walk: T | null; attack: T | null } {
  const byExact = (name: string): T | null =>
    clips.find((c) => c.name === name) ||
    clips.find((c) => c.name.toLowerCase() === name.toLowerCase()) ||
    null;

  const usable = clips.filter((c) => !/_2_6$/i.test(c.name) && c.name.toLowerCase() !== 'dragons_2000194_2_6');
  const pool = usable.length ? usable : clips;

  const walk =
    byExact('Dragons_2000194_2_1') ||
    pool.find((c) => /_2_1$/i.test(c.name)) ||
    pool[0] ||
    null;

  return { walk, attack: walk };
}

export function computeBabyDragonNormalization(
  minY: number,
  sizeY: number,
  centerX: number,
  centerZ: number
): KayKitNormalizationResult {
  const safeHeight = Math.max(0.001, sizeY);
  return {
    scale: BABY_DRAGON_SCALE_FACTOR / safeHeight,
    offsetX: -centerX || 0,
    offsetY: -minY || 0,
    offsetZ: -centerZ || 0
  };
}

export interface VolcanicTitanClipSelection<T> {
  idle: T | null;
  walk: T | null;
  walkVariation: T | null;
  attack: T | null;
  shield: T | null;
  death: T | null;
}

export function selectVolcanicTitanClips<T extends { name: string }>(
  clips: readonly T[]
): VolcanicTitanClipSelection<T> {
  const byExact = (name: string) =>
    clips.find((c) => c.name === name) ||
    clips.find((c) => c.name.toLowerCase() === name.toLowerCase()) ||
    null;

  const idle = byExact('idle') || clips.find((c) => /^idle/i.test(c.name)) || clips[0] || null;
  const walk = byExact('walk') || clips.find((c) => /^walk$/i.test(c.name)) || idle;
  const walkVariation =
    byExact('walkVariation') ||
    clips.find((c) => /walkvariation/i.test(c.name)) ||
    walk;
  const attack =
    byExact('walkSpellEarthquake') ||
    byExact('spellWalkFireball') ||
    clips.find((c) => /earthquake|fireball|spell/i.test(c.name)) ||
    walk;
  const shield =
    byExact('spellWalkSheild') ||
    byExact('spellWalkShield') ||
    clips.find((c) => /sheild|shield/i.test(c.name)) ||
    idle;
  const death =
    byExact('death') ||
    clips.find((c) => /death|die/i.test(c.name)) ||
    null;

  return { idle, walk, walkVariation, attack, shield, death };
}

export interface SpinyChestnutClipSelection<T> {
  run: T | null;
  idle: T | null;
}

export function selectSpinyChestnutClips<T extends { name: string }>(
  clips: readonly T[]
): SpinyChestnutClipSelection<T> {
  const byExact = (name: string) =>
    clips.find((c) => c.name === name) ||
    clips.find((c) => c.name.toLowerCase() === name.toLowerCase()) ||
    null;

  const run =
    byExact('Armature|Happy') ||
    clips.find((c) => /happy|run|walk/i.test(c.name)) ||
    clips[0] ||
    null;
  const idle =
    byExact('Armature|_BasicPose') ||
    clips.find((c) => /basicpose|idle|pose/i.test(c.name)) ||
    run;

  return { run, idle };
}

export interface MagmaColossusClipSelection<T> {
  idle: T | null;
  run: T | null;
  attack: T | null;
  death: T | null;
}

/**
 * Selects exact clips from Coloso de Magma (`golemlava.glb`):
 * - idle: 'Idle'
 * - run: 'Run'
 * - attack: '10275101Skill'
 * - death: 'Die'
 */
export function selectMagmaColossusClips<T extends { name: string }>(
  clips: readonly T[]
): MagmaColossusClipSelection<T> {
  const byExact = (name: string) =>
    clips.find((c) => c.name === name) ||
    clips.find((c) => c.name.toLowerCase() === name.toLowerCase()) ||
    null;

  const idle = byExact('Idle') || clips.find((c) => /^idle/i.test(c.name)) || clips[0] || null;
  const run = byExact('Run') || clips.find((c) => /^(?:run|walk)/i.test(c.name)) || idle;
  const attack =
    byExact('10275101Skill') ||
    clips.find((c) => /10275101skill|skill|strike|attack/i.test(c.name)) ||
    run;
  const death = byExact('Die') || clips.find((c) => /^die|death/i.test(c.name)) || null;

  return { idle, run, attack, death };
}

export function computeMagmaColossusNormalization(
  minY: number,
  sizeY: number,
  centerX: number,
  centerZ: number
): KayKitNormalizationResult {
  const safeHeight = Math.max(0.001, sizeY);
  return {
    scale: MAGMA_COLOSSUS_SCALE_FACTOR / safeHeight,
    offsetX: -centerX || 0,
    offsetY: -minY || 0,
    offsetZ: -centerZ || 0
  };
}

export function selectBallistaClip<T extends { name: string }>(
  clips: readonly T[]
): T | null {
  return (
    clips.find((c) => c.name === 'SCENE_Ballista_Fire') ||
    clips.find((c) => /ballista|fire|shoot/i.test(c.name)) ||
    clips[0] ||
    null
  );
}

export function computeBallistaNormalization(
  minY: number,
  sizeY: number,
  centerX: number,
  centerZ: number
): KayKitNormalizationResult {
  const safeHeight = Math.max(0.001, sizeY);
  return {
    scale: BALLISTA_SCALE_FACTOR / safeHeight,
    offsetX: -centerX || 0,
    offsetY: -minY || 0,
    offsetZ: -centerZ || 0
  };
}

/**
 * Selects Idle, Walk/Run, and melee Attack clips from Funny Skeletons - Classic (esqueleto.glb),
 * strictly skipping *_RM root-motion variants so the giant skeleton stays centered on its ring.
 */
export function selectClassicSkeletonClips<T extends { name: string }>(
  clips: readonly T[]
): { idle: T | null; walk: T | null; attack: T | null } {
  const inPlace = clips.filter((c) => !/_rm$/i.test(c.name.trim()));
  const pool = inPlace.length ? inPlace : clips;
  if (!pool.length) {
    return { idle: null, walk: null, attack: null };
  }
  const idle =
    pool.find((c) => /^idle$/i.test(c.name.trim())) ||
    pool.find((c) => /^idle/i.test(c.name.trim())) ||
    pool[0] ||
    null;
  const walk =
    pool.find((c) => /^walk$/i.test(c.name.trim())) ||
    pool.find((c) => /^run$/i.test(c.name.trim())) ||
    pool.find((c) => /^(?:walk|run)/i.test(c.name.trim())) ||
    idle;
  const attack =
    pool.find((c) => /^attack_1$/i.test(c.name.trim())) ||
    pool.find((c) => /^attack_2$/i.test(c.name.trim())) ||
    pool.find((c) => /^attack/i.test(c.name.trim())) ||
    walk;
  return { idle, walk, attack };
}

export const RIGIFY_STONE_GOLEM_BONES = {
  thighL: 'DEF-thigh.L_159',
  shinL: 'DEF-shin.L_157',
  thighR: 'DEF-thigh.R_178',
  shinR: 'DEF-shin.R_176',
  shoulderL: 'DEF-shoulder.L_223',
  upperArmL: 'DEF-upper_arm.L_314',
  forearmL: 'DEF-forearm.L_312',
  handL: 'DEF-hand.L_310',
  shoulderR: 'DEF-shoulder.R_328',
  upperArmR: 'DEF-upper_arm.R_419',
  forearmR: 'DEF-forearm.R_417',
  handR: 'DEF-hand.R_415',
  spine001: 'DEF-spine.001_100',
  spine002: 'DEF-spine.002_99',
  neck: 'neck_209',
  head: 'head_203'
} as const;

export function computeStoneGolemStridePulse(walkPhase: number): number {
  return 0.55 + 0.72 * Math.abs(Math.cos(walkPhase));
}

function stripTrailingNumericSuffix(name: string): string {
  return (name || '').trim().replace(/_\d+$/, '');
}

/**
 * Finds a Rigify DEF-* bone by exact name first, or by prefix matching
 * without the trailing numeric GLTF node suffix (e.g. DEF-thigh.L_159 -> DEF-thigh.L).
 */
export function findRigifyBoneByNameOrPrefix<T extends { name: string }>(
  bones: readonly T[],
  targetName: string
): T | null {
  const exact = bones.find((b) => b.name === targetName);
  if (exact) return exact;

  const targetPrefix = stripTrailingNumericSuffix(targetName);
  const byPrefix = bones.find((b) => stripTrailingNumericSuffix(b.name) === targetPrefix);
  if (byPrefix) return byPrefix;

  const targetSanitized = targetPrefix.replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    bones.find(
      (b) => stripTrailingNumericSuffix(b.name).replace(/[^a-zA-Z0-9_-]/g, '') === targetSanitized
    ) || null
  );
}

export interface RoyalKnightClipInput {
  name: string;
  duration: number;
  tracks: ReadonlyArray<{ name: string; values: ArrayLike<number> }>;
}

export interface RoyalKnightClipDiagnostic {
  index: number;
  name: string;
  duration: number;
  leftLegDisp: number;
  rightLegDisp: number;
  legDisp: number;
  swordArmDisp: number;
  totalLimbDisp: number;
  loopError: number;
  role: 'idle' | 'walk' | 'attack' | 'other';
}

function measureQuaternionTrackMotion(values: ArrayLike<number>): {
  stepDisp: number;
  loopDiff: number;
} {
  const count = Math.floor((values?.length || 0) / 4);
  if (count < 2) return { stepDisp: 0, loopDiff: 0 };

  let stepDisp = 0;
  for (let i = 1; i < count; i++) {
    const a = (i - 1) * 4;
    const b = i * 4;
    const dot = Math.min(
      1,
      Math.abs(
        values[a] * values[b] +
          values[a + 1] * values[b + 1] +
          values[a + 2] * values[b + 2] +
          values[a + 3] * values[b + 3]
      )
    );
    stepDisp += 2 * Math.acos(dot);
  }

  const last = (count - 1) * 4;
  const loopDot = Math.min(
    1,
    Math.abs(
      values[0] * values[last] +
        values[1] * values[last + 1] +
        values[2] * values[last + 2] +
        values[3] * values[last + 3]
    )
  );
  return { stepDisp, loopDiff: 2 * Math.acos(loopDot) };
}

/**
 * Classifies the 10 `[Action Stash]*` animations of Caballero Real (`caballero_opt.glb`)
 * by duration, cyclic loop smoothness, leg alternation, and sword-arm travel:
 * - idle: lowest limb displacement (tie-break: shortest duration)
 * - walk: cyclic medium-duration clip (0.7s - 1.45s) with alternating left/right legs
 * - attack: wide sword-arm swing (preferring 1.0s - 2.2s when available, else highest clean sword sweep)
 */
export function selectRoyalKnightClips<T extends RoyalKnightClipInput>(clips: readonly T[]): {
  idle: T | null;
  walk: T | null;
  attack: T | null;
  diagnostics: RoyalKnightClipDiagnostic[];
} {
  if (!clips.length) {
    return { idle: null, walk: null, attack: null, diagnostics: [] };
  }

  const metrics = clips.map((clip, index) => {
    let leftLegDisp = 0;
    let rightLegDisp = 0;
    let swordArmDisp = 0;
    let totalLimbDisp = 0;
    let loopError = 0;

    for (const tr of clip.tracks || []) {
      const lower = (tr.name || '').toLowerCase();
      if (!lower.endsWith('.quaternion')) continue;
      const { stepDisp, loopDiff } = measureQuaternionTrackMotion(tr.values);
      totalLimbDisp += stepDisp;
      if (loopDiff > loopError) loopError = loopDiff;

      if (/(?:^|[./|])(?:l_(?:thigh|calf|foot)|left.*(?:thigh|leg)|thigh\.l)/i.test(lower)) {
        leftLegDisp += stepDisp;
      } else if (/(?:^|[./|])(?:r_(?:thigh|calf|foot)|right.*(?:thigh|leg)|thigh\.r)/i.test(lower)) {
        rightLegDisp += stepDisp;
      }

      if (
        /(?:^|[./|])(?:r_(?:clavicle|upperarm|forearm|hand|weapon)|weapon|sword|blade|(?:upperarm|forearm|hand)\.r)/i.test(
          lower
        )
      ) {
        swordArmDisp += stepDisp;
      }
    }

    const legDisp = leftLegDisp + rightLegDisp;
    const minLeg = Math.min(leftLegDisp, rightLegDisp);
    const maxLeg = Math.max(leftLegDisp, rightLegDisp);
    const legSymmetry = maxLeg > 1e-4 ? minLeg / maxLeg : 0;

    return {
      clip,
      index,
      name: clip.name || `Clip_${index}`,
      duration: Number(clip.duration) || 0,
      leftLegDisp,
      rightLegDisp,
      legDisp,
      legSymmetry,
      swordArmDisp,
      totalLimbDisp,
      loopError
    };
  });

  // 1. Idle: lowest limb displacement (preferring clips with <= 0.08 loopError, shortest duration tie-break)
  const idleSorted = [...metrics].sort((a, b) => {
    const aQuiet = a.totalLimbDisp;
    const bQuiet = b.totalLimbDisp;
    if (Math.abs(aQuiet - bQuiet) > 0.35) return aQuiet - bQuiet;
    return a.duration - b.duration;
  });
  const idleEntry = idleSorted[0] || null;

  // 2. Walk: cyclic medium-duration (0.7s - 1.45s) clip with alternating left & right legs
  const nonIdle = metrics.filter((m) => m !== idleEntry);
  const walkCandidates = nonIdle.filter(
    (m) =>
      m.duration >= 0.68 &&
      m.duration <= 1.48 &&
      m.loopError <= 0.15 &&
      m.leftLegDisp >= 0.2 &&
      m.rightLegDisp >= 0.2 &&
      m.legSymmetry >= 0.45
  );
  const walkPool = walkCandidates.length ? walkCandidates : nonIdle;
  const walkSorted = [...walkPool].sort((a, b) => {
    // Prefer natural marching cadence (~0.9s - 1.45s) with arm swing over stiff-arm cycles or sprints
    const aNatural = a.duration >= 0.9 && a.duration <= 1.45 ? 1 : 0;
    const bNatural = b.duration >= 0.9 && b.duration <= 1.45 ? 1 : 0;
    if (aNatural !== bNatural) return bNatural - aNatural;

    const aHasArmSway = a.swordArmDisp > 0.08 && a.swordArmDisp < 2.0 ? 1 : 0;
    const bHasArmSway = b.swordArmDisp > 0.08 && b.swordArmDisp < 2.0 ? 1 : 0;
    if (aHasArmSway !== bHasArmSway) return bHasArmSway - aHasArmSway;

    const aLoopGood = a.loopError <= 0.05 ? 1 : 0;
    const bLoopGood = b.loopError <= 0.05 ? 1 : 0;
    if (aLoopGood !== bLoopGood) return bLoopGood - aLoopGood;

    return b.legDisp - a.legDisp;
  });
  const walkEntry = walkSorted[0] || idleEntry;

  // 3. Attack: wide sword-arm swing; prefer 1.0s - 2.2s if present, else highest clean-looping sword-arm travel
  const remaining = metrics.filter((m) => m !== idleEntry && m !== walkEntry);
  const attackPoolBase = remaining.length ? remaining : nonIdle.length ? nonIdle : metrics;
  const inWindow = attackPoolBase.filter(
    (m) => m.duration >= 1.0 && m.duration <= 2.2 && m.swordArmDisp >= 1.5
  );
  const wideSword = attackPoolBase.filter((m) => m.swordArmDisp >= 1.5);
  const attackPool = inWindow.length ? inWindow : wideSword.length ? wideSword : attackPoolBase;
  const attackSorted = [...attackPool].sort((a, b) => {
    const aClean = a.loopError <= 0.08 ? 1 : 0;
    const bClean = b.loopError <= 0.08 ? 1 : 0;
    if (aClean !== bClean) return bClean - aClean;
    return b.swordArmDisp - a.swordArmDisp;
  });
  const attackEntry = attackSorted[0] || walkEntry || idleEntry;

  const diagnostics: RoyalKnightClipDiagnostic[] = metrics.map((m) => ({
    index: m.index,
    name: m.name,
    duration: m.duration,
    leftLegDisp: m.leftLegDisp,
    rightLegDisp: m.rightLegDisp,
    legDisp: m.legDisp,
    swordArmDisp: m.swordArmDisp,
    totalLimbDisp: m.totalLimbDisp,
    loopError: m.loopError,
    role:
      m === idleEntry
        ? 'idle'
        : m === walkEntry
          ? 'walk'
          : m === attackEntry
            ? 'attack'
            : 'other'
  }));

  return {
    idle: idleEntry ? idleEntry.clip : null,
    walk: walkEntry ? walkEntry.clip : null,
    attack: attackEntry ? attackEntry.clip : null,
    diagnostics
  };
}




