import type { ObservationFactId } from '../game/content/facts';
import type { LeadId } from '../game/journal';
import type {
  BlockedReason,
  DialogueLineId,
  EquipSlot,
  MapId,
  NpcId,
  Stat,
} from '../game/types';

// English is the reference language: every other table must have exactly
// these keys (Messages is derived from it), and messages.test.ts checks them
// against the authored content. Prose lives here, never in game/content.
export const en = {
  ui: {
    // Status panel
    playerStatus: 'Player status',
    hero: 'Hero',
    items: 'Items',
    noItems: 'Nothing found yet.',
    equipment: 'Equipment',
    slotEmpty: 'Empty',
    unequipped: 'Unequipped',
    keyItems: 'Key items',
    // Location banner and message box
    location: 'Location',
    messages: 'Messages',
    closeMessage: 'Close message',
    enemy: 'Enemy',
    // Combat encounter card
    combat: 'Combat',
    hpLoss: (loss: number) => `HP loss: ~${loss}`,
    hitChances: (you: number, it: number) => `You hit ${you}% · It hits ${it}%`,
    leavesYouAt: (hp: number) => `leaves you at ~${hp}`,
    chanceToLose: (percent: number) => `${percent}% chance to lose`,
    fight: 'Fight',
    cancel: 'Cancel',
    // Battle (the fight playing out)
    youStrike: (damage: number) => `You strike for ${damage}.`,
    enemyStrikes: (damage: number) => `It strikes back for ${damage}.`,
    youMiss: 'You miss.',
    enemyMisses: 'It misses.',
    // Floats off whoever dodged a blow.
    miss: 'Miss',
    skip: 'Skip',
    // Shop card
    shop: 'Shop',
    price: (price: number) => `Price: ${price} gold`,
    youHave: (gold: number) => `you have ${gold}`,
    leavesYou: (gold: number) => `leaves you ${gold}`,
    buy: 'Buy',
    leave: 'Leave',
    trade: 'Trade',
    // Invalid-save recovery
    invalidSave: 'Invalid save',
    invalidSaveTitle: 'Save data is invalid.',
    invalidSaveBody:
      "The saved run in this browser can't be loaded. Reset it to start a fresh run.",
    resetSave: 'Reset save',
    // Quest tracker and menu
    menu: 'Menu',
    closeMenu: 'Close menu',
    quests: 'Quests',
    sideLeads: 'Side leads',
    notes: 'Notes',
    noNotes: 'Nothing noted yet.',
    placesFound: 'Places found',
    travel: 'Travel',
    travelHint: 'Jump to the arrival stair of any floor you have reached.',
    youAreHere: 'You are here',
    notReached: 'Not reached yet',
    shopsAndTrader: 'Shops and trader',
    mute: 'Mute sound',
    unmute: 'Unmute sound',
    language: 'Language',
    // Starting over, from the menu's footer
    newGame: 'New game',
    newGameTitle: 'Start a new game?',
    newGameBody: (map: string, hp: number) =>
      `This erases your current run (${map}, HP\u00a0${hp}) and everything found in it. It can't be undone.`,
    keepPlaying: 'Keep playing',
    eraseRun: 'Erase and restart',
  },
  howToPlay: {
    title: 'How to play',
    move: 'move one tile.',
    interact: 'Walk into people, chests, gates, and stairs to use them.',
    fight: (enter: string, esc: string) =>
      `Fights show their average HP cost first; misses make the real cost vary: ${enter} to fight, ${esc} to back off.`,
    menu: (esc: string) =>
      `${esc} opens the menu: your hero, items, quests, notes and travel.`,
    autosave: 'Progress saves automatically.',
    tip: 'Start by talking to the Warden in the teal cloak.',
  },
  // HUD chips and the shop card's stat chip.
  statLabels: {
    hp: 'HP',
    attack: 'ATK',
    defense: 'DEF',
    agility: 'AGI',
    gold: 'Gold',
  },
  // The menu's gear slots.
  slotLabels: {
    weapon: 'Weapon',
    armor: 'Armor',
    accessory: 'Accessory',
  } satisfies Record<EquipSlot, string>,
  statNames: {
    attack: 'Attack',
    defense: 'Defense',
    hp: 'HP',
  } satisfies Record<Stat, string>,
  // The tag on a message's nameplate; speech uses the speaker's name instead.
  tags: {
    clue: 'Clue',
    powerUp: 'Power up',
    shortcut: 'Shortcut',
    sealed: 'Sealed',
    victory: 'Victory',
    defeat: 'Defeat',
    purchased: 'Purchased',
    traded: 'Traded',
    item: 'Item',
    lever: 'Lever',
  },
  effects: {
    statUp: (stat: string, amount: number) => `${stat} increased by ${amount}.`,
    latchOpened: 'The latch opens. The shortcut is now usable from both sides.',
    latchGuarded: (remaining: number) =>
      `Guards hold this latch shut. Defeat ${remaining} more to open it.`,
    latchWired: (thrown: number, total: number) =>
      `Wired to ${total} levers, this hatch opens only while every one is thrown. ${thrown} of ${total} are thrown now.`,
    leverPulled: (thrown: boolean, linked: number) =>
      `${thrown ? 'You throw the lever down.' : 'You push the lever back up.'}${
        linked === 0
          ? ''
          : linked === 1
            ? ' Another lever swings with it.'
            : ` ${linked} other levers swing with it.`
      }`,
    victory: (hpLost: number, gold: number) =>
      `Enemy defeated. HP lost: ${hpLost}.${gold > 0 ? ` Gold found: ${gold}.` : ''}`,
    defeated: (hpLost: number) =>
      `You are beaten back and wake in the village. HP lost: ${hpLost}. The enemy still stands.`,
    purchased: (item: string, stat: string, amount: number) =>
      `Equipped ${item}: ${stat} +${amount}.`,
    soldOut: 'Sold out. You already own everything I make.',
    obtained: (item: string) => `Obtained ${item}.`,
  },
  reasons: {
    wall: 'A wall blocks the way.',
    'out-of-bounds': 'You cannot go that way.',
    'interaction-pending': 'Finish the current interaction first.',
    'latch-closed-front': 'The latch only opens from the other side.',
    'combat-unwinnable': 'Your attack cannot damage this enemy.',
    'combat-lethal': 'This fight would likely defeat you.',
    'reward-already-taken': 'The reward has already been claimed.',
    'not-enough-gold': 'Not enough gold.',
  } satisfies Record<BlockedReason, string>,
  // Enemies are named by their art: content gives them stats, not names.
  enemies: {
    'enemy-ruin-guard': 'Ruin Guard',
    'enemy-ruin-sentinel': 'Ruin Sentinel',
    'enemy-core-guardian': 'Core Guardian',
    'enemy-ambusher': 'Ambusher',
    'enemy-bulwark': 'Bulwark',
    'enemy-darter': 'Darter',
    'enemy-lancer': 'Lancer',
    'enemy-ravager': 'Ravager',
    'enemy-twinblade': 'Twinblade',
    'enemy-taproot': 'Taproot',
  },
  traits: {
    firstStrike: 'Strikes first.',
    doubleStrike: 'May strike twice.',
    pierce: (pierce: number) => `Ignores up to ${pierce} DEF.`,
  },
  leadTitles: {
    main: 'Main quest',
    heirloom: 'Heirloom',
    route: 'Lost Route',
    ledger: 'Keeper Ledger',
  },
  leads: {
    'seek-warden': 'Speak with the village warden.',
    'find-sigil': 'Search Floor 1 for the reusable tower sigil.',
    descend: 'The sigil opens the lower stair. Descend to Floor 2.',
    'search-floor2':
      'The lower stair stands open. Search Floor 2 for the missing subject.',
    'investigate-deeper':
      'The subject returned with tales of what waits below Floor 2. Investigate deeper.',
    'heirloom-find-workshop': 'Look for the sealed workshop treasury.',
    'heirloom-inspect-treasury':
      'Find a way to inspect the visible treasury approach.',
    'heirloom-find-other-entrance':
      'The visible approach is sealed. Look for another entrance from below.',
    'heirloom-claim-treasury':
      'A hidden stair reaches the treasury from below. Claim the workshop heirloom.',
    'heirloom-resolved': 'The workshop heirloom is recovered.',
    'route-find-marks': 'Look for the old route scratches.',
    'route-verify-return': 'Verify where the marked return connection leads.',
    'route-resolved':
      'The return connection is verified. The old route is real.',
    'ledger-find-fragment': 'Search for a surviving keeper ledger fragment.',
    'ledger-find-later-pages':
      'Look deeper in the tower for later ledger pages.',
    'ledger-follow-deeper-record':
      'The paired guarded releases explain the fragment. Seek the final record deeper in the tower.',
    'reach-heart-chamber':
      'The lower tower is open. Throw all three levers wired to the Floor 3 hatch and fight down to the tower heart on Floor 5.',
    'claim-restoration-core':
      'The core guardian is defeated. Recover the Restoration Core.',
    'return-restoration-core':
      'Bring the Restoration Core back to the village warden.',
    'descend-below-floor5':
      'The village is restored, but the taproot still drinks the flow below the rift. Descend past Floor 9 to the root floor.',
    'return-heartwood': 'Carry the heartwood home to the village warden.',
    'taproot-quieted':
      'The heartwood is home. The taproot is quiet and the village is whole.',
    'ledger-resolved':
      'The final keeper record explains the guardian isolation failure.',
  } satisfies Record<LeadId, string>,
  maps: {
    village: 'Starting Village',
    floor1: 'Tower Floor 1',
    floor2: 'Tower Floor 2',
    floor3: 'Tower Floor 3',
    floor4: 'Tower Floor 4',
    floor5: 'Tower Floor 5',
    floor6: 'Tower Floor 6',
    floor7: 'Tower Floor 7',
    floor8: 'Tower Floor 8',
    floor9: 'Tower Floor 9',
    floor10: 'Tower Floor 10',
  } satisfies Record<MapId, string>,
  sections: {
    'village-square': 'Village Square',
    'village-market': 'Market Row',
    'village-tower-road': 'Tower Road',
    'village-mine-trail': 'Mine Trail',
    'village-crypt-lane': 'Crypt Lane',
    'village-barrow-path': 'Barrow Path',
    'floor1-entry-court': 'Entry Court',
    'floor1-west-passages': 'West Passages',
    'floor1-upper-gallery': 'Upper Gallery',
    'floor1-sigil-vault': 'Sigil Vault',
    'floor1-rear-wing': 'Rear Wing',
    'floor1-workshop-treasury': 'Workshop Treasury',
    'floor2-front-landing': 'Front Landing',
    'floor2-service-corridor': 'Service Corridor',
    'floor2-reading-room': 'Sealed Reading Room',
    'floor2-reading-room-loft': 'Reading Room Loft',
    'floor2-east-service': 'East Service Wing',
    'floor2-central-hall': 'Central Hall',
    'floor2-west-archive': 'West Archive',
    'floor3-spine': 'The Spine',
    'floor3-north-passage': 'North Passage',
    'floor3-hidden-vault': 'Hidden Vault',
    'floor3-heart': 'Heart Approach',
    'floor3-keeper-archive': 'Keeper Archive',
    'floor3-galleries': 'South Galleries',
    'floor3-undercroft': 'The Undercroft',
    'floor3-west-crypt-walk': 'West Crypt Walk',
    'floor3-east-crypt-walk': 'East Crypt Walk',
    'floor4-stair-landing': 'Stair Landing',
    'floor4-west-works': 'West Works',
    'floor4-east-works': 'East Works',
    'floor4-forge': 'Forge',
    'floor4-casting-gallery': 'Casting Gallery',
    'floor4-slag-cellar': 'Slag Cellar',
    'floor4-west-flues': 'West Flues',
    'floor4-east-flues': 'East Flues',
    'floor5-landing': 'Lower Landing',
    'floor5-west-ring': 'West Ring',
    'floor5-north-ring': 'North Ring',
    'floor5-east-ring': 'East Ring',
    'floor5-south-ring': 'South Ring',
    'floor5-inner-ring': 'Inner Ring',
    'floor5-sanctum': 'Sanctum',
    'floor5-old-shaft': 'Old Shaft',
    'floor6-inlet': 'Inlet',
    'floor6-north-tank': 'North Tank',
    'floor6-settling-tank': 'Settling Tank',
    'floor6-sluice-house': 'Sluice House',
    'floor6-south-tank': 'South Tank',
    'floor6-silt-pit': 'Silt Pit',
    'floor6-pump-room': 'Pump Room',
    'floor6-east-tank': 'East Tank',
    'floor6-outflow': 'Outflow',
    'floor7-north-west-wing': 'North-west Wing',
    'floor7-north-east-wing': 'North-east Wing',
    'floor7-south-east-wing': 'South-east Wing',
    'floor7-south-west-wing': 'South-west Wing',
    'floor7-cloister-walk': 'Cloister Walk',
    'floor7-reliquary': 'Reliquary',
    'floor8-west-tangle': 'West Tangle',
    'floor8-lower-tangle': 'Lower Tangle',
    'floor8-rift-bridge': 'Rift Bridge',
    'floor8-east-gallery': 'East Gallery',
    'floor9-underpass': 'Underpass',
    'floor9-top-band': 'Top Band',
    'floor9-middle-band': 'Middle Band',
    'floor9-bottom-band': 'Bottom Band',
    'floor10-trunk': 'Descent Trunk',
    'floor10-upper-roots': 'Upper Roots',
    'floor10-middle-root': 'Middle Root',
    'floor10-west-root': 'West Root',
    'floor10-east-root': 'East Root',
    'floor10-heart': 'Root Heart',
  },
  npcs: {
    'village-warden': 'Warden',
    'village-artisan': 'Artisan',
    'village-scout': 'Scout',
    'village-scribe': 'Scribe',
    'village-returned-subject': 'Returned Subject',
    'village-elder': 'Elder',
    'village-guard': 'Guard',
    'village-child': 'Child',
    'floor2-missing-subject': 'Missing Subject',
  } satisfies Record<NpcId, string>,
  shops: {
    'village-weapon-shop': 'Smith',
    'village-armor-shop': 'Armorer',
    'village-item-shop': 'Merchant',
    'village-status-trader': 'Status Trader',
  },
  items: {
    'iron-sword': 'Iron Sword',
    'steel-sword': 'Steel Sword',
    'runed-blade': 'Runed Blade',
    'leather-vest': 'Leather Vest',
    'chain-mail': 'Chain Mail',
    'plate-armor': 'Plate Armor',
    'vitality-charm': 'Vitality Charm',
    'heart-amulet': 'Heart Amulet',
    'life-crystal': 'Life Crystal',
    'ledger-fragment-1': 'Ledger Fragment',
    'tower-depth-sigil': 'Tower Sigil',
    'tower-restoration-core': 'Restoration Core',
    'rift-key': 'Rift Key',
    'tower-heartwood': 'Heartwood',
  },
  clues: {
    'floor1-treasury-overlook':
      'The arch facing the visible treasury is bricked from this side.',
    'floor1-route-mark':
      'Route scratches point toward a connection that returns from below.',
    'floor1-gallery-tally':
      'Tally marks cover the wall, and under them: "Day nine. The wardens no longer let us pass. Whoever finds the Tower Sigil, take it down: the lower stair still knows its shape."',
    'floor1-rear-note':
      'A note wedged in the stone: "The power core is still warm. Carry it below: the sentry who holds the archive releases cannot stand against it."',
    'floor2-paired-release-ledger':
      'A keeper\'s ledger lies open: "The hall releases are paired. Both answer to the sentry posted in the service wing — while it stands, neither gate yields."',
    'floor2-hall-notice':
      'A notice nailed to the shelf: "By keeper order, the descent seal stays shut until the subject who went below comes back up."',
    'floor2-index-card':
      'A torn index card: "Treasury stair, last aisle. The brute posted there answers to no keeper."',
    'floor2-reading-room-glimpse':
      'Through a gap at the foot of the shelving you glimpse a lamplit reading room below. There is no door on this side. A keeper\'s scrawl: "The old shaft climbs to it from the heart of the tower."',
    'floor2-reading-room-index':
      'The reading room\'s index lists one shelf only: "Keeper arms, held back for whoever climbs the old shaft from the heart."',
    'floor3-vault-route-mark':
      'The old route scratches repeat here, but one mark turns back toward the west wall instead of the tower heart.',
    'floor3-crypt-crack':
      'Through a crack in the wall lies a crypt sealed on every side. A stair climbs out of it at the far end, but no door opens onto this floor.',
    'floor3-keeper-final-record':
      'Final keeper record: the paired releases isolated a guardian control fault. The isolation held, but nobody returned to clear it; the same tower flow continued feeding the village until the core began to fail.',
    'floor3-hatch-diagram':
      'A wiring diagram is pinned to the shelf: the heart hatch hangs on three levers, at the foot of the west spur, at the foot of the last gallery, and at the crown of this archive. It opens only while all three are down.',
    'floor3-heart-lockdown-record':
      'The keeper etched one final warning: the guardian lattice is still defending an isolation state two floors down, at the true heart. Break the stalled guardian, recover the Restoration Core, and return it to the village before the tower flow fails completely.',
    'floor3-shaft-record':
      'Carved into the niche: "The keepers\' shaft runs from the heart to the reading room. We sealed every door but the hatches at its ends."',
    'floor4-landing-scratches':
      'Scratched beside the stair: "The heart lies one floor down. The forge warden holds the shaft to the casting gate. Nobody gets past him without the steel the two foremen guard, one in each works."',
    'floor4-linkage-note':
      'A fitter\'s note: "The four casting-gate levers share one old linkage. Throw one and its neighbours jump with it. The gate only opens while all four are down."',
    'floor4-cellar-crack':
      'Through a crack in the flue wall you see the slag cellar: a spiral sealed on every side, with a stair at its heart. Nothing on this floor opens into it.',
    'floor4-foundry-ledger':
      'A foundry ledger: "The old vault stair runs up from the west store. Keep that store guarded."',
    'floor4-shaft-scrawl':
      "A keeper's scrawl on the flue wall: the old shaft climbs from a hatch in Floor 5's west vault, held by the two vault keepers, through this cellar and the crypt above, to the reading room on Floor 2.",
    'floor5-seal-inscription':
      'Scratched beside the stair: "Three wardens keep the sanctum seal, west, south and east. While any of them stands, the heart stays closed."',
    'floor5-lattice-record':
      'The guardian lattice still hums with the old isolation order. Behind it, the Restoration Core waits above a dead lift shaft.',
    'floor6-pad-notice':
      'A keeper\'s notice: "The sluice pads run in pairs — step onto one and it carries you to its twin. The Bulwark in the Settling Tank barely feels a bare blade; claim the pump warden\'s ATK +2 cache before you face it."',
    'floor6-silt-record':
      'A silt-stained record: "The tanks drain into the roots below."',
    'floor6-sluice-log': 'A keeper\'s log: "The roots drink the flow."',
    'floor6-outflow-notice':
      'A keeper\'s notice: "The stair below leads to the cloister."',
    'floor7-bell-rope':
      'A knotted bell-rope: "The four bells hang on one rope — each pull swings the next one too."',
    'floor7-reliquary-record':
      'A reliquary record: the bell-ringers kept the heart awake.',
    'floor8-rift-notice':
      'A keeper\'s notice: "The bridge gate is barred from the far side."',
    'floor8-rift-record':
      "A surveyor's record: the chasm opened when the roots pulled the floor apart.",
    'floor9-crossings-notice':
      'A keeper\'s notice: "Three ways cross each band; any one will do."',
    'floor9-middle-record': "The keepers' tally of who crossed where.",
    'floor10-taproot-notice':
      'A keeper\'s notice: "Twin root wardens hold the heart hatch. Fell both, take the heartwood, and ride the lift home."',
  },
  // Shown when a sealed entrance or a locked portal is bumped.
  access: {
    'village-lift-to-floor5':
      'A lift cage hangs dead in its shaft. Its socket is shaped for a power core.',
    'village-lift-to-floor10':
      "A second lift cage hangs dead at the road's end. Its socket is shaped for a knot of heartwood.",
    'village-mine-entrance':
      'Fallen timbers choke the old mine shaft. The way in is sealed for now.',
    'village-crypt-entrance':
      'An iron grate bars the crypt stair, its lock rusted shut. The way in is sealed for now.',
    'village-barrow-entrance':
      'A great stone rolled across the barrow mouth will not budge. The way in is sealed for now.',
    'floor1-front-to-floor2': 'A crest-shaped socket seals the lower stair.',
    'floor2-depth-to-floor3':
      'The lower keeper seal will not release until the missing subject returns with the warning from below.',
    'floor5-lift-to-village':
      'The lift cage hangs dead. Its socket is shaped for a power core.',
    'floor5-depth-to-floor6':
      'A sealed stair drops beneath the sanctum. It will not open until the village is restored.',
    'floor8-to-floor9':
      'A barred stair drops toward the crossways. Its lock waits for the rift key.',
  },
  notes: {
    'village-tower-stairs-used': 'Stairs connect the village and Floor 1.',
    'floor1-treasury-seen':
      'A sealed treasury is visible from the Entry Court.',
    'floor1-treasury-sealed': 'The treasury arch is bricked from this side.',
    'floor1-route-mark-seen':
      'Route scratches point toward a connection that returns from below.',
    'floor1-depth-seal-seen': 'A crest-shaped socket seals the lower stair.',
    'floor1-depth-stairs-used': 'The lower stair reaches Floor 2.',
    'floor1-rear-stairs-used': 'A second stair returns to the Rear Wing.',
    'floor1-treasury-return-used':
      'A hidden stair behind the treasury reaches Floor 2 — the sealed treasury can be entered from behind.',
    'floor2-paired-release-ledger-read':
      'The keeper paired two hall releases: both stay shut until the service wing sentry falls.',
    'floor2-depth-seal-seen':
      'The lower seal would not release until the missing subject returned with the keeper warning.',
    'floor2-depth-stairs-used': 'The sealed lower stair reaches Floor 3.',
    'floor3-keeper-final-record-read':
      'The final keeper record says the paired releases isolated a failed guardian control state while the tower continued feeding the village system.',
    'floor3-depth-stairs-used':
      'The stair behind the heart sentinel reaches Floor 4.',
    'floor4-depth-stairs-used':
      'The foundry stair reaches Floor 5, the tower heart.',
    'tower-lift-seen':
      'A dead lift cage links the village to the tower heart. Its socket is shaped for a power core.',
    'floor5-deep-stair-seen':
      'A sealed stair beneath the Floor 5 sanctum leads to the deep cisterns; it opens only once the village is restored.',
    'floor5-depth-stairs-used':
      'The deep stair beneath the Floor 5 sanctum reaches the cisterns on Floor 6.',
    'floor6-depth-stairs-used':
      'The outflow stair reaches the cloister on Floor 7.',
    'floor7-depth-stairs-used':
      'The reliquary stair reaches the rift on Floor 8.',
    'floor8-depth-seal-seen':
      "A barred stair in the rift's west half drops toward Floor 9; only the rift key opens it.",
    'floor8-depth-stairs-used':
      'The rift-key stair reaches the crossways on Floor 9.',
    'floor9-depth-stairs-used':
      'The last stair drops to the root floor on Floor 10.',
    'village-heartwood-lift-seen':
      'A second lift cage hangs at the west end of the tower road. Its socket is shaped for a knot of heartwood.',
  } satisfies Record<ObservationFactId, string>,
  dialogue: {
    'warden-main-lead':
      'Search the first floor for the crest that opens the lower stair.',
    'warden-sigil-found':
      'That sigil matches the lower seal. The stair to the next floor should open now.',
    'artisan-find-workshop':
      'My family workshop was sealed inside the tower. Look for its treasury.',
    'artisan-workshop-seen':
      'You saw the workshop treasury from the entrance side. Find a way closer.',
    'artisan-find-other-entrance':
      'The arch is bricked from this side. There must be another entrance from below.',
    'scout-find-marks':
      'An old plan shows a return passage where no corridor should exist. Watch for route scratches.',
    'scout-marks-seen':
      'Those scratches match the old plan. The route probably rejoins from below.',
    'scribe-find-ledger':
      'The tower keeper recorded every mechanism. Bring back any ledger fragment you find.',
    'scribe-fragment-found':
      'This fragment mentions paired mechanisms. More pages must survive deeper in the tower.',
    'warden-subject-returned':
      'You brought them home safely. But that sealed door below the Rear Gallery — what lies beyond it can wait no longer.',
    'subject-returning':
      'I can return to the village on my own. Tell the warden I am safe — and that something still waits below.',
    'subject-village':
      'I am home safe, but what I saw below the Rear Gallery still haunts me. Someone must investigate deeper.',
    'artisan-treasury-route-found':
      "A hidden stair reaches the treasury from below? Go — my family's heirloom can finally be claimed.",
    'artisan-heirloom-recovered':
      'The workshop heirloom is recovered at last. My family thanks you, explorer.',
    'scout-route-verified':
      'So the return connection is real. The old plan was accurate after all — the lost route is verified.',
    'scribe-floor2-ledger-read':
      "Paired guarded releases — so that is what the fragment meant. The keeper's final record must lie deeper in the tower.",
    'warden-restoration-ending':
      'The Restoration Core can restart the tower flow that keeps our village supplied. The guardian lock is broken; we can restore the system at last.',
    'warden-restoration-ending-ledger':
      'The Restoration Core can restart the village supply. The keeper record explains the failure too: the paired releases isolated a guardian control fault, but the isolation was never cleared. We can restore the system with the truth intact.',
    'warden-heartwood-ending':
      'The heartwood — you cut the taproot loose and carried it home. The tower is quiet to its deepest root now, and the village is whole. We owe you everything, explorer.',
    'scribe-final-ledger-read':
      'That final record closes the ledger. The guardians were trapped in an emergency isolation state, and the village kept depending on the same system they were defending.',
    'elder-sealed-crypt':
      'The crypt under the east hill was sealed before I was born. One day someone will have to open it, but not today.',
    'guard-sealed-mine':
      'The old mine collapsed years ago. Nobody goes down there until the shafts are shored up.',
    'child-gold-tip':
      "The tower guards drop coins when you beat them! The shops on Market Row will trade you gear for them, and the Status Trader at the row's west end will sell you strength itself.",
  } satisfies Record<DialogueLineId, string>,
};

export type Messages = typeof en;
