// Engine types. The state is plain JSON [ARCH-3]: numbers, strings, booleans, null, arrays and plain objects only.
export interface Vec2 { x: number; z: number }
export interface Vec3 { x: number; y: number; z: number }

export type ZoneId = 'head' | 'torso' | 'leadArm' | 'offArm' | 'legs'
/** The step ring of ZONE-2, without the "none" slot. */
export const ZONES: readonly ZoneId[] = ['head', 'torso', 'leadArm', 'offArm', 'legs']
export const ZONE_LABEL: Record<ZoneId, string> = { head: 'Head', torso: 'Torso', leadArm: 'Lead arm', offArm: 'Off arm', legs: 'Legs' }

export interface Tuning {
  sim: { hz: number; courseSec: number }
  player: { radius: number; hpMax: number }
  move: { deadzone: number; walkStick: number; walkSpeed: number; runSpeed: number; sprintSpeed: number; lockSpeed: number; accel: number; decel: number; turnRate: number }
  sprint: { holdSec: number }
  stamina: { max: number; regenDelaySec: number; regenPerSec: number; sprintPerSec: number }
  load: { default: number; lightBelow: number; heavyFrom: number; overFrom: number; rollDist: number[]; rollSec: number[]; rollIframeSec: number[]; regenScale: number[] }
  dodge: { rollCost: number; backstepCost: number; bufferSec: number; iframeStartSec: number; backstepDist: number; backstepSec: number; backstepIframeSec: number }
  lock: { range: number; breakRange: number; coneDeg: number; distWeight: number; losGraceSec: number; eyeHeight: number }
  dummy: { radius: number; headY: number; torsoY: number; armY: number; armX: number; legsY: number }
  muster: { radius: number; restSec: number }
  camera: { distance: number; minDistance: number; hideBelow: number; pivotHeight: number; shoulder: number; pitchMin: number; pitchMax: number }
}
export type TuningOverride = { [G in keyof Tuning]?: Partial<Tuning[G]> }

export interface Setup { levelId: string; seed: number; load?: number; tuning?: TuningOverride }

export interface Solid { id: string; x0: number; z0: number; x1: number; z1: number; h: number }
export interface MusterDef { id: string; name: string; x: number; z: number; yaw: number }
export interface TargetDef { id: string; kind: 'dummy'; name: string; x: number; z: number; yaw: number }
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
}
export const idleInput = (camYaw = 0): Input => ({ moveX: 0, moveY: 0, camYaw, dodge: false, lock: false, interact: false, zoneX: 0, zoneY: 0, zoneStep: 0 })

export type LoadTier = 'light' | 'standard' | 'heavy' | 'over'
export type Act = 'free' | 'roll' | 'backstep' | 'rest'

export interface Player {
  pos: Vec2
  vel: Vec2
  yaw: number
  hp: number
  stamina: number
  /** ticks left before stamina recovers [STA-2] */
  staminaWait: number
  act: Act
  /** ticks spent in the current roll, backstep or rest */
  actTick: number
  /** total ticks of the current roll, backstep or rest */
  actTicks: number
  /** unit direction and length in metres of the current roll or backstep */
  actDir: Vec2
  actDist: number
  invuln: boolean
  sprinting: boolean
  /** ticks the dodge button has been held [DOD-1] */
  dodgeHeld: number
  /** ticks a dodge request stays alive [IN-3] */
  dodgeBuffer: number
  /** stamina ran out while sprinting; cleared when dodge is released [STA-4] */
  winded: boolean
  lock: { id: string; zone: ZoneId | null; blind: number } | null
  held: { dodge: boolean; lock: boolean; interact: boolean; zone: boolean; step: boolean }
}

export interface Target { id: string; kind: 'dummy'; name: string; pos: Vec2; yaw: number; radius: number }

export interface Stats { distance: number; sprintTicks: number; rolls: number; backsteps: number; refused: number; locks: number; zoneChanges: number; rests: number }

export interface GameState {
  v: 1
  setup: Setup
  tick: number
  rng: [number, number, number, number]
  player: Player
  targets: Target[]
  /** ids of Muster Points rested at */
  lit: string[]
  respawn: { muster: string | null; x: number; z: number; yaw: number }
  stats: Stats
}

export type GameEvent =
  | { type: 'roll'; dir: Vec2 }
  | { type: 'backstep' }
  | { type: 'dodgeRefused'; reason: 'stamina' | 'load' }
  | { type: 'winded' }
  | { type: 'lock'; id: string }
  | { type: 'lockNone' }
  | { type: 'unlock'; reason: 'manual' | 'range' | 'sight' | 'rest' }
  | { type: 'zone'; zone: ZoneId | null }
  | { type: 'rest'; muster: string }
  | { type: 'rested'; muster: string }
