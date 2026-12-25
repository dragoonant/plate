# One-off data author for M4/M5: tuning groups, gear and enemy kinds. Re-runnable (it overwrites its own keys).
import json, io
def load(p): return json.load(io.open(p, encoding='utf8'))
def save(p, d): io.open(p, 'w', encoding='utf8', newline='\n').write(json.dumps(d, indent=2) + '\n')

t = load('src/data/tuning.json')
t.update({
  'door': {'reach': 1.6},
  'salvage': {'reach': 1.3, 'fitSec': 3.0, 'fitIntegrity': 0.5, 'finesseFit': 0.03},
  'weld': {'count': 1, 'useSec': 1.6, 'atSec': 1.1, 'restore': 0.6},
  'ai': {'maxAttackers': 2},
  'shot': {'radius': 0.25, 'height': 1.2, 'rangeSec': 1.6},
  'tally': {'tagReach': 1.2},
  'level': {'costBase': 120, 'costGrowth': 1.12, 'base': 10, 'cap': 99, 'vigorHp': 6, 'windStamina': 3, 'windRegen': 0.6, 'frameCapacity': 2, 'framePoise': 0.5,
            'gritFlesh': 0.012, 'instinctCrit': 0.02, 'scale': 0.025, 'grades': {'E': 0.2, 'D': 0.4, 'C': 0.6, 'B': 0.8, 'A': 1.0, 'S': 1.2}},
  'upgrade': {'weaponTally': 200, 'weaponMult': 1.15, 'plateMult': 1.25, 'reforgeTally': 80, 'maxTier': 1, 'wreckedMult': 0.5},
  'boss': {'orderSec': 6, 'engageBelow': 1, 'rageAt': 0.4, 'rageThink': 0.6, 'enterDepth': 2.0, 'wallAttackers': 1, 'stepDownSec': 8},
})
t['sim']['sliceSec'] = 1500
save('src/data/tuning.json', t)

g = load('src/data/gear.json')
M = g['moves']
def mv(arc, w, a, r, c, st, mult, poise, stance, gs, reach, deg, lunge, parry=True, hyper=1):
    return {'arc': arc, 'windupSec': w, 'activeSec': a, 'recoverSec': r, 'cancelSec': c, 'stamina': st, 'mult': mult, 'poise': poise, 'stance': stance,
            'guardStamina': gs, 'reach': reach, 'arcDeg': deg, 'lunge': lunge, 'parryable': parry, 'hyper': hyper}
M.update({
  # scavenger: a length of pipe, quick and wild
  'pipeSwing1': mv('horizontal', 0.34, 0.1, 0.5, 0.25, 10, 1.0, 8, 0, 14, 1.4, 110, 0.6),
  'pipeSwing2': mv('overhead', 0.3, 0.1, 0.7, 0.35, 10, 1.15, 10, 0, 16, 1.4, 80, 0.6),
  'pipeLeap': mv('overhead', 0.55, 0.12, 0.9, 0.5, 16, 1.4, 14, 0, 22, 1.5, 70, 2.6),
  # catch-pole warden: long thrusts and a leg hook
  'poleThrust': mv('thrust', 0.55, 0.12, 0.7, 0.35, 14, 1.0, 16, 0, 24, 3.0, 30, 0.6),
  'poleHook': mv('sweep', 0.6, 0.14, 0.8, 0.4, 16, 0.9, 22, 0, 26, 2.8, 100, 0.4),
  'poleLunge': mv('thrust', 0.8, 0.15, 1.0, 0.6, 22, 1.5, 26, 0, 40, 3.2, 28, 2.6),
  # breacher: slow, heavy, armoured in the swing
  'brSwing': mv('horizontal', 0.7, 0.12, 0.9, 0.45, 18, 1.0, 30, 0, 45, 2.0, 130, 0.5, True, 2),
  'brOverhead': mv('overhead', 1.05, 0.14, 1.1, 0.6, 28, 1.6, 50, 0, 70, 2.0, 60, 0.7, True, 3),
  'brBash': mv('thrust', 0.5, 0.12, 0.8, 0.4, 16, 0.5, 40, 0, 50, 1.5, 70, 1.4, False, 2),
  # hound: low bites
  'bite': mv('sweep', 0.32, 0.1, 0.55, 0.3, 8, 1.0, 10, 0, 14, 1.3, 80, 0.8),
  'pounce': mv('sweep', 0.5, 0.14, 0.9, 0.5, 14, 1.5, 20, 0, 24, 1.4, 70, 3.4),
  # marksman: a bolt, and a knife up close
  'bolt': mv('thrust', 0.05, 0.1, 0.1, 0.1, 0, 1.0, 14, 0, 30, 0.3, 360, 0, False),
  'knifeStab': mv('thrust', 0.36, 0.1, 0.6, 0.3, 10, 1.0, 8, 0, 12, 1.4, 50, 0.6),
  # Voss
  'vossCut1': mv('horizontal', 0.5, 0.1, 0.45, 0.25, 12, 1.0, 20, 0, 30, 2.1, 130, 0.8),
  'vossCut2': mv('horizontal', 0.36, 0.1, 0.5, 0.25, 12, 1.05, 20, 0, 30, 2.1, 130, 0.8),
  'vossCut3': mv('thrust', 0.42, 0.12, 0.8, 0.4, 14, 1.3, 26, 0, 36, 2.3, 50, 1.2),
  'vossCleave': mv('overhead', 0.95, 0.14, 1.0, 0.55, 26, 1.9, 48, 0, 70, 2.2, 70, 1.0, True, 3),
  'vossCharge': mv('thrust', 0.85, 0.18, 1.1, 0.6, 24, 1.6, 36, 0, 55, 2.2, 45, 4.5, True, 2),
})
W = g['weapons']
def wp(name, cls, dmg, light, heavy, crit=1.0, weight=2):
    return {'name': name, 'cls': cls, 'damage': dmg, 'crit': crit, 'weight': weight, 'light': light, 'heavy': heavy, 'counter': heavy, 'critMove': heavy}
W['baton']['scale'] = {'might': 'D', 'finesse': 'D'}
W['blade']['scale'] = {'finesse': 'C', 'instinct': 'E'}
W['maul']['scale'] = {'might': 'B'}
W.update({
  'pipe': wp('Length of pipe', 'Baton', {'blunt': 16}, ['pipeSwing1', 'pipeSwing2'], 'pipeLeap'),
  'wallTruncheon': wp('Wall truncheon', 'Baton', {'blunt': 12}, ['wSwing1', 'wSwing2'], 'wOverhead'),
  'catchPole': wp('Catch-pole', 'Pole', {'pierce': 22, 'blunt': 6}, ['poleThrust', 'poleHook'], 'poleLunge'),
  'breacherMaul': wp('Breacher maul', 'Maul', {'blunt': 44}, ['brSwing'], 'brOverhead', 1.0, 6),
  'houndJaws': wp('Jaws', 'Jaws', {'slash': 14, 'pierce': 8}, ['bite'], 'pounce'),
  'boltThrower': wp('Bolt thrower', 'Thrower', {'pierce': 30}, ['knifeStab'], 'knifeStab'),
  'knife': wp('Trench knife', 'Blade', {'pierce': 14, 'slash': 6}, ['knifeStab'], 'knifeStab'),
  'vossSabre': wp("Sergeant's sabre", 'Blade', {'slash': 22, 'pierce': 5}, ['vossCut1', 'vossCut2', 'vossCut3'], 'vossCleave', 1.0, 3),
})
g['shields'].update({
  'towerShield': {'name': 'Tower shield', 'absorb': {'blunt': 0.95, 'slash': 1.0, 'pierce': 0.95}, 'stability': 78, 'parryWindowSec': 0.08, 'weight': 9},
  'sergeantShield': {'name': "Sergeant's shield", 'absorb': {'blunt': 0.9, 'slash': 1.0, 'pierce': 0.9}, 'stability': 65, 'parryWindowSec': 0.12, 'weight': 5},
})
P = g['plates']
def pl(name, zone, integ, b, s, p, hard, weight, poise, **kw):
    d = {'name': name, 'zone': zone, 'integrity': integ, 'absorb': {'blunt': b, 'slash': s, 'pierce': p}, 'hardness': hard, 'weight': weight, 'poise': poise}; d.update(kw); return d
P.update({
  # light scout plates (catch-pole warden, marksman): little weight, little cover
  'scoutHelm': pl('Scout helm', 'head', 36, 0.55, 0.85, 0.5, 2, 2, 1, tint='#8d8f86'),
  'scoutVest': pl('Scout vest', 'torso', 70, 0.6, 0.88, 0.55, 3, 5, 4, tint='#8d8f86'),
  'scoutGreaves': pl('Scout greaves', 'legs', 50, 0.55, 0.85, 0.5, 2, 3, 2, tint='#8d8f86'),
  # heavy breacher plates: the best cover in the district, and the weight to match
  'breachHelm': pl('Breach helm', 'head', 80, 0.8, 0.95, 0.78, 7, 6, 5, tint='#5e6066'),
  'breachCuirass': pl('Breach cuirass', 'torso', 160, 0.85, 0.96, 0.82, 9, 13, 12, tint='#5e6066'),
  'breachLeadBrace': pl('Breach brace (lead)', 'leadArm', 75, 0.75, 0.92, 0.72, 5, 5, 3, tint='#5e6066'),
  'breachOffBrace': pl('Breach brace (off)', 'offArm', 75, 0.75, 0.92, 0.72, 5, 5, 3, tint='#5e6066'),
  'breachGreaves': pl('Breach greaves', 'legs', 115, 0.8, 0.94, 0.76, 7, 9, 8, tint='#5e6066'),
  'houndSkull': pl('Skull plate', 'head', 40, 0.7, 0.9, 0.6, 3, 2, 2, unwearable=True, tint='#77706a'),
  # Voss's own
  'vossHelm': pl("Sergeant's helm", 'head', 95, 0.8, 0.95, 0.78, 7, 5, 5, tint='#7a2f28'),
  'vossCuirass': pl("Sergeant's cuirass", 'torso', 190, 0.84, 0.96, 0.82, 9, 11, 12, tint='#7a2f28'),
  'vossLeadBrace': pl("Sergeant's brace (lead)", 'leadArm', 85, 0.75, 0.92, 0.72, 5, 4, 3, tint='#7a2f28'),
  'vossOffBrace': pl("Sergeant's brace (off)", 'offArm', 85, 0.75, 0.92, 0.72, 5, 4, 3, tint='#7a2f28'),
  'vossGreaves': pl("Sergeant's greaves", 'legs', 130, 0.8, 0.94, 0.76, 7, 8, 8, tint='#7a2f28'),
})
none = {'head': None, 'torso': None, 'leadArm': None, 'offArm': None, 'legs': None}
g['kits'].update({
  'scavenger': {'weapons': ['pipe'], 'shield': None, 'plates': dict(none)},
  'catchpole': {'weapons': ['catchPole'], 'shield': None, 'plates': dict(none, head='scoutHelm', torso='scoutVest', legs='scoutGreaves')},
  'breacher': {'weapons': ['breacherMaul'], 'shield': 'towerShield', 'plates': {'head': 'breachHelm', 'torso': 'breachCuirass', 'leadArm': 'breachLeadBrace', 'offArm': 'breachOffBrace', 'legs': 'breachGreaves'}},
  'hound': {'weapons': ['houndJaws'], 'shield': None, 'plates': dict(none, head='houndSkull')},
  'marksman': {'weapons': ['knife'], 'shield': None, 'plates': dict(none, head='scoutHelm', torso='scoutVest')},
  'voss': {'weapons': ['vossSabre'], 'shield': 'sergeantShield', 'plates': {'head': 'vossHelm', 'torso': 'vossCuirass', 'leadArm': 'vossLeadBrace', 'offArm': 'vossOffBrace', 'legs': 'vossGreaves'}},
})
g['kits']['bearer'] = {'weapons': ['wallTruncheon'], 'shield': 'towerShield', 'plates': {'head': 'lineHelm', 'torso': 'lineCuirass', 'leadArm': 'lineLeadBrace', 'offArm': 'lineOffBrace', 'legs': 'lineGreaves'}}
save('src/data/gear.json', g)

e = load('src/data/enemies.json')
K = e['kinds']
def ai(**kw):
    d = {'aggroRange': 9, 'leashRange': 16, 'keepRange': 1.9, 'thinkSec': 0.35, 'restSec': 0.5, 'strafeSpeed': 1.0, 'guardChance': 0, 'blockReact': 0, 'guardMinStamina': 25, 'chainChance': 0.6,
         'lungeMin': 3.0, 'lungeMax': 5.5, 'punishHeal': 0.6, 'wCombo': 5, 'wHeavy': 2, 'wLunge': 2}
    d.update(kw); return d
K['warden'].update({'tally': 120, 'look': {'figure': 'enforcer', 'tint': '#c79a86'}})
# the first Warden is the lesson, not the wall: it rests longer between strings and chains less than the Line Wardens further in
K['warden'].update({'hp': 235})
K['warden']['ai'].update({'restSec': 0.7, 'chainChance': 0.62, 'thinkSec': 0.4, 'punishHeal': 0.7})
K['dummy'].update({'look': {'figure': 'dummy'}})
K.update({
  'scavenger': {'name': 'Scavenger', 'kit': 'scavenger', 'hp': 70, 'stamina': 60, 'staminaRegen': 30, 'poise': 6, 'stance': 30, 'speed': 3.3, 'turnRate': 6, 'tally': 30,
                'look': {'figure': 'resident', 'tint': '#8a7f6b'},
                'ai': ai(aggroRange=8, keepRange=1.6, thinkSec=0.25, restSec=0.7, strafeSpeed=1.6, chainChance=0.5, lungeMin=2.6, lungeMax=4.5, wCombo=5, wHeavy=0, wLunge=3,
                         combo=['pipeSwing1', 'pipeSwing2'], heavy='pipeLeap', lunge='pipeLeap')},
  'lineWarden': {'name': 'Line Warden', 'kit': 'warden', 'hp': 220, 'stamina': 90, 'staminaRegen': 30, 'poise': 20, 'stance': 60, 'speed': 2.4, 'turnRate': 5, 'tally': 120,
                 'look': {'figure': 'enforcer', 'tint': '#c79a86'},
                 'ai': ai(guardChance=0.65, blockReact=0.65, chainChance=0.75, punishHeal=0.8, wCombo=5, wHeavy=2, wLunge=3, combo=['wSwing1', 'wSwing2'], heavy='wOverhead', lunge='wLunge')},
  'catchpole': {'name': 'Catch-pole Warden', 'kit': 'catchpole', 'hp': 150, 'stamina': 80, 'staminaRegen': 28, 'poise': 12, 'stance': 45, 'speed': 2.6, 'turnRate': 4.5, 'tally': 110,
                'look': {'figure': 'enforcer', 'tint': '#9aa08f', 'weapon': 'Pole'},
                'ai': ai(aggroRange=10, keepRange=3.1, thinkSec=0.4, restSec=0.7, strafeSpeed=1.2, chainChance=0.5, lungeMin=4.0, lungeMax=6.5, wCombo=6, wHeavy=0, wLunge=3,
                         combo=['poleThrust', 'poleHook'], heavy='poleLunge', lunge='poleLunge')},
  'breacher': {'name': 'Breacher', 'kit': 'breacher', 'once': True, 'hp': 250, 'stamina': 120, 'staminaRegen': 26, 'poise': 40, 'stance': 90, 'speed': 1.7, 'turnRate': 3.2, 'tally': 220, 'radius': 0.5,
               'look': {'figure': 'enforcer', 'scale': 1.1, 'tint': '#6d7078', 'shield': 'tower'},
               'ai': ai(aggroRange=8, keepRange=2.0, thinkSec=0.5, restSec=0.8, strafeSpeed=0.6, guardChance=0.85, blockReact=0.9, guardMinStamina=20, chainChance=0, lungeMin=2.4, lungeMax=3.6,
                        wCombo=4, wHeavy=3, wLunge=2, combo=['brSwing'], heavy='brOverhead', lunge='brBash')},
  'hound': {'name': 'Block hound', 'kit': 'hound', 'hp': 80, 'stamina': 70, 'staminaRegen': 34, 'poise': 8, 'stance': 30, 'speed': 4.2, 'turnRate': 7, 'tally': 45, 'radius': 0.42,
            'body': {'headY': 0.72, 'torsoY': 0.6, 'armY': 0.45, 'armX': 0.22, 'legsY': 0.3},
            'look': {'figure': 'hound', 'tint': '#6b6258'},
            'ai': ai(aggroRange=11, leashRange=20, keepRange=1.5, thinkSec=0.22, restSec=0.6, strafeSpeed=2.4, chainChance=0.4, lungeMin=2.8, lungeMax=5.5, wCombo=4, wHeavy=0, wLunge=4,
                     combo=['bite', 'bite'], heavy='pounce', lunge='pounce')},
  'marksman': {'name': 'Marksman', 'kit': 'marksman', 'hp': 110, 'stamina': 70, 'staminaRegen': 28, 'poise': 8, 'stance': 40, 'speed': 2.5, 'turnRate': 5, 'tally': 130,
               'look': {'figure': 'enforcer', 'tint': '#7f8a94', 'weapon': 'Thrower'},
               'ai': ai(aggroRange=16, leashRange=24, keepRange=1.6, thinkSec=0.4, restSec=0.8, strafeSpeed=1.0, chainChance=0.2, wCombo=5, wHeavy=0, wLunge=0,
                        combo=['knifeStab'], heavy='knifeStab', lunge='knifeStab',
                        shot={'weapon': 'boltThrower', 'move': 'bolt', 'minRange': 3.2, 'maxRange': 16, 'aimSec': 1.1, 'cooldownSec': 2.2, 'speed': 22})},
  'voss': {'name': 'Sergeant-at-Arms Voss', 'kit': 'voss', 'hp': 520, 'stamina': 140, 'staminaRegen': 36, 'poise': 46, 'stance': 130, 'speed': 2.7, 'turnRate': 4.6, 'tally': 1500, 'radius': 0.52, 'boss': True,
           'look': {'figure': 'enforcer', 'scale': 1.18, 'tint': '#8f3a30'},
           'ai': ai(aggroRange=30, leashRange=60, keepRange=2.2, thinkSec=0.4, restSec=0.55, strafeSpeed=1.0, guardChance=0.5, blockReact=0.55, chainChance=0.6, lungeMin=3.5, lungeMax=7.5, punishHeal=0.9,
                    wCombo=5, wHeavy=2, wLunge=3, combo=['vossCut1', 'vossCut2', 'vossCut3'], heavy='vossCleave', lunge='vossCharge', commander=True)},
})
K['bearer'] = {'name': 'Shield-bearer', 'kit': 'bearer', 'hp': 80, 'stamina': 100, 'staminaRegen': 28, 'poise': 26, 'stance': 60, 'speed': 1.6, 'turnRate': 3.4, 'tally': 100,
               'look': {'figure': 'enforcer', 'tint': '#8f3a30', 'shield': 'tower'},
               'ai': ai(aggroRange=30, leashRange=60, keepRange=1.9, thinkSec=1.3, restSec=1.5, strafeSpeed=0.6, guardChance=0.9, blockReact=0.9, guardMinStamina=15, chainChance=0.1, wCombo=5, wHeavy=0, wLunge=0,
                        combo=['wSwing1', 'wSwing2'], heavy='wOverhead', lunge='wLunge')}
save('src/data/enemies.json', e)
print(len(M), 'moves', len(W), 'weapons', len(P), 'plates', len(K), 'kinds')
