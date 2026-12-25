// Engine types. The state is plain JSON [ARCH-3]: numbers, strings, booleans, null, arrays and plain objects only.
export interface Vec2 { x: number; z: number }
export interface Vec3 { x: number; y: number; z: number }

export type ZoneId = 'head' | 'torso' | 'leadArm' | 'offArm' | 'legs'
/** The step ring of ZONE-2, without the "none" slot. */
export const ZONES: readonly ZoneId[] = ['head', 'torso', 'leadArm', 'offArm', 'legs']
export const ZONE_LABEL: Record<ZoneId, string> = { head: 'Head', torso: 'Torso', leadArm: 'Lead arm', offArm: 'Off arm', legs: 'Legs' }

export type DamageType = 'blunt' | 'slash' | 'pierce'
export const DAMAGE_TYPES: readonly DamageType[] = ['blunt', 'slash', 'pierce']
export type Arc = 'overhead' | 'sweep' | 'thrust' | 'horizontal'

export interface Tuning {
  sim: { hz: number; courseSec: number; duelSec: number; sliceSec: number }
  player: { radius: number; hpMax: number; capacity: number }
  move: { deadzone: number; walkStick: number; walkSpeed: number; runSpeed: number; sprintSpeed: number; lockSpeed: number; accel: number; decel: number; turnRate: number }
  sprint: { holdSec: number }
  stamina: { max: number; regenDelaySec: number; regenPerSec: number; sprintPerSec: number }
  load: { lightBelow: number; heavyFrom: number; overFrom: number; rollDist: number[]; rollSec: number[]; rollIframeSec: number[]; regenScale: number[] }
  dodge: { rollCost: number; backstepCost: number; bufferSec: number; iframeStartSec: number; backstepDist: number; backstepSec: number; backstepIframeSec: number }
  lock: { range: number; breakRange: number; coneDeg: number; distWeight: number; losGraceSec: number; eyeHeight: number }
  dummy: { radius: number; headY: number; torsoY: number; armY: number; armX: number; legsY: number; resetSec: number }
  muster: { radius: number; restSec: number }
  camera: { distance: number; minDistance: number; hideBelow: number; pivotHeight: number; shoulder: number; pitchMin: number; pitchMax: number }
  plate: { crackAt: number; crackedAbsorb: number; crackedPoise: number; critIntegrity: number; dropDist: number }
  dtype: { bluntPlate: number; bluntHardnessIgnore: number; bluntFlesh: number; slashPlate: number; slashFlesh: number; pierceBypass: number; piercePlate: number; pierceFlesh: number; pierceCounter: number }
  exposed: { headCrit: number; torsoPoise: number; leadArmCost: number; offArmStability: number; offArmParry: number; legsIframe: number; legsSpeed: number; legsStumbleSec: number; fumbleSec: number }
  poise: { base: number; resetSec: number; staggerSec: number }
  stance: { resetSec: number; flooredSec: number; exposedMult: number }
  guard: { arcDeg: number; moveSpeed: number; regenScale: number; breakSec: number; counterWindowSec: number }
  parry: { startSec: number; recoverSec: number; cost: number; stunSec: number }
  crit: { reach: number; frontDeg: number; backArcDeg: number; mult: number }
  attack: { bufferSec: number; zoneAimSlow: number; chargeSec: number; chargeMult: number; turnRate: number }
  stim: { count: number; heal: number; useSec: number; healAtSec: number }
  death: { fadeSec: number }
  door: { reach: number }
  salvage: { reach: number; fitSec: number; fitIntegrity: number; finesseFit: number }
  weld: { count: number; useSec: number; atSec: number; restore: number }
  ai: { maxAttackers: number }
  shot: { radius: number; height: number; rangeSec: number }
  tally: { tagReach: number }
  level: { costBase: number; costGrowth: number; base: number; cap: number; vigorHp: number; windStamina: number; windRegen: number; frameCapacity: number; framePoise: number; gritFlesh: number; instinctCrit: number; scale: number; grades: Record<string, number> }
  upgrade: { weaponTally: number; weaponMult: number; plateMult: number; reforgeTally: number; maxTier: number; wreckedMult: number }
  boss: { orderSec: number; engageBelow: number; rageAt: number; rageThink: number; enterDepth: number; wallAttackers: number; stepDownSec: number }
}
export type TuningOverride = { [G in keyof Tuning]?: Partial<Tuning[G]> }

// ---- gear (src/data/gear.json) and enemies (src/data/enemies.json)
export interface MoveDef {
  arc: Arc
  windupSec: number
  activeSec: number
  recoverSec: number
  /** seconds into the recovery after which a dodge or the next attack may cut it short */
  cancelSec: number
  stamina: number
  /** multiplies the weapon's damage */
  mult: number
  poise: number
  stance: number
  /** stamina taken from a defender who blocks it, before Guard Stability */
  guardStamina: number
  reach: number
  arcDeg: number
  /** metres travelled forward during the wind-up and the strike */
  lunge: number
  parryable: boolean
  /** the attacker's poise is multiplied by this while the strike is active (1 = none) */
  hyper: number
}
export interface WeaponDef { name: string; cls: string; damage: Partial<Record<DamageType, number>>; crit: number; weight: number; light: string[]; heavy: string; counter: string; critMove: string; /** attribute scaling, a grade from E to S each [LVL-4] */ scale?: Partial<Record<AttrId, string>>; /** a two-handed weapon guards and parries with itself, and the shield rides on the back */ guard?: ShieldDef }
export interface ShieldDef { name: string; absorb: Record<DamageType, number>; stability: number; parryWindowSec: number; weight: number }
export interface PlateDef { name: string; zone: ZoneId; integrity: number; absorb: Record<DamageType, number>; hardness: number; weight: number; poise: number; /** a plate no person can wear (a hound's skull plate) */ unwearable?: boolean; /** the part it is drawn with, and a paint tint */ part?: string; tint?: string }
export interface KitDef { weapons: string[]; shield: string | null; plates: Partial<Record<ZoneId, string>> }
export interface Gear { moves: Record<string, MoveDef>; weapons: Record<string, WeaponDef>; shields: Record<string, ShieldDef>; plates: Record<string, PlateDef>; kits: Record<string, KitDef> }
export type EnemyKind = string
export type AttrId = 'vigor' | 'wind' | 'frame' | 'might' | 'finesse' | 'circuit' | 'grit' | 'instinct'
export const ATTRS: readonly AttrId[] = ['vigor', 'wind', 'frame', 'might', 'finesse', 'circuit', 'grit', 'instinct']
export const ATTR_LABEL: Record<AttrId, string> = { vigor: 'Vigor', wind: 'Wind', frame: 'Frame', might: 'Might', finesse: 'Finesse', circuit: 'Circuit', grit: 'Grit', instinct: 'Instinct' }
export interface EnemyDef {
  name: string
  kit: string
  hp: number
  stamina: number
  staminaRegen: number
  poise: number
  /** 0 = no Stance meter */
  stance: number
  speed: number
  turnRate: number
  /** Tally paid to the player when it falls */
  tally?: number
  radius?: number
  /** where its zones are, when it is not a standing person (a hound) */
  body?: { headY: number; torsoY: number; armY: number; armX: number; legsY: number }
  /** how the client draws it: a figure kind, a height scale and a paint tint */
  look?: { figure: string; scale?: number; tint?: string; weapon?: string; shield?: string }
  boss?: boolean
  /** felled once, it does not stand again at a rest [DEATH-8] */
  once?: boolean
  ai: null | {
    aggroRange: number; leashRange: number; keepRange: number; thinkSec: number; restSec: number; strafeSpeed: number
    guardChance: number; blockReact: number; guardMinStamina: number; chainChance: number
    lungeMin: number; lungeMax: number; punishHeal: number
    wCombo: number; wHeavy: number; wLunge: number
    combo: string[]; heavy: string; lunge: string
    /** a ranged attacker: it aims for aimSec, looses a bolt, and backs off inside minRange */
    shot?: { weapon: string; move: string; minRange: number; maxRange: number; aimSec: number; cooldownSec: number; speed: number }
    /** a commander: holds its post and orders its pack forward until fewer than `engageBelow` of them stand */
    commander?: boolean
  }
}

export interface Setup { levelId: string; seed: number; load?: number; tuning?: TuningOverride }

export interface Solid { id: string; x0: number; z0: number; x1: number; z1: number; h: number }
export interface MusterDef { id: string; name: string; x: number; z: number; yaw: number }
export interface TargetDef { id: string; kind: EnemyKind; name: string; x: number; z: number; yaw: number; /** enemies of one pack wake together [AI-8] */ pack?: string }
export type DoorKind = 'shortcut' | 'panel' | 'gate'
/** A wall section that can stop being one: a shortcut opened from its handle side, a false panel broken by a blow, the boss gate. */
export interface DoorDef { id: string; name: string; kind: DoorKind; x0: number; z0: number; x1: number; z1: number; h: number; handle: Vec2 }
export interface PickupDef { id: string; x: number; z: number; item: 'rivet' | 'barStock' | 'canister' | 'plate'; plate?: string; n?: number }
export interface ArenaDef { gate: string; boss: string; x0: number; z0: number; x1: number; z1: number }
export interface LevelDef {
  id: string
  name: string
  wallHeight: number
  bounds: { x0: number; z0: number; x1: number; z1: number }
  start: { x: number; z: number; yaw: number }
  solids: Solid[]
  musters: MusterDef[]
  targets: TargetDef[]
  lamps: Vec2[]
  doors?: DoorDef[]
  pickups?: PickupDef[]
  arena?: ArenaDef
  /** scenery with no rules: the client draws a prop at each */
  props?: { kind: string; x: number; z: number; yaw: number }[]
  /** named rooms, for the sign over each and the pilot's route */
  route?: Vec2[]
  /** stencilled signs: where, how big, which way they face */
  signs?: { text: string; x: number; y: number; z: number; ry: number; w: number; h: number; color?: string }[]
  /** named places, for the HUD's place line [UI-9] */
  areas?: { name: string; x0: number; z0: number; x1: number; z1: number }[]
}

/** One tick of input [IN-1]. Buttons are held values; the engine finds the edges [IN-2]. */
export interface Input {
  moveX: number
  moveY: number
  camYaw: number
  dodge: boolean
  lock: boolean
  interact: boolean
  zoneX: number
  zoneY: number
  zoneStep: number
  light: boolean
  heavy: boolean
  guard: boolean
  parry: boolean
  item: boolean
  swap: boolean
  /** choose the other canister [WELD-3] */
  itemNext: boolean
  /** move the lock to the next foe [LOCK-9] */
  nextTarget: boolean
}
export const idleInput = (camYaw = 0): Input => ({
  moveX: 0, moveY: 0, camYaw, dodge: false, lock: false, interact: false, zoneX: 0, zoneY: 0, zoneStep: 0,
  light: false, heavy: false, guard: false, parry: false, item: false, swap: false, itemNext: false, nextTarget: false,
})

export type LoadTier = 'light' | 'standard' | 'heavy' | 'over'
export type Act = 'free' | 'roll' | 'backstep' | 'rest' | 'attack' | 'parry' | 'stun' | 'item' | 'fit' | 'dead'
export type StunKind = 'stagger' | 'stumble' | 'fumble' | 'parried' | 'guardBreak' | 'floored' | 'held'
export type PlateState = 'intact' | 'cracked' | 'exposed'

export interface Plate { id: string; integrity: number; max: number }
export interface Attack {
  move: string
  kind: 'light' | 'heavy' | 'counter' | 'crit'
  /** ticks since the attack began, not counting ticks spent charging */
  tick: number
  windup: number
  active: number
  recover: number
  cancel: number
  /** ticks spent holding a charged heavy at the end of its wind-up [ATK-6] */
  charge: number
  zone: ZoneId | null
  /** ids already struck by this swing */
  struck: string[]
  /** place in the light chain, for the next link */
  chain: number
  /** a critical's victim [CRIT-1] */
  victim: string | null
}

/** What the player and every enemy share [BODY-1]. */
export interface Fighter {
  id: string
  pos: Vec2
  yaw: number
  radius: number
  hp: number
  hpMax: number
  stamina: number
  staminaMax: number
  /** ticks left before stamina recovers [STA-2] */
  staminaWait: number
  poise: number
  /** ticks left before poise refills [POISE-3] */
  poiseWait: number
  /** 0 when the fighter has no Stance meter */
  stanceMax: number
  stance: number
  stanceWait: number
  plates: Record<ZoneId, Plate | null>
  weapons: string[]
  /** index into weapons */
  weapon: number
  shield: string | null
  guarding: boolean
  /** the tick of the last blocked hit, for the guard counter [GUARD-5]; -1 for never */
  blockTick: number
  atk: Attack | null
  stun: { kind: StunKind; ticks: number } | null
  act: Act
  /** ticks spent in the current roll, backstep, rest, parry or item use */
  actTick: number
  actTicks: number
  invuln: boolean
  dead: boolean
}

export interface Player extends Fighter {
  vel: Vec2
  /** unit direction and length in metres of the current roll or backstep */
  actDir: Vec2
  actDist: number
  sprinting: boolean
  /** ticks the dodge button has been held [DOD-1] */
  dodgeHeld: number
  /** ticks a dodge request stays alive [IN-3] */
  dodgeBuffer: number
  /** ticks an attack request stays alive [ATK-3], and which */
  atkBuffer: number
  atkWant: 'light' | 'heavy' | null
  /** stamina ran out while sprinting; cleared when dodge is released [STA-4] */
  winded: boolean
  stims: number
  welds: number
  /** the canister the item button uses */
  item: 'stim' | 'weld'
  /** how the canisters are split at a rest [WELD-4] */
  split: { stim: number; weld: number }
  /** plates carried, not worn [SALV-1] */
  salvage: { plate: string; own: boolean }[]
  /** zones wearing a field-fitted salvaged plate, which a rest takes off [SALV-4] */
  fitted: { zone: ZoneId; own: boolean }[]
  /** the plate being field-fitted */
  fitting: { plate: string; own: boolean } | null
  /** plates bolted on at a Muster Point and not worn [SALV-5] */
  armory: string[]
  /** own plates lost for good until reforged [DEATH-6] */
  wrecked: string[]
  rivets: number
  barStock: number
  tally: number
  level: number
  attrs: Record<AttrId, number>
  /** upgrade tier by weapon id and by plate id [UPG-1] */
  tiers: Record<string, number>
  /** the Muster Point whose menu is open to the player: set by a rest, cleared by walking off [MUS-5] */
  atMuster: string | null
  /** zones left bare by choice at a Muster Point: a rest does not re-plate them [SALV-5] */
  stowed: ZoneId[]
  lock: { id: string; zone: ZoneId | null; blind: number } | null
  held: { dodge: boolean; lock: boolean; interact: boolean; zone: boolean; step: boolean; light: boolean; heavy: boolean; parry: boolean; item: boolean; swap: boolean; itemNext: boolean; nextTarget: boolean }
}

export interface Enemy extends Fighter {
  kind: EnemyKind
  name: string
  post: { x: number; z: number; yaw: number }
  ai: {
    mode: 'post' | 'fight' | 'return'
    /** ticks until the next decision */
    think: number
    strafe: number
    /** links of the light chain still to come */
    chain: number
    /** ticks since the last hit taken (the dummy's reset clock) */
    quiet: number
    /** ticks until it may shoot or give an order again */
    wait: number
    /** ticks spent aiming the shot under way, 0 for none */
    aim: number
  }
  pack: string | null
}
/** Kept under its M1 name: everything the player can lock on to. */
export type Target = Enemy

/** A sheared plate lying in the world [PLATE-5]. */
export interface Drop { id: string; plate: string; zone: ZoneId; from: string; x: number; z: number; yaw: number; /** an own plate survives this many more deaths before it is Wrecked [DEATH-6] */ lives: number }
/** A bolt in flight [SHOT-1]. */
export interface Shot { id: string; from: string; weapon: string; move: string; x: number; z: number; dx: number; dz: number; speed: number; ticks: number }

export interface Stats {
  distance: number; sprintTicks: number; rolls: number; backsteps: number; refused: number; locks: number; zoneChanges: number; rests: number
  swings: number; hits: number; hitsTaken: number; blocks: number; parries: number; crits: number; sheared: number; platesLost: number; stims: number; deaths: number; felled: number
  pickups: number; fits: number; welds: number; doors: number; levels: number; travels: number; tallyLost: number
}

export interface GameState {
  v: 3
  setup: Setup
  tick: number
  rng: [number, number, number, number]
  player: Player
  targets: Enemy[]
  drops: Drop[]
  /** ids of Muster Points rested at */
  lit: string[]
  respawn: { muster: string | null; x: number; z: number; yaw: number }
  /** doors that are open, by id [DOOR-1] */
  doors: string[]
  /** pickups already taken [PICK-1] */
  taken: string[]
  shots: Shot[]
  /** the locker tag holding the Tally dropped at the last death [DEATH-5] */
  tag: { x: number; z: number; tally: number } | null
  /** enemies that do not stand again [DEATH-8] */
  gone: string[]
  /** the boss fight: not begun, under way, or won [BOSS-1] */
  boss: 'idle' | 'fight' | 'won'
  stats: Stats
}

/** A choice made at a Muster Point's menu [CMD-1]. */
export type Command =
  | { type: 'travel'; to: string }
  | { type: 'level'; attr: AttrId }
  | { type: 'wear'; plate: string }
  | { type: 'stow'; zone: ZoneId }
  | { type: 'split'; stim: number }
  | { type: 'upgrade'; id: string }
  | { type: 'reforge'; plate: string }

/** The full sum behind one hit [HIT-9]. */
export interface HitReport {
  from: string
  to: string
  move: string
  zone: ZoneId
  blocked: boolean
  crit: boolean
  /** damage offered, by type, after the move's and the charge's multipliers */
  raw: Partial<Record<DamageType, number>>
  plateBefore: PlateState
  plateAfter: PlateState
  /** Integrity removed from the plate */
  plateDamage: number
  /** health removed */
  flesh: number
  poise: number
  stance: number
  /** stamina taken by a block */
  guardStamina: number
  killed: boolean
}

export type GameEvent =
  | { type: 'roll'; dir: Vec2 }
  | { type: 'backstep' }
  | { type: 'dodgeRefused'; reason: 'stamina' | 'load' }
  | { type: 'winded' }
  | { type: 'lock'; id: string }
  | { type: 'lockNone' }
  | { type: 'unlock'; reason: 'manual' | 'range' | 'sight' | 'rest' | 'dead' }
  | { type: 'zone'; zone: ZoneId | null }
  | { type: 'rest'; muster: string }
  | { type: 'rested'; muster: string }
  | { type: 'swing'; who: string; move: string; kind: Attack['kind'] }
  | { type: 'refused'; what: 'attack' | 'parry' | 'item' | 'fit'; reason: 'stamina' | 'empty' | 'full' | 'whole' | 'worn' }
  | ({ type: 'hit' } & HitReport)
  | { type: 'dodged'; who: string; from: string }
  | { type: 'crack'; who: string; zone: ZoneId }
  | { type: 'shear'; who: string; zone: ZoneId; drop: string }
  | { type: 'parry'; who: string; from: string }
  | { type: 'parryMiss'; who: string }
  | { type: 'guardBreak'; who: string }
  | { type: 'stun'; who: string; kind: StunKind }
  | { type: 'swap'; weapon: string }
  | { type: 'stim'; healed: number; left: number }
  | { type: 'aggro'; who: string }
  | { type: 'death' }
  | { type: 'respawn' }
  | { type: 'felled'; who: string }
  | { type: 'dummyReset'; who: string }
  | { type: 'door'; id: string; how: 'opened' | 'broken' }
  | { type: 'doorRefused'; id: string }
  | { type: 'pickup'; id: string; item: string; n: number }
  | { type: 'salvage'; plate: string; own: boolean }
  | { type: 'fitStart'; plate: string }
  | { type: 'fitStopped' }
  | { type: 'fitted'; zone: ZoneId; plate: string }
  | { type: 'weld'; zone: ZoneId; restored: number; left: number }
  | { type: 'itemPick'; item: 'stim' | 'weld' }
  | { type: 'shot'; who: string }
  | { type: 'shotEnd'; x: number; z: number; hit: boolean }
  | { type: 'tally'; n: number; from: string }
  | { type: 'tagDropped'; tally: number }
  | { type: 'tagTaken'; tally: number }
  | { type: 'tagLost'; tally: number }
  | { type: 'wrecked'; plate: string }
  | { type: 'bossStart'; who: string }
  | { type: 'bossOrder'; who: string }
  | { type: 'bossWon'; who: string }
  | { type: 'command'; what: Command['type'] }
