// Item and enemy data lookup. A stale id never throws [ARCH-2]: it falls back to the first item of its kind.
import gearJson from '../data/gear.json' with { type: 'json' }
import enemiesJson from '../data/enemies.json' with { type: 'json' }
import type { EnemyDef, EnemyKind, Gear, KitDef, MoveDef, PlateDef, ShieldDef, WeaponDef } from './types.ts'

export const GEAR = gearJson as unknown as Gear
const ENEMIES = enemiesJson.kinds as unknown as Record<EnemyKind, EnemyDef>
const first = <V>(rec: Record<string, V>): V => rec[Object.keys(rec)[0]]

export const moveDef = (id: string): MoveDef => GEAR.moves[id] ?? first(GEAR.moves)
export const weaponDef = (id: string): WeaponDef => GEAR.weapons[id] ?? first(GEAR.weapons)
export const shieldDef = (id: string | null): ShieldDef | null => (id === null ? null : GEAR.shields[id] ?? null)
export const plateDef = (id: string): PlateDef => GEAR.plates[id] ?? first(GEAR.plates)
export const kitDef = (id: string): KitDef => GEAR.kits[id] ?? first(GEAR.kits)
export const enemyDef = (kind: EnemyKind): EnemyDef => ENEMIES[kind] ?? ENEMIES.dummy
export const enemyKinds = (): EnemyKind[] => Object.keys(ENEMIES) as EnemyKind[]
export const playerKit = (): KitDef => kitDef(enemiesJson.player.kit)
