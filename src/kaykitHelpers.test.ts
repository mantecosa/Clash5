import test from 'node:test';
import assert from 'node:assert/strict';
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
  sanitizeDeckIds,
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
  KAYKIT_SCALE_FACTOR,
  KAYKIT_MINION_SCALE_FACTOR,
  CLASSIC_SKELETON_SCALE_FACTOR,
  STONE_GOLEM_SCALE_FACTOR,
  STONE_GOLEM_STRIDE_MULT,
  computeStoneGolemStridePulse,
  ARCANE_ORB_SCALE_FACTOR,
  ARCANE_IMPACT_BASE_SCALE,
  BABY_DRAGON_SCALE_FACTOR,
  BABY_DRAGON_FLIGHT_Y,
  ROYAL_KNIGHT_SCALE_FACTOR,
  selectRoyalKnightClips,
  VOLCANIC_TITAN_SCALE_FACTOR,
  VOLCANIC_TITAN_FLIGHT_Y,
  selectVolcanicTitanClips,
  SPINY_CHESTNUT_SCALE_FACTOR,
  selectSpinyChestnutClips,
  BALLISTA_SCALE_FACTOR,
  selectBallistaClip,
  computeBallistaNormalization,
  MAGMA_COLOSSUS_SCALE_FACTOR,
  selectMagmaColossusClips,
  computeMagmaColossusNormalization,
  stripMagmaColossusClipTracks
} from './kaykitHelpers';

test('isKayKitModelKind recognizes all 4 KayKit troops and legacy skeletonguard alias', () => {
  assert.equal(isKayKitModelKind('skeletonguard'), true);
  assert.equal(isKayKitModelKind('skeleton_warrior'), true);
  assert.equal(isKayKitModelKind('skeleton_mage'), true);
  assert.equal(isKayKitModelKind('skeleton_rogue'), true);
  assert.equal(isKayKitModelKind('skeleton_minion'), true);
  assert.equal(isKayKitModelKind('fungus'), false);
  assert.equal(isKayKitModelKind('zombie'), false);
  assert.equal(isKayKitModelKind('dragon'), false);
});

test('resolveKayKitTemplateKey maps cardIds and modelKinds cleanly', () => {
  assert.equal(resolveKayKitTemplateKey('skeletonguard'), 'skeleton_warrior');
  assert.equal(resolveKayKitTemplateKey('skeleton_guard'), 'skeleton_warrior');
  assert.equal(resolveKayKitTemplateKey('skeleton_warrior'), 'skeleton_warrior');
  assert.equal(resolveKayKitTemplateKey('skeleton_mage'), 'skeleton_mage');
  assert.equal(resolveKayKitTemplateKey('skeleton_rogue'), 'skeleton_rogue');
  assert.equal(resolveKayKitTemplateKey('skeleton_minion'), 'skeleton_minion');
  assert.equal(resolveKayKitTemplateKey('fungus'), null);
  assert.equal(resolveKayKitTemplateKey('dragon'), null);
});

test('selectKayKitClips prioritizes Ranged/Shoot/Aim clips or Idle_Combat/Idle_A and avoids Throw/Interact/Hit/Use_Item for rogue', () => {
  const baseClips = [
    { name: 'Jump_Idle' },
    { name: 'Running_B' },
    { name: 'Walking_A' },
    { name: 'Running_A' },
    { name: 'Idle_A' },
    { name: 'Use_Item' },
    { name: 'Interact' },
    { name: 'Hit_A' },
    { name: 'Throw' }
  ];

  const warrior = selectKayKitClips(baseClips, 'skeleton_warrior');
  assert.equal(warrior.walk?.name, 'Walking_A');
  assert.equal(warrior.idle?.name, 'Idle_A');
  assert.equal(warrior.attack?.name, 'Throw');

  const mage = selectKayKitClips(baseClips, 'skeleton_mage');
  assert.equal(mage.walk?.name, 'Walking_A');
  assert.equal(mage.attack?.name, 'Throw');

  // Without ranged clips, rogue must fall back to upright Idle_A instead of head-bowing Throw/Interact/Hit/Use_Item
  const rogueFallback = selectKayKitClips(baseClips, 'skeleton_rogue');
  assert.equal(rogueFallback.walk?.name, 'Running_A');
  assert.equal(rogueFallback.attack?.name, 'Idle_A');
  assert.equal(isDedicatedRangedClip(rogueFallback.attack?.name), false);

  // If Idle_Combat exists without Ranged/Shoot/Aim, rogue prefers Idle_Combat
  const combatIdleClips = [...baseClips, { name: 'Idle_Combat' }];
  assert.equal(selectKayKitClips(combatIdleClips, 'skeleton_rogue').attack?.name, 'Idle_Combat');

  // With combat ranged clips loaded, rogue picks 1H_Ranged_Shoot -> 2H_Ranged_Shoot -> 1H_Ranged_Aiming
  const rangedClips = [...baseClips, { name: '1H_Ranged_Aiming' }, { name: '1H_Ranged_Shoot' }];
  const rogueShoot = selectKayKitClips(rangedClips, 'skeleton_rogue');
  assert.equal(rogueShoot.attack?.name, '1H_Ranged_Shoot');
  assert.equal(isDedicatedRangedClip(rogueShoot.attack?.name), true);

  const aimingOnly = [...baseClips, { name: '1H_Ranged_Aiming' }];
  assert.equal(selectKayKitClips(aimingOnly, 'skeleton_rogue').attack?.name, '1H_Ranged_Aiming');

  const minion = selectKayKitClips(baseClips, 'skeleton_minion');
  assert.equal(minion.walk?.name, 'Running_A');
});

test('computeKayKitNormalization grounds feet at y=0 and scales minions to ~70% of guard', () => {
  const warriorNorm = computeKayKitNormalization('skeleton_warrior', -0.05, 2.0, 0.1, -0.2);
  assert.ok(Math.abs(warriorNorm.scale - KAYKIT_SCALE_FACTOR / 2.0) < 1e-6);
  assert.ok(Math.abs(warriorNorm.offsetY - 0.05) < 1e-6);

  const minionNorm = computeKayKitNormalization('skeleton_minion', 0, 2.0, 0, 0);
  assert.ok(Math.abs(minionNorm.scale - KAYKIT_MINION_SCALE_FACTOR / 2.0) < 1e-6);
  const ratio = minionNorm.scale / warriorNorm.scale;
  assert.ok(ratio >= 0.65 && ratio <= 0.75, `expected ~0.70 ratio, got ${ratio}`);
});

test('computeKayKitWalkTimeScale slows walk cycle cleanly for tactical march speeds', () => {
  const guardTs = computeKayKitWalkTimeScale('skeleton_warrior', 36);
  const minionTs = computeKayKitWalkTimeScale('skeleton_minion', 48);
  assert.ok(guardTs >= 0.76 && guardTs <= 1.05);
  assert.ok(minionTs >= 0.80 && minionTs <= 1.12);
});

test('arcane orb scale is 30% smaller and flight pose elevates smoothly mid-flight', () => {
  assert.ok(Math.abs(ARCANE_ORB_SCALE_FACTOR - 0.014 * 0.7) < 1e-6);
  assert.ok(Math.abs(ARCANE_IMPACT_BASE_SCALE - 24 * 0.7) < 1e-6);

  const start = computeArcaneOrbFlightPose(100, 300, 100, 200, 0, false);
  const mid = computeArcaneOrbFlightPose(100, 300, 100, 200, 0.5, false);
  const end = computeArcaneOrbFlightPose(100, 300, 100, 200, 1, false);
  assert.equal(start.y, 300);
  assert.equal(end.y, 200);
  assert.ok(mid.heightPx > start.heightPx && mid.heightPx > end.heightPx);
});

test('computeCrossbowBoltFlightPose aims fast along trajectory', () => {
  const boltMid = computeCrossbowBoltFlightPose(100, 400, 140, 300, 0.5, false);
  assert.equal(boltMid.x, 120);
  assert.equal(boltMid.y, 350);
  assert.ok(boltMid.heightPx > 11);
  assert.ok(Math.abs(boltMid.yawRad - Math.atan2(40, -100)) < 1e-6);
});

test('computeWeaponSpawnOrigin and computeWorldProjectilePoint anchor bolts, arcane orbs, and baby dragon fireballs', () => {
  const charH = 24;
  const boltOrigin = computeWeaponSpawnOrigin(100, 10, 400, 100, 280, charH, 'crossbow_bolt');
  assert.ok(Math.abs(boltOrigin.x - 100) < 1e-6);
  assert.ok(Math.abs(boltOrigin.z - (400 - 0.45 * charH)) < 1e-6);
  assert.equal(boltOrigin.y, 10);

  const orbOrigin = computeWeaponSpawnOrigin(100, 10, 400, 100, 280, charH, 'arcane_orb');
  assert.ok(Math.abs(orbOrigin.z - (400 - 0.35 * charH)) < 1e-6);
  assert.ok(Math.abs(orbOrigin.y - (10 + 0.55 * charH)) < 1e-6);

  const fireOrigin = computeWeaponSpawnOrigin(100, 56, 400, 100, 280, charH, 'dragon_fireball');
  assert.ok(Math.abs(fireOrigin.z - (400 - 0.26 * charH)) < 1e-6);
  assert.equal(fireOrigin.y, 56);

  const orbStart = computeWorldProjectilePoint(orbOrigin.x, orbOrigin.y, orbOrigin.z, 100, 11, 280, 0, 'arcane_orb');
  assert.deepEqual(orbStart, orbOrigin);
  const fireEnd = computeWorldProjectilePoint(fireOrigin.x, fireOrigin.y, fireOrigin.z, 100, 11, 280, 1, 'dragon_fireball');
  assert.ok(Math.abs(fireEnd.x - 100) < 1e-6 && Math.abs(fireEnd.y - 11) < 1e-6 && Math.abs(fireEnd.z - 280) < 1e-6);
});

test('sanitizeDeckIds migrates fire_dragon/ice_dragon/dragon to baby_dragon once and fills freed slot with Guardia/Ballestero', () => {
  const validIds = [
    'skeletons',
    'zombie',
    'stone_golem',
    'balloon',
    'fireball',
    'zap',
    'freeze',
    'rage',
    'poison',
    'lightning',
    'barrel',
    'sade',
    'baby_dragon',
    'skeleton_guard',
    'skeleton_mage',
    'skeleton_rogue',
    'skeleton_minion'
  ];
  const defaultDeck = [
    'skeleton_guard',
    'skeleton_mage',
    'skeleton_rogue',
    'skeleton_minion',
    'sade',
    'skeletons',
    'fireball',
    'zap'
  ];

  // Both fire_dragon and ice_dragon in one deck -> single baby_dragon + skeleton_guard fills freed slot
  const repairedBoth = sanitizeDeckIds(
    ['fire_dragon', 'ice_dragon', 'skeleton_mage', 'freeze', 'rage', 'poison', 'lightning', 'zap'],
    validIds,
    defaultDeck
  );
  assert.equal(repairedBoth.length, 8);
  assert.equal(repairedBoth.filter((id) => id === 'baby_dragon').length, 1);
  assert.equal(repairedBoth.includes('fire_dragon'), false);
  assert.equal(repairedBoth.includes('ice_dragon'), false);
  assert.equal(repairedBoth.includes('skeleton_guard'), true);

  // Legacy dragon + discarded cards -> replaced cleanly without duplicates
  const repairedLegacy = sanitizeDeckIds(
    ['golem', 'golem3d', 'dragon', 'skeleton_guard', 'knight', 'wolf', 'freeze', 'rage', 'poison', 'lightning'],
    validIds,
    defaultDeck
  );
  assert.equal(repairedLegacy.length, 8);
  assert.equal(repairedLegacy.includes('dragon'), false);
  assert.equal(repairedLegacy.includes('baby_dragon'), true);
  assert.equal(repairedLegacy.includes('skeleton_rogue'), true);
  for (const dropped of ['golem', 'golem3d', 'knight', 'wolf', 'fire_dragon', 'ice_dragon']) {
    assert.equal(repairedLegacy.includes(dropped), false);
  }
});

test('selectLightningTargets picks up to 3 highest-HP alive enemies inside 90px radius', () => {
  const candidates = [
    { id: 1, hp: 60, entityType: 'troop', x: 180, y: 200, radius: 6, team: 'red', alive: true },
    { id: 2, hp: 1400, entityType: 'tower', x: 200, y: 180, radius: 22, team: 'red', alive: true },
    { id: 3, hp: 880, entityType: 'troop', x: 165, y: 210, radius: 10.5, team: 'red', alive: true },
    { id: 4, hp: 620, entityType: 'troop', x: 190, y: 225, radius: 9.5, team: 'red', alive: true },
    { id: 5, hp: 2000, entityType: 'tower', x: 180, y: 200, radius: 22, team: 'blue', alive: true },
    { id: 6, hp: 1800, entityType: 'troop', x: 180, y: 200, radius: 10, team: 'red', alive: false },
    { id: 7, hp: 1500, entityType: 'troop', x: 320, y: 200, radius: 10, team: 'red', alive: true }
  ];
  const struck = selectLightningTargets(candidates, 180, 200, 90, 'red', 3);
  assert.deepEqual(
    struck.map((t) => t.id),
    [2, 3, 4]
  );
});

test('computeUnitSpellModifiers handles Freeze paralysis, Rage +35%, and Poison -15% accurately', () => {
  assert.deepEqual(computeUnitSpellModifiers({}), {
    moveMult: 1,
    attackSpeedMult: 1,
    animTimeScaleMult: 1
  });
  assert.deepEqual(computeUnitSpellModifiers({ frozen: true, raged: true }), {
    moveMult: 0,
    attackSpeedMult: 0,
    animTimeScaleMult: 0
  });
  const rage = computeUnitSpellModifiers({ raged: true });
  assert.ok(Math.abs(rage.moveMult - 1.35) < 1e-6);
  assert.ok(Math.abs(rage.attackSpeedMult - 1.35) < 1e-6);
  assert.ok(Math.abs(rage.animTimeScaleMult - 1.35) < 1e-6);

  const poison = computeUnitSpellModifiers({ poisoned: true });
  assert.ok(Math.abs(poison.moveMult - 0.85) < 1e-6);
  assert.equal(poison.attackSpeedMult, 1);

  const both = computeUnitSpellModifiers({ raged: true, poisoned: true });
  assert.ok(Math.abs(both.moveMult - 1.35 * 0.85) < 1e-6);
  assert.ok(Math.abs(both.attackSpeedMult - 1.35) < 1e-6);

  const chilled = computeUnitSpellModifiers({ chilled: true });
  assert.ok(Math.abs(chilled.moveMult - 0.5) < 1e-6);
  assert.ok(Math.abs(chilled.attackSpeedMult - 0.5) < 1e-6);
  assert.ok(Math.abs(chilled.animTimeScaleMult - 0.5) < 1e-6);
});

test('Bebé Dragón helpers strip all .position/.scale tracks, use only Dragons_2000194_2_1, and scale swarm at y=0.22', () => {
  assert.equal(isBlenderWidgetObject('Object_0', ['material_0']), true);
  assert.equal(isBlenderWidgetObject('Circle_0', ['Main_Material_.001']), true);
  assert.equal(isBlenderWidgetObject('WingShape_L', []), true);
  assert.equal(isBlenderWidgetObject('Object_36', ['Main_Material_.001']), false);
  assert.equal(isBlenderWidgetObject('Object_37', ['Eye.001']), false);

  const rawClip = {
    name: 'Dragons_2000194_2_1',
    tracks: [
      { name: '_rootJoint_01.position' },
      { name: 'Bip001_00.position' },
      { name: 'Bone006_045.position' },
      { name: 'Bone006_045.scale' },
      { name: 'Bip001_00.quaternion' },
      { name: 'Bip001 Head_019.quaternion' },
      { name: 'Bone018_020.quaternion' }
    ]
  };
  const stripped = stripAllPositionAndScaleTracks(rawClip);
  assert.deepEqual(
    stripped.tracks.map((t) => t.name),
    ['Bip001_00.quaternion', 'Bip001 Head_019.quaternion', 'Bone018_020.quaternion']
  );

  const babyClips = selectBabyDragonClips([
    { name: 'Dragons_2000194_2_10' },
    { name: 'Dragons_2000194_2_6' },
    { name: 'Dragons_2000194_2_1' }
  ]);
  assert.equal(babyClips.walk?.name, 'Dragons_2000194_2_1');
  assert.equal(babyClips.attack?.name, 'Dragons_2000194_2_1');

  const norm = computeBabyDragonNormalization(-0.25, 1.29, 0.02, -0.04);
  assert.ok(Math.abs(norm.scale - BABY_DRAGON_SCALE_FACTOR / 1.29) < 1e-6);
  assert.ok(Math.abs(norm.offsetY - 0.25) < 1e-6);
  assert.ok(Math.abs(norm.offsetX + 0.02) < 1e-6);
  assert.ok(Math.abs(norm.offsetZ - 0.04) < 1e-6);
  assert.ok(Math.abs(BABY_DRAGON_SCALE_FACTOR - KAYKIT_SCALE_FACTOR * 1.1 * 0.55) < 1e-6);
  assert.equal(BABY_DRAGON_FLIGHT_Y, 0.22);
});

test('Classic Skeleton Giant Tank helpers select Idle/Walk/Attack_1 without *_RM and scale 1.5x Guard/Crossbowman', () => {
  assert.ok(Math.abs(CLASSIC_SKELETON_SCALE_FACTOR - KAYKIT_SCALE_FACTOR * 1.5) < 1e-6);
  assert.equal(isKayKitModelKind('classic_skeleton'), false);

  const clips = selectClassicSkeletonClips([
    { name: 'Run_RM' },
    { name: 'Walk_RM' },
    { name: 'Idle' },
    { name: 'Walk' },
    { name: 'Run' },
    { name: 'Attack_1' },
    { name: 'Attack_2' }
  ]);
  assert.equal(clips.idle?.name, 'Idle');
  assert.equal(clips.walk?.name, 'Walk');
  assert.equal(clips.attack?.name, 'Attack_1');

  const stripped = stripRootMotionPositionTracks({
    name: 'Walk',
    tracks: [
      { name: 'Root.position' },
      { name: 'Hips.position' },
      { name: 'Hips.quaternion' },
      { name: 'UpperArm_L.quaternion' }
    ]
  });
  assert.deepEqual(
    stripped.tracks.map((t) => t.name),
    ['Hips.quaternion', 'UpperArm_L.quaternion']
  );
});

test('Stone Golem helpers match all 12 Rigify DEF-* bones (incl. hands) by exact name or prefix and scale 1.45x Guard', () => {
  assert.ok(Math.abs(STONE_GOLEM_SCALE_FACTOR - KAYKIT_SCALE_FACTOR * 1.45) < 1e-6);
  assert.equal(isKayKitModelKind('stone_golem'), false);
  assert.ok(STONE_GOLEM_STRIDE_MULT > 0.15 && STONE_GOLEM_STRIDE_MULT < 0.35);
  assert.ok(computeStoneGolemStridePulse(0) > computeStoneGolemStridePulse(Math.PI / 2));

  const exactBones = Object.values(RIGIFY_STONE_GOLEM_BONES).map((name) => ({ name }));
  for (const target of Object.values(RIGIFY_STONE_GOLEM_BONES)) {
    const found = findRigifyBoneByNameOrPrefix(exactBones, target);
    assert.equal(found?.name, target);
  }

  const renumberedBones = [
    { name: 'DEF-thigh.L_999' },
    { name: 'DEF-shin.L_998' },
    { name: 'DEF-thigh.R_997' },
    { name: 'DEF-shin.R_996' },
    { name: 'DEF-upper_arm.L_995' },
    { name: 'DEF-forearm.L_994' },
    { name: 'DEF-hand.L_993' },
    { name: 'DEF-upper_arm.R_992' },
    { name: 'DEF-forearm.R_991' },
    { name: 'DEF-hand.R_990' },
    { name: 'DEF-spine.001_989' },
    { name: 'DEF-spine.002_988' }
  ];
  assert.equal(findRigifyBoneByNameOrPrefix(renumberedBones, RIGIFY_STONE_GOLEM_BONES.thighL)?.name, 'DEF-thigh.L_999');
  assert.equal(findRigifyBoneByNameOrPrefix(renumberedBones, RIGIFY_STONE_GOLEM_BONES.handL)?.name, 'DEF-hand.L_993');
  assert.equal(findRigifyBoneByNameOrPrefix(renumberedBones, RIGIFY_STONE_GOLEM_BONES.handR)?.name, 'DEF-hand.R_990');
  assert.equal(findRigifyBoneByNameOrPrefix(renumberedBones, RIGIFY_STONE_GOLEM_BONES.spine001)?.name, 'DEF-spine.001_989');
  assert.equal(findRigifyBoneByNameOrPrefix(renumberedBones, RIGIFY_STONE_GOLEM_BONES.forearmR)?.name, 'DEF-forearm.R_991');
});

test('Royal Knight helpers strip root/pelvis/master/c2793 .position tracks and classify Idle/Walk/Attack clips', () => {
  assert.ok(ROYAL_KNIGHT_SCALE_FACTOR > KAYKIT_SCALE_FACTOR && ROYAL_KNIGHT_SCALE_FACTOR < CLASSIC_SKELETON_SCALE_FACTOR);
  assert.equal(isKayKitModelKind('royal_knight'), false);

  const stripped = stripRootMotionPositionTracks({
    name: '[Action Stash].003',
    tracks: [
      { name: 'c2793_144.position' },
      { name: 'Master_131.position' },
      { name: 'Pelvis_37.position' },
      { name: 'GLTF_created_0_rootJoint.position' },
      { name: 'L_Thigh_15.quaternion' },
      { name: 'R_UpperArm_102.quaternion' }
    ]
  });
  assert.deepEqual(
    stripped.tracks.map((t) => t.name),
    ['L_Thigh_15.quaternion', 'R_UpperArm_102.quaternion']
  );

  // Build synthetic quaternion track helper: rotates smoothly between 0 and maxAngle rad then optionally returns to 0
  const makeQuatTrack = (name: string, maxAngle: number, loop = true) => {
    const angles = loop ? [0, maxAngle * 0.5, maxAngle, maxAngle * 0.5, 0] : [0, maxAngle * 0.5, maxAngle];
    const values: number[] = [];
    for (const a of angles) {
      values.push(Math.sin(a * 0.5), 0, 0, Math.cos(a * 0.5));
    }
    return { name, values };
  };

  // Standard 1.0s-2.2s attack window + cyclic 1.1s walk + minimal idle
  const standardClips = [
    {
      name: '[Action Stash]',
      duration: 2.6,
      tracks: [makeQuatTrack('Pelvis_37.quaternion', 0.04), makeQuatTrack('R_UpperArm_102.quaternion', 0.05)]
    },
    {
      name: '[Action Stash].008',
      duration: 1.2,
      tracks: [
        makeQuatTrack('L_Thigh_15.quaternion', 0.6),
        makeQuatTrack('R_Thigh_27.quaternion', 0.58),
        makeQuatTrack('R_UpperArm_102.quaternion', 0.35)
      ]
    },
    {
      name: '[Action Stash].005',
      duration: 1.65,
      tracks: [
        makeQuatTrack('L_Thigh_15.quaternion', 0.3),
        makeQuatTrack('R_Thigh_27.quaternion', 0.4),
        makeQuatTrack('R_UpperArm_102.quaternion', 2.2),
        makeQuatTrack('R_Forearm_99.quaternion', 1.5)
      ]
    }
  ];
  const resStandard = selectRoyalKnightClips(standardClips);
  assert.equal(resStandard.idle?.name, '[Action Stash]');
  assert.equal(resStandard.walk?.name, '[Action Stash].008');
  assert.equal(resStandard.attack?.name, '[Action Stash].005');

  // Longer >2.2s sword slash fallback (as in caballero_opt.glb) still picks clean-looping wide sword swing over broken loop
  const fallbackClips = [
    ...standardClips.slice(0, 2),
    {
      name: '[Action Stash].004',
      duration: 4.5,
      tracks: [makeQuatTrack('R_UpperArm_102.quaternion', 3.0, false)]
    },
    {
      name: '[Action Stash].005',
      duration: 3.67,
      tracks: [makeQuatTrack('R_UpperArm_102.quaternion', 2.8, true)]
    }
  ];
  const resFallback = selectRoyalKnightClips(fallbackClips);
  assert.equal(resFallback.attack?.name, '[Action Stash].005');
  assert.equal(resFallback.diagnostics.length, 4);
});

test('Volcanic Titan helpers strip ROOTSHJnt/TrajectorySHJnt .position & .scale tracks and map exact clips', () => {
  assert.ok(Math.abs(VOLCANIC_TITAN_SCALE_FACTOR - KAYKIT_SCALE_FACTOR * 1.75) < 1e-6);
  assert.equal(VOLCANIC_TITAN_FLIGHT_Y, 0.15);

  const stripped = stripRootMotionPositionAndScaleTracks({
    name: 'walk',
    tracks: [
      { name: 'ROOTSHJnt_03.position' },
      { name: 'ROOTSHJnt_03.scale' },
      { name: 'TrajectorySHJnt_02.position' },
      { name: 'TrajectorySHJnt_02.scale' },
      { name: 'SpineSHJnt_04.position' },
      { name: 'SpineSHJnt_04.quaternion' }
    ]
  });
  assert.deepEqual(
    stripped.tracks.map((t) => t.name),
    ['SpineSHJnt_04.position', 'SpineSHJnt_04.quaternion']
  );

  const clips = selectVolcanicTitanClips([
    { name: 'idle' },
    { name: 'walk' },
    { name: 'walkVariation' },
    { name: 'walkSpellEarthquake' },
    { name: 'spellWalkSheild' },
    { name: 'death' },
    { name: 'spellWalkFireball' },
    { name: 'spellIdleWindup' }
  ]);
  assert.equal(clips.idle?.name, 'idle');
  assert.equal(clips.walk?.name, 'walk');
  assert.equal(clips.walkVariation?.name, 'walkVariation');
  assert.equal(clips.attack?.name, 'walkSpellEarthquake');
  assert.equal(clips.shield?.name, 'spellWalkSheild');
  assert.equal(clips.death?.name, 'death');
});

test('Spiny Chestnut helpers scale 0.65x Ballestero, strip BodyBone/Armature .position, and map exact clips', () => {
  assert.ok(Math.abs(SPINY_CHESTNUT_SCALE_FACTOR - KAYKIT_SCALE_FACTOR * 0.65) < 1e-6);

  const stripped = stripRootMotionPositionTracks({
    name: 'Armature|Happy',
    tracks: [
      { name: 'Armature.position' },
      { name: 'BodyBone_01.position' },
      { name: 'HeadBone_026.position' },
      { name: 'BodyBone_01.quaternion' }
    ]
  });
  assert.deepEqual(
    stripped.tracks.map((t) => t.name),
    ['HeadBone_026.position', 'BodyBone_01.quaternion']
  );

  const clips = selectSpinyChestnutClips([
    { name: 'Armature|Happy' },
    { name: 'Armature|_BasicPose' }
  ]);
  assert.equal(clips.run?.name, 'Armature|Happy');
  assert.equal(clips.idle?.name, 'Armature|_BasicPose');
});

test('Ballesta helpers select SCENE_Ballista_Fire, ground base at y=0, and anchor ballista_bolt rail origin', () => {
  const clip = selectBallistaClip([{ name: 'Other' }, { name: 'SCENE_Ballista_Fire' }]);
  assert.equal(clip?.name, 'SCENE_Ballista_Fire');

  const norm = computeBallistaNormalization(-0.02, 1.56, 0.05, -0.1);
  assert.ok(Math.abs(norm.scale - BALLISTA_SCALE_FACTOR / 1.56) < 1e-6);
  assert.ok(Math.abs(norm.offsetY - 0.02) < 1e-6);

  const origin = computeWeaponSpawnOrigin(100, 14, 400, 100, 320, 24, 'ballista_bolt');
  assert.ok(Math.abs(origin.z - (400 - 0.28 * 24)) < 1e-6);
  assert.equal(origin.y, 14);

  const flightEnd = computeWorldProjectilePoint(origin.x, origin.y, origin.z, 100, 10, 320, 1, 'ballista_bolt');
  assert.ok(Math.abs(flightEnd.x - 100) < 1e-6 && Math.abs(flightEnd.y - 10) < 1e-6 && Math.abs(flightEnd.z - 320) < 1e-6);
});

test('Magma Colossus helpers scale 1.65x Guard, strip ALL skeleton .position/.scale tracks + 10275.quaternion, ground feet at y=0, and select Idle/Run/10275101Skill/Die', () => {
  assert.ok(Math.abs(MAGMA_COLOSSUS_SCALE_FACTOR - KAYKIT_SCALE_FACTOR * 1.65) < 1e-6);

  const strippedRun = stripMagmaColossusClipTracks({
    name: 'Run',
    tracks: [
      { name: 'Bip001_01.position' },
      { name: 'Bip001_01.scale' },
      { name: 'Bip001 Spine_03.position' },
      { name: 'Bip001 L Foot_035.position' },
      { name: 'Bip001 L Foot_035.scale' },
      { name: 'Dummy001_029.position' },
      { name: 'Dummy001_029.scale' },
      { name: 'Bip001 Spine_03.quaternion' },
      { name: 'Bip001 L Foot_035.quaternion' }
    ]
  });
  assert.deepEqual(
    strippedRun.tracks.map((t) => t.name),
    ['Bip001 Spine_03.quaternion', 'Bip001 L Foot_035.quaternion']
  );

  const strippedIdle = stripMagmaColossusClipTracks({
    name: 'Idle',
    tracks: [
      { name: '10275.quaternion' },
      { name: 'Bip001_01.position' },
      { name: 'Bip001_01.quaternion' },
      { name: 'Bip001 Head_030.position' },
      { name: 'Bip001 Head_030.quaternion' }
    ]
  });
  assert.deepEqual(
    strippedIdle.tracks.map((t) => t.name),
    ['Bip001_01.quaternion', 'Bip001 Head_030.quaternion']
  );

  const clips = selectMagmaColossusClips([
    { name: '10275101Skill' },
    { name: 'Run' },
    { name: 'Die' },
    { name: 'Break' },
    { name: 'Idle' },
    { name: 'Strike' }
  ]);
  assert.equal(clips.idle?.name, 'Idle');
  assert.equal(clips.run?.name, 'Run');
  assert.equal(clips.attack?.name, '10275101Skill');
  assert.equal(clips.death?.name, 'Die');

  const norm = computeMagmaColossusNormalization(-0.056, 3.659, 0.01, 0.21);
  assert.ok(Math.abs(norm.scale - MAGMA_COLOSSUS_SCALE_FACTOR / 3.659) < 1e-6);
  assert.ok(Math.abs(norm.offsetY - 0.056) < 1e-6);
  assert.ok(Math.abs(norm.offsetX + 0.01) < 1e-6);
  assert.ok(Math.abs(norm.offsetZ + 0.21) < 1e-6);
});
