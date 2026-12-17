/**
 * The built-in maintenance glossary: one term, and every way the floor has been seen to write it.
 *
 * The spellings come from three places, all whole words and all lower case:
 *  - English misspellings counted in the plant's own breakdown history ("leakge", "lekage", "alram");
 *  - Gujarati and Hindi written in English letters ("paip", "saaf", "nathi");
 *  - the plant's own correction list from the incumbent phone app (`docs/discovery/bhavin-v3/glossary-2026-11-09.json`);
 *  - what the transliteration rule table (`transliterate.ts`) makes of the same word in Gujarati or Devanagari
 *    script ("લીકેજ" becomes "likej"), so one table serves typed and spoken text.
 *
 * A spelling is only ever listed here when it can mean nothing else. Look-alikes that are real words of their own
 * ("chuck" next to "check", "value" next to "valve") are in `DISTINCT_WORDS` and are never folded or suggested.
 */
export interface GlossaryTerm {
  readonly term: string;
  readonly spellings: readonly string[];
}

const TABLE: Readonly<Record<string, string>> = {
  machine: 'machin machien mashin masin',
  alarm: 'alram alaram aarm alarms elarm',
  coolant: 'coolnat colat coolent cooloant colant kulant kulent',
  leakage: 'leak leaks leaking leakages leakge lekage lekages leakeg leakag leakege likej',
  clamp: 'clmap clam clemp calmp klemp klaimp',
  unclamp: 'unclmp uncmp unclmap unclam unclamped anaklemp',
  declamp: 'diclamp declmap declap',
  spindle: 'spindal spinder spendale spindel pindle pindal',
  reset: 'riset resat',
  turret: 'turet tureet taret',
  motor: 'motar motors',
  position: 'postion',
  conveyor: 'convayor conveor convyor convryor conveyer kanveyar',
  pressure: 'presser pressor presures pressur presure preshar',
  check: 'chek chack checked chcked chked checking',
  replace: 'replaced replaces relice replpaced',
  broken: 'brocken brokan broke tuti tuta tutelu tutelun tut tute',
  magazine: 'magzine magezin magazin maigjin magjin',
  scrap: 'screp screap scerap',
  cylinder: 'cylider cylinders silendar silindar silinder',
  rotary: 'roatry rotay rotory',
  loose: 'llose loos dhilu dhilo dhilun dhila',
  manually: 'manuali manully mannually muanually',
  cycle: 'cyacle cycles saikil saikal',
  geometry: 'geomatry giyometry geroetry',
  hydraulic: 'hydarulic hydrolic hyd haidrolik hayadrolik haydrolik',
  guard: 'gard gaurd guards',
  relay: 'realy rile',
  accident: 'acceident axident',
  valve: 'valave valves valv',
  lubrication: 'lubraction lubriaction lub labricasion lubrikeshan',
  parameter: 'parameters peramiter paramater paramaeter paramiter peramitar',
  sensor: 'sensors sansor sensar',
  battery: 'bettary batry betari',
  disturb: 'distrub distureb disturbed',
  trial: 'tryal trayal trayl',
  homing: 'homeing homming',
  bypass: 'baypass',
  button: 'botton batton batan',
  gauge: 'guage',
  voltage: 'volteage vottage',
  assembly: 'assbly',
  solenoid: 'solenoide solenad',
  noise: 'noice avaj awaj avaaj',
  backlash: 'backless',
  operator: 'opertore operater operatore opretor oparetar',
  level: 'leval lavel',
  alignment: 'allingment allingnment allignment allignemet',
  jammed: 'jamed',
  chiller: 'chillar chilar',
  reference: 'refrance refrence',
  emergency: 'emergecy',
  warranty: 'warramty',
  maintenance: 'mainteance',
  activity: 'activites acitivity acitvity',
  original: 'orginal orignal',
  contactor: 'contector kontektar',
  chain: 'chein cahin',
  wheel: 'weel wheels',
  continue: 'contine continued',
  change: 'chang chenge cahnge changed cheng chenj badli badlyu cahnged',
  clean: 'clen cleam cleaned saaf saf',
  pipe: 'paip pipes',
  cable: 'cables cebal kebal',
  fan: 'fans fen pankho pankha',
  not: 'nathi nthi nahi nahin',
  running: 'chalu',
  stopped: 'stoped bandh',
  hot: 'garam garm',
  oil: 'tel',
  water: 'pani',
  air: 'hava',
  open: 'kholi khole',
  fit: 'lagavi lagavo',
  faulty: 'kharab',
  overload: 'overlod overloaded ovaralod',
  switch: 'svich swich',
  filter: 'filters filtar',
  power: 'pavar',
  light: 'lait',
  axis: 'axes eksis',
  bearing: 'bearings bering beyaring barring berring',
  pump: 'pumps pamp',
  smoke: 'dhumado dhuan',
  tool: 'tools',
  chuck: 'chucks',
  door: 'doors',
  arm: 'arms',
  atc: 'etisi',
  encoder: 'enkodar',
  grease: 'gris',
  drive: 'draiv',
  pneumatic: 'nyumetik',
  pallet: 'pelet pailet',
  proximity: 'prokjhimiti proksimiti',
  belt: 'belts',
  servo: 'sarvo',
  index: 'indux indeks',
  preventive: 'prebventive',
  travel: 'tarvel',
  vibration: 'vibrating vaibreshan',
  damage: 'damge damged damaged',
  observed: 'obervaed oberved',
  orientation: 'orientaion',
  release: 'relese relesed released',
};

export const GLOSSARY_TERMS: readonly GlossaryTerm[] = Object.entries(TABLE).map(
  ([term, spellings]) => ({ term, spellings: spellings.split(' ') }),
);

/**
 * Spellings that only count when the word was written in Gujarati or Devanagari script. In English letters each of
 * these is too short or too ordinary to fold ("band" is a real English word; "બંધ" can only mean stopped).
 */
export const SCRIPT_ONLY_SPELLINGS: Readonly<Record<string, string>> = {
  er: 'air',
  eyar: 'air',
  tul: 'tool',
  chak: 'chuck',
  band: 'stopped',
  dor: 'door',
  lik: 'leakage',
  oyal: 'oil',
};

/**
 * Real words that sit one or two letters from a glossary term. They are never folded into it and never offered as
 * a new spelling of it, however close they look.
 */
export const DISTINCT_WORDS: ReadonlySet<string> = new Set(
  `chuck value stock stick cooling wiring warning working tape taper trail probe charge single rest clear cleared
connector connection correct connected contact manual proper properly remove removed resolved recover reverse protection production operation being bring breaking break brake state place plate read ready
fault close closed limit limits`.split(/\s+/),
);
