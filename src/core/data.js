// Todos los números y textos del juego. Para reequilibrar, toca este archivo y ejecuta `npm run balance`.

export const SERVICES = {
  agua:  { name: 'Agua',   icon: 'gota',   from: 'casa', hint: 'Construye una fuente' },
  verde: { name: 'Verde',  icon: 'hoja',   hint: 'Planta un jardín' },
  pan:   { name: 'Pan',    icon: 'pan',    hint: 'Abre una panadería' },
  luz:   { name: 'Luz',    icon: 'rayo',   hint: 'Levanta un molino' },
  saber: { name: 'Escuela', icon: 'libro', hint: 'Abre una escuela' },
  salud: { name: 'Salud',  icon: 'cruz',   hint: 'Abre una botica' },
  ocio:  { name: 'Ocio',   icon: 'nota',   hint: 'Monta un quiosco de música' },
};
export const SERVICE_KEYS = Object.keys(SERVICES);

/*
  kind:  floor  → planta apilable, se mezcla con otras en el mismo edificio
         cap    → corona un edificio o se planta a ras de suelo; nada encima
         ground → ocupa toda la parcela
*/
export const TYPES = {
  casa:       { name: 'Casa', tab: 'hogar', kind: 'floor', tier: 0, base: 20, g: 1.055, residents: 4, income: 0.12,
                desc: 'Cuatro vecinos por planta. Pagan más cuantos más servicios tengan cerca.' },
  plaza:      { name: 'Plaza', tab: 'hogar', kind: 'ground', tier: 0, base: 14, g: 1.07, boost: 0.08,
                desc: 'Empedrado con bancos. Las parcelas de alrededor ganan un 8 % más. Se puede edificar encima.' },
  jardin:     { name: 'Jardín', tab: 'hogar', kind: 'cap', tier: 1, base: 160, g: 1.3, svc: 'verde', radius: 2.7,
                desc: 'Da verde a las casas cercanas. También cabe en una azotea.' },
  lonja:      { name: 'Lonja', tab: 'comercio', kind: 'ground', tier: 0, base: 110, g: 1.45, income: 0.22,
                desc: 'Pescado fresco. Gana más por cada lado que dé al mar.' },
  panaderia:  { name: 'Panadería', tab: 'comercio', kind: 'floor', tier: 2, base: 1400, g: 1.4, income: 1.8, customers: 40, svc: 'pan', radius: 3.2,
                desc: 'Da pan al barrio y vende según los vecinos que tenga cerca.' },
  cafe:       { name: 'Café', tab: 'comercio', kind: 'floor', tier: 3, base: 1.2e4, g: 1.4, income: 9, customers: 70, reach: 3.4,
                desc: 'Terraza y charla. Vende según los vecinos que tenga cerca.' },
  mercado:    { name: 'Mercado', tab: 'comercio', kind: 'ground', tier: 4, base: 1.2e5, g: 1.4, income: 60, customers: 110, reach: 4.2,
                desc: 'Puestos de colores. Necesita mucho vecindario para llenarse.' },
  taller:     { name: 'Taller', tab: 'comercio', kind: 'floor', tier: 5, base: 1.2e6, g: 1.4, income: 600, customers: 150, reach: 4.6,
                desc: 'Cerámica pintada a mano que se vende en toda la costa.' },
  fuente:     { name: 'Fuente', tab: 'servicios', kind: 'ground', tier: 1, base: 110, g: 1.42, svc: 'agua', radius: 3.4,
                desc: 'Agua dulce para las casas cercanas.' },
  molino:     { name: 'Molino', tab: 'servicios', kind: 'ground', tier: 3, base: 1.1e4, g: 1.5, svc: 'luz', radius: 4.2,
                desc: 'El viento enciende las ventanas del barrio.' },
  escuela:    { name: 'Escuela', tab: 'servicios', kind: 'floor', tier: 4, base: 9e4, g: 1.5, svc: 'saber', radius: 4,
                desc: 'Lecciones por la mañana. Cada planta extra amplía su alcance.' },
  botica:     { name: 'Botica', tab: 'servicios', kind: 'floor', tier: 5, base: 7e5, g: 1.5, svc: 'salud', radius: 4,
                desc: 'Remedios y buena mano. Cada planta extra amplía su alcance.' },
  quiosco:    { name: 'Quiosco', tab: 'servicios', kind: 'ground', tier: 6, base: 5e6, g: 1.5, svc: 'ocio', radius: 4.4,
                desc: 'Música en directo para el barrio.' },
  campanario: { name: 'Campanario', tab: 'joyas', kind: 'ground', tier: 4, base: 3e5, g: 30, max: 2, global: 0.25,
                desc: 'Marca las horas. Toda la ciudad gana un 25 % más.' },
  faro:       { name: 'Faro', tab: 'joyas', kind: 'ground', tier: 6, base: 2.5e7, g: 20, max: 2, global: 0.4,
                desc: 'Guía a los barcos. Toda la ciudad gana un 40 % más.' },
  noria:      { name: 'Noria', tab: 'joyas', kind: 'ground', tier: 7, base: 6e8, g: 1, max: 1, global: 0.75,
                desc: 'Se ve desde toda la bahía. Toda la ciudad gana un 75 % más.' },
  observatorio: { name: 'Observatorio', tab: 'joyas', kind: 'ground', tier: 8, base: 6e9, g: 1, max: 1, global: 1.5,
                desc: 'Para mirar lejos. Toda la ciudad gana un 150 % más.' },
};
export const TYPE_KEYS = Object.keys(TYPES);

export const TABS = [
  { id: 'hogar', name: 'Hogar' },
  { id: 'comercio', name: 'Comercio' },
  { id: 'servicios', name: 'Servicios' },
  { id: 'joyas', name: 'Joyas' },
];

// needs: servicios que los vecinos esperan en ese nivel de ciudad
export const TIERS = [
  { name: 'Cala tranquila',   pop: 0,    needs: [] },
  { name: 'Caserío',          pop: 24,   needs: [] },
  { name: 'Aldea',            pop: 72,   needs: ['agua'] },
  { name: 'Aldea marinera',   pop: 160,  needs: ['agua', 'verde'] },
  { name: 'Pueblo',           pop: 300,  needs: ['agua', 'verde', 'pan'] },
  { name: 'Villa',            pop: 480,  needs: ['agua', 'verde', 'pan', 'luz'] },
  { name: 'Villa marinera',   pop: 700,  needs: ['agua', 'verde', 'pan', 'luz', 'saber'] },
  { name: 'Ciudad',           pop: 950,  needs: ['agua', 'verde', 'pan', 'luz', 'saber', 'salud'] },
  { name: 'Perla de la costa', pop: 1150, needs: SERVICE_KEYS },
];
export const TIER_HAPPINESS = 0.55;
export const TIER_MULT = 1.25;

// Radio edificable y precio de cada ampliación
export const RING_RADIUS = [4.6, 6.2, 8, 10, 12.2, 14.6, 19];
export const RING_COST = [0, 600, 8e3, 1.2e5, 2e6, 3e7, 5e8];

export const FLOORS = [2, 3, 4, 6, 8];

export const UPGRADES = [
  { id: 'pint1', name: 'Cal y pintura', desc: 'Las casas pagan el doble', cost: 400, tier: 1, fx: { casa: 2 } },
  { id: 'red1', name: 'Redes nuevas', desc: 'Las lonjas ganan el doble', cost: 900, tier: 1, fx: { lonja: 2 } },
  { id: 'alt1', name: 'Vigas de pino', desc: 'Edificios de hasta 3 plantas', cost: 2000, tier: 2, fx: { floors: 1 } },
  { id: 'bot1', name: 'Red de orilla', desc: 'Las botellas traen el doble de monedas', cost: 3000, tier: 2, fx: { bottle: 2 } },
  { id: 'pan1', name: 'Horno de leña', desc: 'Las panaderías ganan el doble', cost: 8000, tier: 2, fx: { panaderia: 2 } },
  { id: 'pint2', name: 'Contraventanas', desc: 'Las casas pagan el doble', cost: 2e4, tier: 3, fx: { casa: 2 } },
  { id: 'red2', name: 'Barcas de colores', desc: 'Las lonjas ganan el triple', cost: 3e4, tier: 3, fx: { lonja: 3 } },
  { id: 'svc1', name: 'Calles empedradas', desc: 'Los servicios llegan un 15 % más lejos', cost: 5e4, tier: 3, fx: { radius: 0.15 } },
  { id: 'cafe1', name: 'Café de puchero', desc: 'Los cafés ganan el doble', cost: 1e5, tier: 3, fx: { cafe: 2 } },
  { id: 'alt2', name: 'Andamios altos', desc: 'Edificios de hasta 4 plantas', cost: 1.2e5, tier: 4, fx: { floors: 1 } },
  { id: 'off1', name: 'Sereno', desc: 'La ciudad gana durante 16 horas sin ti', cost: 1.5e5, tier: 4, fx: { offline: 8 } },
  { id: 'pint3', name: 'Macetas en flor', desc: 'Las casas pagan el triple', cost: 3.5e5, tier: 4, fx: { casa: 3 } },
  { id: 'pan2', name: 'Masa madre', desc: 'Las panaderías ganan cuatro veces más', cost: 6e5, tier: 4, fx: { panaderia: 4 } },
  { id: 'mer1', name: 'Toldos rayados', desc: 'Los mercados ganan el triple', cost: 1.2e6, tier: 5, fx: { mercado: 3 } },
  { id: 'svc2', name: 'Tranvía', desc: 'Los servicios llegan otro 15 % más lejos', cost: 2.5e6, tier: 5, fx: { radius: 0.15 } },
  { id: 'cafe2', name: 'Tarta de almendra', desc: 'Los cafés ganan cuatro veces más', cost: 5e6, tier: 5, fx: { cafe: 4 } },
  { id: 'alt3', name: 'Maestros de obra', desc: 'Edificios de hasta 6 plantas', cost: 9e6, tier: 5, fx: { floors: 1 } },
  { id: 'pint4', name: 'Azulejos', desc: 'Las casas pagan el triple', cost: 2.2e7, tier: 6, fx: { casa: 3 } },
  { id: 'tal1', name: 'Horno grande', desc: 'Los talleres ganan el triple', cost: 4e7, tier: 6, fx: { taller: 3 } },
  { id: 'all1', name: 'Fiesta mayor', desc: 'Toda la ciudad gana un 50 % más', cost: 1.2e8, tier: 6, fx: { all: 1.5 } },
  { id: 'mer2', name: 'Productos de la huerta', desc: 'Los mercados ganan el triple', cost: 3e8, tier: 7, fx: { mercado: 3 } },
  { id: 'alt4', name: 'Gremio de arquitectas', desc: 'Edificios de hasta 8 plantas', cost: 8e8, tier: 7, fx: { floors: 1 } },
  { id: 'tal2', name: 'Exportación', desc: 'Los talleres ganan el triple', cost: 2e9, tier: 7, fx: { taller: 3 } },
  { id: 'all2', name: 'Postal famosa', desc: 'Toda la ciudad gana el doble', cost: 1e10, tier: 8, fx: { all: 2 } },
];
export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

// d = datos derivados de economy.derive, s = estado guardado
export const QUESTS = [
  { id: 'q1', text: 'Construye tu primera casa', goal: 1, get: (d) => d.count.casa, reward: 15 },
  { id: 'q2', text: 'Sube una casa a dos plantas', goal: 2, get: (d) => d.maxFloors, reward: 20 },
  { id: 'q3', text: 'Abre una lonja junto al mar', goal: 1, get: (d) => d.count.lonja, reward: 30 },
  { id: 'q4', text: 'Llega a 24 vecinos', goal: 24, get: (d) => d.pop, reward: 40 },
  { id: 'q5', text: 'Lleva agua con una fuente', goal: 1, get: (d) => d.count.fuente, reward: 50 },
  { id: 'q6', text: 'Compra tu primera mejora', goal: 1, get: (d, s) => s.up.length, reward: 60 },
  { id: 'q7', text: 'Recoge una botella del mar', goal: 1, get: (d, s) => s.bottles, reward: 80 },
  { id: 'q8', text: 'Amplía la bahía', goal: 1, get: (d, s) => s.ring, reward: 150 },
  { id: 'q9', text: 'Planta 3 jardines', goal: 3, get: (d) => d.count.jardin, reward: 300 },
  { id: 'q10', text: 'Abre una panadería', goal: 1, get: (d) => d.count.panaderia, reward: 900 },
  { id: 'q11', text: 'Llega a 160 vecinos', goal: 160, get: (d) => d.pop, secs: 120 },
  { id: 'q12', text: 'Mezcla tres usos en un mismo edificio', goal: 3, get: (d) => d.maxMix, secs: 150 },
  { id: 'q13', text: 'Levanta un molino', goal: 1, get: (d) => d.count.molino, secs: 180 },
  { id: 'q14', text: 'Pon un jardín en una azotea', goal: 1, get: (d) => d.roofGardens, secs: 180 },
  { id: 'q15', text: 'Abre 3 cafés', goal: 3, get: (d) => d.count.cafe, secs: 200 },
  { id: 'q16', text: 'Llega al 90 % de bienestar con 300 vecinos', goal: 90, get: (d) => (d.pop >= 300 ? Math.round(d.happy * 100) : 0), secs: 300, pct: true },
  { id: 'q17', text: 'Construye un campanario', goal: 1, get: (d) => d.count.campanario, secs: 300 },
  { id: 'q18', text: 'Abre un mercado', goal: 1, get: (d) => d.count.mercado, secs: 300 },
  { id: 'q19', text: 'Recoge 20 botellas', goal: 20, get: (d, s) => s.bottles, secs: 400 },
  { id: 'q20', text: 'Alza un edificio de 6 plantas', goal: 6, get: (d) => d.maxFloors, secs: 400 },
  { id: 'q21', text: 'Llega a 700 vecinos', goal: 700, get: (d) => d.pop, secs: 600 },
  { id: 'q22', text: 'Enciende un faro', goal: 1, get: (d) => d.count.faro, secs: 600 },
  { id: 'q23', text: 'Construye la noria', goal: 1, get: (d) => d.count.noria, secs: 900 },
  { id: 'q24', text: 'Conviértete en Perla de la costa', goal: 8, get: (d, s) => s.tier, secs: 900 },
  { id: 'q25', text: 'Construye el observatorio', goal: 1, get: (d) => d.count.observatorio, secs: 1200 },
];

export const PRESTIGE_TIER = 6;
export const SHELL_BONUS = 0.1;
export const OFFLINE_HOURS = 8;
export const OFFLINE_RATE = 0.5;
export const START_COINS = 100;

export const HOUSE_COLORS = ['#f5a088', '#f9d07c', '#a6dcc4', '#9acae6', '#fbf4e6', '#f8bcc6', '#d99675', '#c8b8e4'];
export const COLOR_NAMES = ['Coral', 'Mostaza', 'Menta', 'Cielo', 'Cal', 'Rosa', 'Teja', 'Lavanda'];
