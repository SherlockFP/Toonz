// English copy. Speech lines stay <= 60 characters. text.ts picks the language.
import type { DayPhase, RequestKind, RivalId } from './types'

export type RivalLineKey = 'greet' | 'grab' | 'tagged' | 'tagYou' | 'tagWarn' | 'caught' | 'bank' | 'idle' | 'dare' | 'prismSeen'
export type GuardianLineKey = 'notice' | 'chase' | 'lost' | 'catch' | 'nap' | 'shoo' | 'berry'

export const RIVAL_INFO: Record<RivalId, { name: string; blurb: string; habit: string }> = {
  tansy: { name: 'Tansy', blurb: 'Ten and three quarters. Chasing her grandma\'s egg record.', habit: 'Whistles one bright note before she ducks through a hedge.' },
  bram: { name: 'Bram', blurb: 'Measures things. Apologises to whatever startles him.', habit: 'Takes the wide path. Jumps at snorts, then goes anyway.' },
  nell: { name: 'Nell', blurb: 'Keeps a notebook of everyone\'s escapes.', habit: 'Remembers your last escape better than you do.' },
}

export const RIVAL_LINES: Record<RivalId, Record<RivalLineKey, string[]>> = {
  tansy: {
    greet: [
      'Morning! I have been up since the rooster blinked.',
      'Oh, it is you. Good. I like a fair race.',
      'I am ten and three quarters, you know.',
      'Grandma got eleven eggs in one day. Eleven!',
      '*whistles one bright note* Just warming up.',
      'Fast shoes on? Mine are fast. I checked.',
      'Nice hat. Mine is better. Do not look.',
      'I did three laps of the hedge already. Warm-up.',
    ],
    grab: [
      'Mine! I called it with my eyes.',
      'Got it! Do not look so surprised, I am quick.',
      'Pocketed. Next!',
      'Ha! Grandma never grabbed one that fast.',
      'One more and I am past Tuesday\'s score.',
      'Tucked in my shirt. It is wiggling. Hello.',
      'Is that a record pace? I think it is.',
      'Snatch and go. That is the whole trick.',
    ],
    tagged: [
      'Hey! That was a warm-up tag, not a real one.',
      'Okay, okay, you are quick. Now I am annoyed.',
      'Tagged! My knee did that on purpose.',
      'I let you. Mostly.',
      'Ow, my dignity. Race me again.',
      'You are very fast for someone so calm.',
      'Rematch. Right now. I am not even sorry.',
    ],
    tagYou: [
      'Tag! You are slow today, are you sleepy?',
      'Tag! *whistles* Easy as eggs.',
      'Got you! Ten and three quarters strikes again.',
      'Tag! Your turn to be the egg.',
      'Tag, you are it, and also behind.',
      'Gotcha! Grandma would be proud. Probably.',
      'Tag! Do not tell my knees I ran that.',
    ],
    tagWarn: [
      'Careful! I am right behind you.',
      'Here I come! *whistles*',
      'Ready or not, tag incoming!',
    ],
    caught: [
      'Bonk! That hedge is too bouncy.',
      'That guardian cheated. It was looking.',
      'Back to the fork. Fine. Fine!',
      'Do not write this down. Nell, I see you.',
      'My whistle was too loud. Lesson learned.',
      'That does not count. I was tying a shoe.',
      'Ow. At least I kept my hat.',
    ],
    bank: [
      'Home! Add it to the board, please.',
      'Banked! Personal best. Do not mention the last one.',
      'Safe and sound and a little sweaty.',
      'Another one for the record book.',
      'Dropped it on my mat. Mat approves.',
      'Done! Grandma, take notes.',
      'Delivery complete. I want a medal. A small one.',
    ],
    idle: [
      '*whistles one bright note*',
      'Do you think eggs can hear? I think they can.',
      'Counting my steps. Lost count. Starting again.',
      'If I stand really still the hedge cannot see me.',
      'I tied my laces twice. For luck.',
      'Eleven eggs. Eleven. I will do twelve.',
      'Is that a fast cloud? It is racing me.',
      'Tapping my foot. Do not read into it.',
    ],
    dare: [
      'Race you to the next egg!',
      'First to the hedge buys the berries!',
      'I bet I beat you home. Bet a berry!',
      'Three eggs before sundown. Go!',
      'Loser carries the winner\'s hat. Ready?',
      'Count of three. One. Two. Went!',
      'Beat me once and I will whistle your name.',
      'Dare you to go the short way. Past the big one.',
    ],
    prismSeen: [
      'Was that a prism? Grandma never got a prism!',
      'Okay. That one I am telling everyone about.',
    ],
  },
  bram: {
    greet: [
      'Oh! Hello. Sorry, hello.',
      'Good morning. It is 40 paces to the fence.',
      'I measured the meadow. It is bigger than yesterday.',
      'I brought a ruler. For eggs. Do not laugh.',
      'Sorry, did I startle you? I startled myself.',
      'Nice day. Wind is a little northwest, I think.',
      'Please go ahead. No, you. No, I insist.',
      'I only jumped a little. Almost not at all.',
    ],
    grab: [
      'Got one. It is warm. Sorry, little egg.',
      'Picked up. Very carefully. Two hands.',
      'Seven inches tall. I will write that down.',
      'Pardon me, egg. Coming through.',
      'I think it said thank you. Maybe the wind.',
      'Got it! Please do not startle me now.',
      'Oh, it is heavier than it looks. Sorry.',
      'Wrapped in my scarf. For safety.',
    ],
    tagged: [
      'Oh! Sorry! I did not see you. Good tag.',
      'Eep. That was fast. Please do not tell the egg.',
      'Tagged. I will measure my recovery.',
      'Okay. That is fair. Sorry for being slow.',
      'You are lovely and also very quick.',
      'I thank you for the tag. And I apologise.',
      'My knees did the shaking. Not me.',
    ],
    tagYou: [
      'Tag! Sorry! Tag, I mean. Sorry.',
      'I tagged you. Oh no. Is that okay?',
      'Tag. Please run now. Gently.',
      'Tagged! I am as surprised as you are.',
      'Tag! I hope that was a polite amount of touch.',
      'Got you! Excuse me. Sorry. Got you.',
      'Tag! Do not hurry. Actually, hurry.',
    ],
    tagWarn: [
      'Sorry, I am about to tag you.',
      'Heads up. I am coming. Gently.',
      'Um, I am right behind you. Sorry.',
    ],
    caught: [
      'Eep! It snorted! I am fine. Sorry.',
      'I skipped the wide path. That was the mistake.',
      'Back to the fork. Apologies to everybody.',
      'It looked at me. Very directly. I stopped.',
      'I should have measured the distance. Twice.',
      'I think I yelled. A little. Sorry, bushes.',
      'Note to self: bigger loop next time.',
    ],
    bank: [
      'Home! Safe! Sorry, it is just a lot of home.',
      'Banked. 312 paces. A new record for careful.',
      'I made it. I would like to sit down.',
      'The egg is fine. I checked it three times.',
      'Delivered! My hands are only slightly shaking.',
      'Safe. Please clap quietly.',
      'It is home. I am home. We are both home.',
    ],
    idle: [
      'Measuring this rock. It is rock-sized.',
      'Was that a snort? No. My stomach. Sorry.',
      'I like the wide path. It likes me too.',
      'Fifty-two clovers on this patch. Fifty-three.',
      'I am being brave. It is mostly standing still.',
      'Sorry, I was humming. Do not mind me.',
      'Counting clouds. They keep changing the count.',
      'If I stay quiet the guardians stay quiet. Probably.',
    ],
    dare: [
      'Race? A small one. Not too fast. Sorry.',
      'I could try the short way. Maybe. Next to you.',
      'I will go first. Just this once. Please watch.',
      'Dare you to a gentle race. Gentle!',
      'Whoever gets home first, no gloating. Only a little.',
      'Fair race? I will take the wide path. For fairness.',
      'I dare myself. You can watch.',
      'Ready? Sorry. Go. Sorry.',
    ],
    prismSeen: [
      'I saw the colours from here. I sat down. Sorry.',
      'A prism. I measured the beam. It is very tall.',
    ],
  },
  nell: {
    greet: [
      'You again.',
      'Page nine. You are in it. Do not ask.',
      'Morning. You escaped via the left reed last time.',
      'I brought a pencil. Draw your own conclusions.',
      'Hm. You look rested. I have noted it.',
      'Good, a witness. I need one.',
      'Oh, hello. I have seven pages on you.',
      'Do not mind me. I am just not writing.',
    ],
    grab: [
      'Ha. Noted.',
      'One. I keep count better than you do.',
      'Taken. Mark the time.',
      'Egg acquired. Dry as a cracker. Good.',
      'That was three seconds slower than yesterday.',
      'Stolen is such a strong word. Borrowed. Forever.',
      'In the bag. Do not look in the bag.',
      'Observe. Learn. Take.',
    ],
    tagged: [
      'Rematch.',
      'Hm. I lost one. I will log that.',
      'Lucky. Note: lucky.',
      'You tagged me. I am writing your name down.',
      'Again. Best of three. Best of seven.',
      'Interesting. That was not in the notebook.',
      'Fine. You get a star. Small.',
    ],
    tagYou: [
      'Tag.',
      'Tag. Another entry for the book.',
      'You are it. Try to look surprised.',
      'Tag. That is the fourth time. I counted.',
      'Tag. Read page nine.',
      'Tagged you. You owe me a rematch.',
      'Tag. Do not take it personally. Take it notebookly.',
    ],
    tagWarn: [
      'Noted: you are within reach.',
      'Three steps. Two. Brace yourself.',
      'I see you. Run if you like.',
    ],
    caught: [
      'Hm.',
      'Caught. First time this week. Do not smile.',
      'It saw me. Writing that down: it saw me.',
      'I miscounted the guardian. It happens. Never.',
      'Back to the fork. Do not write this one.',
      'Bonk. Page twelve, bottom corner.',
      'Fine. I will study the angle. Tonight.',
    ],
    bank: [
      'Noted.',
      'Banked. That is one more than Bram.',
      'Done. Add one to my column.',
      'Home. Slightly late. Do not tell anyone.',
      'Delivered. Please clap a normal amount.',
      'In the book. Next.',
      'I had a plan. It worked. Let us not discuss it.',
    ],
    idle: [
      '*scratches in notebook*',
      'Still thinking. Do not interrupt.',
      'Everyone has a tell. Yours is your left foot.',
      'I like rematches. I like winning rematches more.',
      'Tansy whistles. Bram apologises. You hum.',
      'I will have a theory by noon. Maybe.',
      'Watching. Always watching. Mostly clouds.',
      'This notebook is full. I am starting a second one.',
    ],
    dare: [
      'Creek. Now.',
      'Rematch. Best of five. I will bring the pencil.',
      'You against me. Last egg to the mat wins.',
      'I dare you to use the same route twice.',
      'Race. Loser buys the stationery.',
      'Go ahead and run. I have all day. And a notebook.',
      'Scores are not even. Fix that.',
      'One more race. For the record.',
    ],
    prismSeen: [
      'Prism. Noted. Page forty, underlined twice.',
      'I wrote down the time. And the colours. All of them.',
    ],
  },
}

export const RIVAL_STORY: Record<RivalId, { title: string; lines: string[] }[]> = {
  tansy: [
    { title: 'Grandma\'s Record', lines: ['Grandma got eleven eggs in one day.', 'It is on the shed door. In chalk.', 'I am going to beat it. I have a plan.', 'The plan is running. Fast.'] },
    { title: 'Ten and Three Quarters', lines: ['I am ten and three quarters.', 'Grandma was ten and a half when she did it.', 'I am a quarter older. That is a quarter slower.', 'That is not how age works, Tansy. Hush.'] },
    { title: 'The Whistle', lines: ['Grandma taught me the whistle.', 'One bright note means the coast is clear.', 'It also means I am nervous. Do not tell.', 'Whistle with me. Quietly. Guardians listen.'] },
    { title: 'Nine Eggs', lines: ['Nine! A personal best!', 'I want to cry and shout at the same time.', 'I did it with you chasing me. Thanks. Mostly.', 'Two more. Two! Tomorrow, maybe.'] },
    { title: 'Eleven', lines: ['Eleven. I did it. I did it.', 'I chalked it right under Grandma\'s. Not over.', 'Grandma says it is a tie. I say fine.', 'Now I want twelve. Come race me.'] },
  ],
  bram: [
    { title: 'The Wide Path', lines: ['I always take the wide path.', 'It is 40 paces longer. I measured twice.', 'It is also quiet. And the guardians are lazier.', 'You may call it cowardly. I call it accurate.'] },
    { title: 'The Snort', lines: ['That snort was behind me. Exactly behind me.', 'I jumped. Four inches. Straight up.', 'I did not run. I want that written down.', 'Okay. I ran a little. Sideways.'] },
    { title: 'Brave, Slightly', lines: ['I am not brave. I just keep going.', 'Going while scared is a kind of brave, Nell says.', 'Nell says it as a fact. Not as a kindness.', 'I think I will take it anyway.'] },
    { title: 'The Short Way', lines: ['I took the short way today.', 'Past the big one. I did not look at it.', 'My legs are proud of me. My stomach less.', 'I apologised to the guardian afterward. It sighed.'] },
    { title: 'Measured Courage', lines: ['I made a ruler for courage.', 'It is just a stick. But I stood next to it.', 'I am one stick tall. A good stick.', 'Thank you for racing me. Sorry for the trouble.'] },
  ],
  nell: [
    { title: 'The Notebook', lines: ['Yes, I keep a notebook.', 'It lists every escape. Yours are in blue.', 'I am not spying. I am studying.', 'You have a nice hop. I wrote that too.'] },
    { title: 'Rematches', lines: ['I lost to you once. Once.', 'It was a fluke. A very consistent fluke.', 'I want a rematch. Best of five.', 'If I win, you read my notes aloud.'] },
    { title: 'Page Twelve', lines: ['Page twelve is just your name.', 'Over and over. In a column.', 'I was not obsessed. I was thorough.', 'You may stop looking at it now.'] },
    { title: 'A Small Concession', lines: ['You are quicker than I thought.', 'I would like that on the record. Quietly.', 'I made you a star. A small one. Do not frame it.', 'Do not tell Tansy. She will whistle about it.'] },
    { title: 'The Last Page', lines: ['I ran out of pages. First time ever.', 'I tore out the last page. It is for you.', 'It says: good race. That is all it says.', 'Rematch tomorrow. Bring a pencil.'] },
  ],
}

export const GUARDIAN_LINES: Record<string, Record<GuardianLineKey, string[]>> = {
  motherClover: {
    notice: ['One... two... was that three?', 'Who is counting my eggs? Besides me?', 'I count nine. I should count ten.', 'Little thief? Little... visitor?', 'My clover is shaking. Mm.', 'Stay where I can count you.'],
    chase: ['Back! Put back! Back, back, back!', 'Eleven, twelve, you are on my list!', 'Those are mine, and also the eggs!', 'Slow down so I can count you!', 'Come here, dear. I need to count you.', 'I just want the egg back!'],
    lost: ['Where did you go? Eleven... twelve...', 'Never mind. I will count again.', 'One, two, three... who was I chasing?', 'Hm. The clover knows. It is not telling.'],
    catch: ['Got you. And one more for the count.', 'Gently now. Put the egg back, dear.', 'Counted. Back to the fork with you.', 'There. I knew it was nine.'],
    nap: ['One sheep, two sheep... eggs, eggs...', 'Just a small count. Very small.', '*snore* ...ten... *snore*', 'I am not asleep. I am thinking in order.'],
    shoo: ['Go on, shoo, I am counting.', 'Off with you, I have a lot of eggs.', 'Out of my clover, please. Gently out.', 'Shoo. You are making me lose my place.'],
    berry: ['A berry? For me? ...Count it as a gift.', 'Oh, you should not. I will count it though.', 'Mm. Berry. One. I will hold on to it.', 'Fine. You may borrow one egg. One.'],
  },
  oldPondmaw: {
    notice: ['Something... ripples...', 'I feel it. In the mud. A small foot.', 'Hm. Visitor. Visitors are rarely early.', 'Who stirs my pond? Slowly. Say it slowly.', 'The reeds have told me about you.'],
    chase: ['I... am... coming... for you...', 'Run, if you like. I am quite fast. Eventually.', 'Hold. Still. Please. I am almost there.', 'I have been chasing since last Tuesday.', 'You cannot outpace a pond. Only outlast it.'],
    lost: ['Where... did you go... little one...', 'The mud has forgotten you. How rude.', 'Gone. As the tide goes. As eggs go.', 'Hm. I will remember. For a while.'],
    catch: ['There. I did say. Eventually.', 'Caught. Do not look so grand about it.', 'Back you go, little ripple.', 'Ah. At last. It took a season. Perhaps two.'],
    nap: ['I shall rest. For a decade.', 'Zzz... still... listening... zzz...', 'A short nap. Do not touch the egg.', '*bubble* ...grand... *bubble*'],
    shoo: ['Leave my reeds, small thing.', 'You have the look of someone leaving.', 'Be off. Gently. And do not rush me.', 'Go. Before I think about it further.'],
    berry: ['A berry. How nice. Very slowly nice.', 'I accept. The pond accepts.', 'Hm. Sweet. Like the old days. Slightly.', 'Take one egg. A tiny one. Do not wake the pond.'],
  },
  hushwing: {
    notice: ['I was not sleeping. I was resting my eyes.', 'Hm? Who goes? I was awake.', 'I saw that. I definitely saw that.', 'Quiet. I was thinking very loudly.', 'Wait. Who is in my woods?', 'Who? ...Hoo. Right. Me.'],
    chase: ['I was not asleep, you cannot do this!', 'Stop. I am awake. I am so awake!', 'Wings are out. Very much out!', 'You are loud. I am quiet. Come here.', 'This is not a nap. This is a chase!', 'Hoo-ah! Do not look at my nightcap!'],
    lost: ['Where did you go? I was awake for that.', 'Hm. Must have blinked.', 'Gone? I was watching. Mostly.', 'The woods keep secrets. So do I. Mostly.'],
    catch: ['See? Awake. Very awake.', 'Caught! I was not even tired.', 'Back to the fork. I will be here. Awake.', 'There. That was efficient. And alert.'],
    nap: ['I am not sleeping. I am recharging eyelids.', 'Just a moment. For focus.', '*soft hoot* I heard that.', 'Do not tell anyone I closed them.'],
    shoo: ['Shoo. I have a busy schedule of staring.', 'Move along. I am on duty. Awake.', 'Out. I need to be resting. I mean observing.', 'Go. You are in my sleepless zone.'],
    berry: ['A berry? I was just about to eat. Awake.', 'Fine. I accept. Awake and fed.', 'Mm. Not asleep. Just chewing.', 'Take one. I did not see. I was resting.'],
  },
  grumbleram: {
    notice: ['Hm? Sorry, rock. Did not see you there.', 'Mm. Is that a visitor? Sorry, sorry.', 'Hello, boulder. Excuse me. Hello, small one.', 'Oh. Oh. I should say something.', 'Excuse me. Who is that? Sorry!', 'Sorry for the stomping. Sorry!'],
    chase: ['Sorry! Sorry! COMING THROUGH!', 'Excuse me, rock! Sorry! Excuse me, you!', 'I do not want to stomp! But here I am!', 'Pardon me, cliff! Pardon me, egg thief!', 'This is not personal! Sorry!', 'RAM! I mean sorry! RAM! Sorry!'],
    lost: ['Hm. Sorry. Lost you. Sorry, rock.', 'Where? Excuse me? Apologies, pebble.', 'Gone. Good. I mean, sorry.', 'I will stand here and be apologetic.'],
    catch: ['Got you. Sorry. Sorry about that.', 'Caught. Sorry. Back to the fork.', 'That was a bonk. A polite bonk.', 'Excuse me, I will put you back. Gently.'],
    nap: ['Sorry, boulder. Just a nap.', 'Zzz... sorry... zzz...', 'Do not mind me. Resting. Apologies.', '*rumble* ...sorry... *rumble*'],
    shoo: ['Sorry, but please go. Sorry.', 'Off you go. I am sorry about it.', 'Shoo. Sorry. Shoo.', 'Move along. Excuse me. Move along.'],
    berry: ['A berry? Thank you. Sorry for being surprised.', 'For me? Sorry. Thank you.', 'Mm. Sweet. Sorry, rock, you can have a bite.', 'Take an egg. Sorry. I mean, thank you.'],
  },
}

export const VILLAGERS: { id: string; name: string; who: string }[] = [
  { id: 'hollis', name: 'Grandpa Hollis', who: 'Retired fence-builder. Still tests every post with a polite shove.' },
  { id: 'wren', name: 'Wren', who: 'Ferry-keeper. Her boat has no river yet. She keeps it ready.' },
  { id: 'pim', name: 'Mayor Pim', who: 'Mayor of eleven people. Keeps a very serious hat for it.' },
  { id: 'dottie', name: 'Dottie Quill', who: 'Baker. Names every loaf and sighs when one gets sold.' },
  { id: 'fennel', name: 'Fennel', who: 'Weather-watcher. Has predicted rain correctly twice this year.' },
  { id: 'osk', name: 'Osk', who: 'Boot-mender. Talks to the boots. They are good listeners.' },
  { id: 'marlow', name: 'Aunt Marlow', who: 'Keeper of the lost-and-found. Everything in it is hers somehow.' },
  { id: 'tibb', name: 'Tibb', who: 'Lamp-lighter. Afraid of the dark. Excellent at it anyway.' },
]

// Variant picked by need so the same request always reads the same
const pick = (v: string[], n: number) => v[Math.abs(n) % v.length]
const s = (n: number) => (n > 1 ? 's' : '')

export const REQUEST_TEXT: Record<RequestKind, (target: string, need: number) => string> = {
  bringBiome: (t, n) => pick([
    `Could you bring ${n} egg${s(n)} from ${t}? I am rather fond of them.`,
    `I need ${n} egg${s(n)} from ${t}. For a recipe I will not describe.`,
    `${n} egg${s(n)} from ${t}, if you are passing. Even if not.`,
  ], n),
  bringMutation: (t, n) => pick([
    `I would love ${n} ${t} egg${s(n)}. Do not ask why. It is for a hat.`,
    `Bring me ${n} ${t} egg${s(n)}. I will put them on a shelf and stare.`,
    `${n} ${t} egg${s(n)}, please. I am extremely serious about this.`,
  ], n),
  cleanRun: (_t, n) => pick([
    `Get ${n} egg${s(n)} home unseen. I will watch with my eyes closed.`,
    `Sneak ${n} egg${s(n)} past the guardians. Tiptoe like it is my birthday.`,
    `${n} unseen egg${s(n)}, please. Wear soft shoes.`,
  ], n),
  hatchSpecies: (t, n) => pick([
    `Hatch ${n} × ${t}. I have named them already. Do not tell them.`,
    `I would like to meet ${n === 1 ? 'a' : n} ${t}${n === 1 ? '' : 's'}. Properly. With tea.`,
    `${t} × ${n}, hatched and happy. I will wait right here.`,
  ], n),
  tagRival: (t, n) => pick([
    `Tag ${t} ${n} time${s(n)}. Gently. It is a respectful tag.`,
    `Could you tag ${t} ${n} time${s(n)}? Their pride needs the exercise.`,
    `${t} has been boasting. Tag them ${n} time${s(n)}.`,
  ], n),
  patTimes: (_t, n) => pick([
    `Give your creatures ${n} pat${s(n)}. They keep looking at me meaningfully.`,
    `${n} pat${s(n)}, please. Spread them around evenly.`,
    `Pat your creatures ${n} time${s(n)}. It is medicine, I am told.`,
  ], n),
  earnCoins: (_t, n) => pick([
    `Earn ${n} coins for me, if you can. The roof wants fixing.`,
    `I need ${n} coins to buy a very small gate. Can you earn them?`,
    `Bring in ${n} coins. I have a plan. It involves lunch.`,
  ], n),
}

export const TUTORIAL: string[] = [
  'Follow the arrow to the meadow.',
  'Grab an egg from a nest.',
  'Bring it home to your mat.',
  'When it is ready, walk to the incubator and press Hatch.',
  'Give your new friend a pat.',
]

export const HINTS: string[] = [
  'Walk slowly in tall grass to hide.',
  'Guardians turn their heads. Count to three, then move.',
  'Never take the same route twice. They remember.',
  'A berry in hand can calm a grumpy guardian.',
  'Eggs are heavier than they look. Walk like you mean it.',
  'Night eggs are starry. They are worth more.',
  'After rain, mossy eggs appear. Wear boots.',
  'Dawn eggs are dewy. Early birds get glitter.',
  'Golden eggs are very rare. Do not squeal. They hear squeals.',
  'Pats raise bond. Bond raises income. Be affectionate.',
  'Creatures at home earn coins while you are away.',
  'Rivals will tag you. Tag them back. It is polite.',
  'If you get caught, you only lose the egg. Nobody is hurt.',
  'A clean run means nobody saw you. Quiet pays.',
  'Check the incubators to see what is nearly ready.',
  'Bluffs are steep. Take a breath. Then take the stairs.',
  'Guardians nap sometimes. Do not take it personally.',
  'Request notes pay in coins and berries. Read them twice.',
  'Running makes noise. Tiptoeing makes friends.',
  'You can always run home. Home is the safest place.',
]

export const HATCH_LINES: string[] = [
  'Hello, you.',
  'Oh! There you are.',
  'Welcome. Mind the mat.',
  'Well, look at that face.',
  'Ah. You are real.',
  'Hi. I am a little sticky too.',
  'You came out well. Very well.',
  'Hello. We were just talking about you.',
  'Careful, shell bits. Hello!',
  'You are exactly the right size.',
  'I made you a spot. Right here.',
  'Welcome home. Do not eat the mat.',
  'Look who has eyes!',
  'Good morning, small one.',
  'You arrived. I was starting to worry.',
  'Hello. I am the one with berries.',
  'Take your time. Stretch.',
  'First day. Great job so far.',
  'You are so new. I am so happy.',
  'Hello. Yes, this is the whole house.',
]

const LETTER_OPEN: ((t: string) => string)[] = [
  (t) => `You were gone about ${t}. The house stayed in one piece, mostly.`,
  (t) => `${t} passed while you were away. Nobody noticed. The creatures did.`,
  (t) => `After ${t}, the mat has grown quite attached to your absence.`,
]
const LETTER_FROM = ['Grandpa Hollis', 'Wren', 'Mayor Pim', 'Dottie Quill', 'Aunt Marlow']

export const LETTER = (r: { seconds: number; coins: number; readyEggs: number }): { from: string; body: string } => {
  const mins = Math.max(1, Math.round(r.seconds / 60))
  const t = mins >= 90 ? `${Math.round(mins / 60)} hours` : `${mins} minute${s(mins)}`
  const open = LETTER_OPEN[(mins + r.readyEggs) % LETTER_OPEN.length](t)
  const coins = r.coins <= 0
    ? 'Nothing to report in coins, which is also information.'
    : r.coins < 50
      ? `Your friends earned ${r.coins} coins. A tidy little pile.`
      : `Your friends earned ${r.coins} coins. They are quietly proud.`
  const eggs = r.readyEggs > 0
    ? `${r.readyEggs} egg${s(r.readyEggs)} ${r.readyEggs > 1 ? 'are' : 'is'} ready and waiting politely.`
    : 'No eggs are ready yet, but they are working on it.'
  return { from: LETTER_FROM[(mins + r.coins) % LETTER_FROM.length], body: `${open} ${coins} ${eggs}` }
}

export const STAMPS: Record<string, string> = {
  firstHatch: 'First Hatch',
  cleanRun: 'Unseen',
  nearMiss: 'Phew',
  firstGolden: 'Something Shiny',
  firstStarry: 'Night Owl Egg',
  firstMossy: 'Mud Between Toes',
  firstDewy: 'Early Bird',
  bond5: 'Best Friends',
  tagBack: 'Tag, You Are It',
  allMeadow: 'Meadow Regular',
  allMarsh: 'Marsh Squelcher',
  allWoods: 'Woods Whisperer',
  allBluffs: 'Bluffs Climber',
  'hatch:buttonback': 'Hello, Buttonback',
  'hatch:tasselhop': 'Hello, Tasselhop',
  'hatch:cloverhorn': 'Hello, Cloverhorn',
  'hatch:siltpuff': 'Hello, Siltpuff',
  'hatch:cupbill': 'Hello, Cupbill',
  'hatch:lanternfin': 'Hello, Lanternfin',
  'hatch:spooltail': 'Hello, Spooltail',
  'hatch:needleowl': 'Hello, Needleowl',
  'hatch:duskloom': 'Hello, Duskloom',
  'hatch:pebbletoe': 'Hello, Pebbletoe',
  'hatch:fanram': 'Hello, Fanram',
  'hatch:kitecrest': 'Hello, Kitecrest',
  'hatch:mistlewick': 'Hello, Mistlewick',
  'hatch:puddlequill': 'Hello, Puddlequill',
  'hatch:lanterncub': 'Hello, Lanterncub',
  'hatch:starhoof': 'Hello, Starhoof',
  allEpics: 'All the epics',
}

export const UI_TEXT = {
  carryPrompt: 'Bring it home!',
  grabPrompt: 'Grab',
  patPrompt: 'Pat',
  tapIncubator: 'Tap to hatch',
  caught: [
    'Bonk. Back to the fork.',
    'Spotted. The egg stays here.',
    'Caught. Nobody is hurt. Everybody is sighing.',
    'Back to the fork you go.',
    'Too slow. Or too loud. Possibly both.',
    'The guardian tidied up your egg.',
  ],
  caughtBy: 'Caught by {name}',
  cleanRun: 'Clean run! Nobody saw you.',
  nearMiss: 'Phew. That was close.',
  banked: 'Egg banked!',
  bankedMany: '{n} eggs banked!',
  tagged: 'Tagged!',
  taggedBack: 'Tag back!',
  biomeLocked: {
    meadow: 'The meadow is open to everybody.',
    marsh: 'Glassreed Marsh is not ready for you yet. Earn more coins.',
    woods: 'Moonpine Woods needs more coins. And braver shoes.',
    bluffs: 'Cinderstep Bluffs are too steep for now. Keep saving.',
  },
  offlineLetterTitle: 'A letter while you were away',
  collect: 'Collect',
  close: 'Close',
  back: 'Back',
  ok: 'OK',
  cancel: 'Cancel',
  confirm: 'Sure',
  tabs: { home: 'Home', creatures: 'Creatures', eggs: 'Eggs', requests: 'Requests', stamps: 'Stamps', settings: 'Settings' },
  titles: {
    creatures: 'Your Creatures',
    eggs: 'Incubators',
    requests: 'Requests',
    stamps: 'Stamp Book',
    settings: 'Settings',
    shop: 'Shop',
    rivals: 'Rivals',
  },
  empty: {
    creatures: 'No creatures yet. Eggs make them.',
    eggs: 'Nothing is hatching. Go find an egg.',
    requests: 'Nobody needs anything. Suspicious.',
    stamps: 'No stamps yet. Go do something.',
  },
  confirmDialog: {
    reset: 'Start over? Your creatures will miss you.',
    release: 'Say goodbye to this creature?',
    spend: 'Spend {n} coins?',
  },
  settings: {
    sound: 'Sound',
    music: 'Music',
    haptics: 'Vibration',
    quality: 'Graphics',
    qualityLow: 'Battery saver',
    qualityHigh: 'Fancy',
    language: 'Language',
    reset: 'Start over',
  },
}

/** system-side copy: toasts, unlock labels, project and migration messages */
/** Plaza villager barks: phase = by day phase (shower = rain), {c} in hatch lines = the creature's name. Lines split with a newline. */
export interface VillagerBarks {
  phase: Record<DayPhase, string[]>
  hatch: { rare: string[]; plain: string[] }
  project: { done: string[]; open: string[] }
}
export interface SysText {
  /** keyed by stamp id, or `dare:<item>` for dare rewards */
  unlock: Record<string, string>
  streak: Record<string, string>
  mutation: Record<string, string>
  projectDone: (name: string) => string
  requestDone: (by: string) => string
  dareToast: (who: string, biome: string) => string
  runaway: (biome: string) => string
  epicFirst: (name: string) => string
  homeSweet: string
  /** rival time trials (src/systems/trials.ts); cover = remark when you hid on the way, lost = Bram when nobody was beaten */
  trials: {
    start: (biome: string, bram: string, tansy: string, nell: string) => string
    time: (ms: number) => string
    result: (time: string, best: boolean) => string
    caught: string
    retry: string
    noEgg: string
    cover: Record<'meadow' | 'marsh' | 'woods' | 'bluffs', string>
    chased: Record<RivalId, string>
    dash: Record<RivalId, string>
    clean: Record<RivalId, string>
    lost: (time: string) => string
    colour: Record<'meadow' | 'marsh' | 'woods' | 'bluffs', string>
  }
  /** Egg Stand in the plaza (src/systems/stand.ts) */
  stand: {
    title: string
    sub: string
    closed: string
    empty: string
    fresh: string
    note: string
    bought: (name: string) => string
  }
  daily: {
    title: string
    sub: string
    choices: Record<'coins' | 'berries' | 'egg', { name: string; blurb: (n: number) => string }>
    got: { coins: (n: number) => string; berries: (n: number) => string; berriesFull: (n: number, coins: number) => string; egg: (name: string) => string }
    empty: string
    bonus: string
    waiting: (n: number) => string
  }
  finds: {
    names: Record<string, string>
    decor: Record<'meadow' | 'marsh' | 'woods' | 'bluffs', string>
    setDone: (biome: string) => string
    count: (have: number, total: number) => string
  }
  errand: (mut: string) => string
  needsFirst: (name: string) => string
  hatchFirst: (need: number, have: number) => string
  needsCoins: (n: number) => string
  already: string
  unknownProject: string
  stillToDo: (names: string) => string
  noFeather: string
  keeps: string[]
  resets: string[]
  perks: [string, string, string]
  /** milestone labels by id (epic ones come from milestoneEpic) */
  milestones: Record<string, string>
  milestoneEpic: (name: string) => string
  /** prism mutation: milestone label, stamp label, wardrobe unlock toast */
  prism: { milestone: string; stamp: string; unlock: string }
  milestoneToast: (label: string) => string
  villagers: Record<string, VillagerBarks>
  /** said once, by the next villager you talk to, after a prism hatch ({c} = creature name) */
  prismVillage: Record<string, [string, string]>
  /** Migration rank flex: laurel + plaza statues */
  rank: {
    chip: (n: number) => string
    laurel: [string, string, string]
    title: (n: number) => string
    plaque: (n: number) => string
    sendoffLaurel: (n: number, laurel: string) => string
    statueNew: (name: string) => string
    statueNone: string
    sendoffStar: (n: number) => string
  }
  decor: {
    act: string
    names: Record<string, string>
    placed: (name: string) => string
    cleared: (name: string) => string
    costs: (name: string, n: number) => string
    bought: (name: string, n: number) => string
    unlocked: (name: string) => string
  }
  pets: { giftCoins: (name: string, n: number) => string; giftFlower: (name: string) => string }
  /** egg quirks: names, carry-chip hints, toasts */
  quirks: {
    heavy: string; shiny: string; wobbly: string
    heavyHint: string; shinyHint: string; wobblyHint: string
    unseen: (pct: number) => string
    bonus: (kind: string, coins: number) => string
    wobbleDrop: string
  }
}
export const SYS: SysText = {
  unlock: {
    firstGolden: 'Sunflower beanie colour', allMeadow: 'Clover beanie colour', allMarsh: 'Puddle beanie colour',
    'quest:colour:#ffb020': 'Marigold beanie colour',
    allWoods: 'Dusk beanie colour', allBluffs: 'Ember beanie colour', bond5: 'Cloud beanie colour', nearMiss: 'Close-call beanie colour',
    'dare:hat:bow': "Tansy's bow", 'dare:colour:#ff4d6d': 'Strawberry pink', 'dare:colour:#3fd0c9': 'Pond teal',
    'dare:hat:cap': "Bram's flat cap", 'dare:colour:#3d8bff': 'Boardwalk blue', 'dare:colour:#ffd23f': 'Mustard yellow',
    'dare:hat:straw': "Nell's straw hat", 'dare:colour:#7ed957': 'Fern green', 'dare:colour:#e0359b': 'Berry magenta',
  },
  streak: {
    motherClover: 'Three in a row. Mother Clover is starting to take it personally.',
    oldPondmaw: 'Three in a row. Old Pondmaw has checked his lily pad hat twice.',
    hushwing: 'Three in a row. Hushwing did not hear a thing. Again.',
    grumbleram: 'Three in a row. Grumbleram is stamping at the wrong patch of grass.',
  },
  mutation: { plain: 'Plain', dewy: 'Dewy', mossy: 'Mossy', starry: 'Starry', golden: 'Golden', prism: 'Prism' },
  projectDone: (name) => `${name}: done!`,
  requestDone: (by) => `${by} is happy: request done!`,
  dareToast: (who, biome) => `${who} dares you: the ribbon egg in ${biome}.`,
  runaway: (biome) => `A runaway golden egg is hopping around ${biome}!`,
  epicFirst: (name) => `A ${name}. Fennel says he has only ever seen a drawing of one.`,
  homeSweet: 'Home sweet yard',
  trials: {
    start: (biome, bram, tansy, nell) => `${biome} trial. Bring the flagged egg to your mat. Bram ${bram}, Tansy ${tansy}, Nell ${nell}.`,
    time: (ms) => `${(ms / 1000).toFixed(1)} s`,
    result: (time, best) => (best ? `${time}. New personal best.` : `${time}.`),
    caught: 'Caught. No harm done. The flag is still there; try again.',
    retry: 'The flagged egg went somewhere else. Try again from the flag.',
    noEgg: 'The nest is empty right now. Give it a minute.',
    cover: {
      meadow: 'You went through the reeds? Of course you did.',
      marsh: 'Through the reeds again. You smell like pond.',
      woods: 'The fern trail. Hushwing never even looked up.',
      bluffs: 'You hid in the long grass? On a cliff?',
    },
    chased: {
      tansy: 'You had a guardian on your heels and still won. Rude.',
      bram: 'It chased you the whole way? I would have sat down.',
      nell: 'Chased and still ahead of me. I am writing that down.',
    },
    dash: {
      tansy: 'You sprinted. I saw the dust. It still counts.',
      bram: 'That last burst. My legs hurt just watching.',
      nell: 'Good sprint. I am adding it to my notes.',
    },
    clean: {
      tansy: 'Straight there and back. Not even a whistle.',
      bram: 'You just ran in a line. Why did that work?',
      nell: 'Straight run, no cover. I will need a new plan.',
    },
    lost: (time) => `Mine was ${time}. And I took the wide path.`,
    colour: { meadow: 'Clover pink', marsh: 'Reed green', woods: 'Lantern-path blue', bluffs: 'Cliff clay' },
  },
  stand: {
    title: 'Egg Stand',
    sub: 'Two eggs on the counter. Bring a wild egg home and another one turns up.',
    closed: 'The stand opens once the boardwalk is mended. The eggs are coming by ferry.',
    empty: 'Sold out. Bank a wild egg and the stand gets another.',
    fresh: 'Not in your Book yet',
    note: 'Bought eggs hatch like any other, but they do not count toward village projects or wild-run goals.',
    bought: (name) => `A ${name} egg, wrapped in a napkin. It goes to a free incubator, or waits in your basket.`,
  },
  daily: {
    title: "Today's basket",
    sub: 'Take one. Nothing in here expires.',
    choices: {
      coins: { name: 'Coin purse', blurb: (n) => `About five minutes of your creatures' work: ${n} coins.` },
      berries: { name: 'Two berries', blurb: () => 'For throwing at exactly the wrong moment.' },
      egg: { name: 'A common egg', blurb: () => 'Straight to your egg basket. No running required.' },
    },
    got: {
      coins: (n) => `The basket held ${n} coins.`,
      berries: (n) => `${n} berries, a little squashed but fine.`,
      berriesFull: (n, coins) => (n > 0 ? `${n} berries fit in your pockets. The rest became ${coins} coins.` : `Your pockets were already full of berries, so the basket gave ${coins} coins instead.`),
      egg: (name) => `A ${name} egg, still warm from somewhere.`,
    },
    empty: 'Nothing left in the basket today. Someone refills it tomorrow.',
    bonus: 'Ten more hatches. An extra basket is waiting by the board.',
    waiting: (n) => (n === 1 ? 'One basket is waiting.' : `${n} baskets are waiting.`),
  },
  finds: {
    names: {
      'meadow:pebble': 'Shiny pebble', 'meadow:clover': 'Four-leaf clover', 'meadow:button': 'Lost button', 'meadow:feather': 'Loose feather',
      'meadow:shell': 'Snail shell', 'meadow:ribbon': 'Morning ribbon',
      'marsh:reedwhistle': 'Reed whistle', 'marsh:lilyseed': 'Lily seed', 'marsh:pondglass': 'Smooth pond glass', 'marsh:tinyboot': 'Tiny boot (just the one)',
      'marsh:glowcap': 'Glowcap mushroom', 'marsh:raindrop': 'Bead of rain',
      'woods:acorn': 'Gilded acorn', 'woods:pinecone': 'Silver pinecone', 'woods:twigring': 'Twig ring', 'woods:barknote': 'Note on a bit of bark',
      'woods:amber': 'Drop of amber', 'woods:glowmoss': 'Glow moss',
      'bluffs:flint': 'Sparking flint', 'bluffs:kitestring': 'Scrap of kite string', 'bluffs:cliffpink': 'Cliff pink', 'bluffs:goatbell': 'Little goat bell',
      'bluffs:skystone': 'Star stone', 'bluffs:rainshard': 'Rainbow shard',
    },
    decor: { meadow: 'Windchime', marsh: 'Bird bath', woods: 'Lantern post', bluffs: 'Stone cairn' },
    setDone: (biome) => `Every ${biome} find is in your pocket. A new decoration waits for the yard.`,
    count: (have, total) => `${have} of ${total} finds`,
  },
  errand: (mut) => `${mut} errand`,
  needsFirst: (name) => `Needs "${name}" first.`,
  hatchFirst: (need, have) => `Hatch ${need} creatures first (${have}/${need}).`,
  needsCoins: (n) => `Needs ${n} coins.`,
  already: 'Already done.',
  unknownProject: 'Unknown project.',
  stillToDo: (names) => `Still to do: ${names}.`,
  noFeather: 'The flock has not earned a feather yet. Keep the pens busy a little longer.',
  keeps: ['Book and stamps', 'Wardrobe', 'Buddy history', 'Rival stories', 'Feathers: +5% income, +2% hatch speed each'],
  resets: ['Coins and berries', 'Pens, porch and incubators', 'Village projects', 'Upgrades except Deeper Pockets and Quiet Paws', 'Open requests'],
  perks: ['The hedge gap starts trimmed', 'Start with two incubators', 'Golden eggs twice as likely'],
  milestones: {
    clean1: 'Unseen: 1 clean run', clean5: 'Ghost feet: 5 clean runs', clean25: 'Shadow of the valley: 25 clean runs',
    near1: 'Phew: 1 near miss', near10: 'Cutting it fine: 10 near misses',
    tag1: 'Tag, you are it: 1 tag', tag10: 'Playground legend: 10 tags',
    hatch10: 'Hatched 10 creatures', hatch50: 'Hatched 50 creatures', hatch100: 'Hatched 100 creatures',
    allMeadow: 'Every creature of the Meadow', allMarsh: 'Every creature of the Marsh', allWoods: 'Every creature of the Woods', allBluffs: 'Every creature of the Bluffs',
    golden: 'Something shiny: a golden egg', lantern: 'Lantern Night: attended',
    mig1: 'First Migration', mig3: 'Third Migration',
    nick1: 'Named a creature', nick10: 'Named 10 creatures',
    photo1: 'Say cheese: 1 photo', photo10: 'Photographer: 10 photos',
    pat50: '50 pats', pat500: '500 pats', berry10: 'Berry arm: 10 berries thrown',
    dare1: 'Won a dare', dare5: 'Won 5 dares',
  },
  milestoneEpic: (name) => `Met ${name}`,
  prism: {
    milestone: 'One in a few hundred: a prism egg',
    stamp: 'First prism hatch',
    unlock: 'Prism beanie colour',
  },
  milestoneToast: (label) => `Milestone: ${label}`,
  rank: {
    chip: (n) => `Season ${n} keeper`,
    laurel: ['leaf laurel', 'silver laurel', 'gold laurel'],
    title: (n) => `Season ${n} keeper`,
    plaque: (n) => `Season ${n}`,
    sendoffLaurel: (n, laurel) => `You will wear the ${laurel} as a Season ${n} keeper.`,
    statueNew: (name) => `${name} will be carved into a statue on the plaza.`,
    statueNone: 'No creature to carve this time, so the plaza stays as it is.',
    sendoffStar: (n) => `${n} tiny star${n === 1 ? '' : 's'} on the laurel.`,
  },
  villagers: {
    hollis: {
      phase: {
        dawn: ['Up before the roosters again.\nThey have started to resent it.'],
        day: ['Whittling a spoon. It is\nbecoming a stick with ambitions.', 'Tested the plaza posts today.\nAll standing. I was polite about it.'],
        shower: ['Rain is good for fences.\nAnd for sitting under the eave.', 'My knees called this shower\nat breakfast. Knees do not lie.'],
        dusk: ['Good light for sanding.\nBad light for finding the sandpaper.'],
        night: ['Lanterns are lit. I will sit\nuntil the bench says go home.'],
      },
      hatch: { rare: ['Saw that {c} come out.\nI have not stood up that fast in years.'], plain: ['Another one hatched? Good.\nA yard should never be quiet.'] },
      project: { done: ['The porch swing holds me and\nthree creatures. I counted.'], open: ['About that porch swing. I have\nthe boards. I need your coins.'] },
    },
    wren: {
      phase: {
        dawn: ['Mist is thinning. Good ferry\nweather, if I had a river.'],
        day: ['The boat is polished and ready.\nThe river is still being discussed.', 'Clouds are going east. I wrote\nit down. Nobody asked me to.'],
        shower: ['Rain! The boat is delighted.\nI am wearing its hat.', 'Seven drops per plank so far.\nThe marsh is getting ideas.'],
        dusk: ['The sky is going the colour of\nthe inside of a shell.'],
        night: ['Stars are out. I count them\nfor the boat. It likes to know.'],
      },
      hatch: { rare: ['A {c}! The marsh will hear\nabout this by supper.'], plain: ['Heard a hatch from the plaza.\nYou get to know the sound.'] },
      project: { done: ['The boardwalk is mended. I walked\nit twice. One plank still hums.'], open: ['Three planks missing, one of\nthem a door. The marsh waits.'] },
    },
    pim: {
      phase: {
        dawn: ['First bell of the day is mine.\nI ring it at a respectful volume.'],
        day: ['Eleven residents, one mayor.\nI am outnumbered and thriving.', 'Polishing the bell. It is not\nhung yet. It must be ready.'],
        shower: ['Rain on the hat. It is a very\nserious hat. It copes.', 'I have declared this a shower.\nNo vote was required.'],
        dusk: ['Dusk. The hour of minutes,\nreports and mild gossip.'],
        night: ['Meeting adjourned. Attendance:\nme, and one moth.'],
      },
      hatch: { rare: ['A {c}. I will put it in the\nminutes. Twice.'], plain: ['Another hatch. The census thanks\nyou, unofficially.'] },
      project: { done: ['The bell hangs! Golden eggs run\noff now. Tradition, I say.'], open: ['The Big Bell is waiting on five\nhundred thousand coins. I wait too.'] },
    },
    dottie: {
      phase: {
        dawn: ['Loaf number nine is up. Her\nname is Gertrude. Do not buy her.'],
        day: ['Kneading. Twenty minutes of\narguing with dough, mostly.', 'Someone bought Walter again.\nI am letting go. Slowly.'],
        shower: ['Rain makes the dough sulk.\nI give it more flour.', 'The oven and I are both\nstaying in. Good plan.'],
        dusk: ['Last batch is cooling.\nThe crust is singing a little.'],
        night: ['The starter jar is bubbling.\nIt works nights. Unlike me.'],
      },
      hatch: { rare: ['A {c}! I would name a loaf\nafter it, but I would cry.'], plain: ['Warm shell smell from the yard.\nI know a good hatch by nose.'] },
      project: { done: ['The Lantern Path is lit. Nell\nstill owes me four jam jars.'], open: ['Nell is gathering jam jars for\nthe lanterns. Mine, mostly.'] },
    },
    marlow: {
      phase: {
        dawn: ['Found a left boot overnight.\nIt is already mine somehow.'],
        day: ['Rummaging. If you lost something,\nit is in here. Maybe.', 'Whose hat is this? Mine.\nIt is mine now, I mean.'],
        shower: ['Rain brings in umbrellas.\nNever the ones that left.', 'Everything in the crate is damp.\nIt has been that kind of year.'],
        dusk: ['Sorting by colour at dusk.\nIt is the only honest light.'],
        night: ['The crate is closed. One sock\nis still looking for its twin.'],
      },
      hatch: { rare: ['A {c}? Nobody has lost one\nof those. Keep it safe.'], plain: ['A hatch on your lawn, hm.\nIf anything goes missing, ask me.'] },
      project: { done: ['The hedge gap works! I found\nthree hats in it already.'], open: ['Tansy\'s hedge shortcut will fill\nmy crate. Prickly hats, mostly.'] },
    },
  },
  decor: {
    act: 'Decor',
    names: {
      lanternPost: 'Lantern post', flowerBed: 'Flower bed', porchSwing: 'Porch swing', rug: 'Braided rug', scarecrow: 'Scarecrow',
      windchime: 'Windchime', miniPond: 'Mini pond', banner: 'Bunting banner', birdBath: 'Bird bath', toadstoolStool: 'Toadstool stool',
      paintedSign: 'Painted sign', rockGarden: 'Rock garden', cairn: 'Stone cairn',
    },
    placed: (name) => `${name} goes here now.`,
    cleared: (name) => `${name} put away. The grass looks relieved.`,
    costs: (name, n) => `${name} costs ${n} coins.`,
    bought: (name, n) => `Bought ${name} for ${n} coins.`,
    unlocked: (name) => `New for the lawn: ${name}`,
  },
  prismVillage: {
    hollis: ['Saw a light over your yard.\nI put the spoon down for it.', 'That {c} came out in colours.\nI checked my glasses twice.'],
    wren: ['A stripe of colours over your\nyard. I wrote the time down.', 'The boat saw it too. It has\nnot stopped talking about it.'],
    pim: ['A prism hatch. I am adding a\nnew page to the minutes.', 'I nearly rang the bell for\nthat {c}. It is not hung yet.'],
    dottie: ['Your yard went all colours and\nmy dough rose early. Coincidence.', 'A {c} in every colour. I am\nnot naming a loaf. I might.'],
    marlow: ['Colours over your lawn. Nobody\nhas ever lost one of those.', 'If that {c} gets lost, it will\nnot be in my crate. I checked.'],
  },
  pets: {
    giftCoins: (name, n) => `${name} found ${n} coins in the hedge and brought them over.`,
    giftFlower: (name) => `${name} brought you a flower. It is slightly squashed.`,
  },
  quirks: {
    heavy: 'Heavy egg', shiny: 'Shiny egg', wobbly: 'Wobbly egg',
    heavyHint: 'Pays triple and hatches slowly. Slow to carry, easy to spot.',
    shinyHint: 'Pays double. Guardians spot it from twice as far.',
    wobblyHint: 'Wriggles free if you dash.',
    unseen: (pct) => `Unseen +${pct}%`,
    bonus: (kind, coins) => `${kind} bonus: +${coins} coins`,
    wobbleDrop: 'The egg wriggled right out of your hands.',
  },
}
