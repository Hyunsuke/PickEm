// Données d'exemple de la maquette de l'accueil (/maquette/accueil).
// Toutes fictives. Elles seront remplacées par les lectures Firestore (tournois, matchs)
// et par l'API des pronostics (points, classements, groupes).

export type Outcome = 'exact' | 'correct' | 'wrong' | 'void';

export interface DemoUser {
  pseudo: string;
  rank: number;
  points: number;
  streak: number;
  successRate: number;
}

export interface DemoMatch {
  id: string;
  label: string;
  live: boolean;
  teams: { name: string; score: number | null; crowd?: number }[];
  /** Équipe pronostiquée par l'utilisateur. */
  pick?: string;
  /** Pied de carte : état du verrouillage ou gain possible. */
  footer: { left: string; right: string; locked: boolean };
}

export interface DemoTournament {
  id: string;
  name: string;
  game: string;
  format: string;
  source: 'Interne' | 'start.gg';
  /** null = à venir, sinon en direct. */
  when: string | null;
  stats: { value: string; label: string }[];
}

export interface DemoToPredict {
  id: string;
  context: string;
  teams: string;
  lockAt: Date;
  /** Équipes au choix (match), ou absent pour un arbre complet. */
  choices?: string[];
  pick?: string;
}

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000);

export const user: DemoUser = {
  pseudo: 'MaxP',
  rank: 12,
  points: 1245,
  streak: 4,
  successRate: 68,
};

export const heroMatch: DemoMatch = {
  id: 'hero',
  label: "Coupe d'hiver · Demi-finale · BO5",
  live: true,
  teams: [
    { name: 'Kestrel', score: 2, crowd: 72 },
    { name: 'Brume', score: 1, crowd: 28 },
  ],
  pick: 'Kestrel',
  footer: { left: 'Pronostics verrouillés', right: '+15 si 3-1', locked: true },
};

export const tournaments: DemoTournament[] = [
  {
    id: 'coupe-hiver',
    name: "Coupe d'hiver",
    game: 'Rocket arena',
    format: 'Double élim.',
    source: 'Interne',
    when: null,
    stats: [
      { value: 'Demies', label: 'Phase' },
      { value: '1 284', label: 'Pronos' },
    ],
  },
  {
    id: 'open-baie',
    name: 'Open de la Baie',
    game: 'Jeu de combat',
    format: 'Ronde suisse',
    source: 'start.gg',
    when: null,
    stats: [
      { value: 'Tour 4/6', label: 'Phase' },
      { value: '642', label: 'Pronos' },
    ],
  },
  {
    id: 'nuit-babyfoot',
    name: 'Nuit du babyfoot',
    game: 'Babyfoot',
    format: 'Poules + arbre',
    source: 'Interne',
    when: 'Samedi 20:00',
    stats: [
      { value: '16', label: 'Équipes' },
      { value: 'Ouvert', label: 'Pronos' },
    ],
  },
];

export const topPlayers = [
  { rank: 1, pseudo: 'Orage_Calme', title: 'Voyant', points: 4820 },
  { rank: 2, pseudo: 'Pixel_Noé', title: 'Série ×9', points: 4655 },
  { rank: 3, pseudo: 'Lunette', title: 'Score exact', points: 4410 },
  { rank: 4, pseudo: 'Ferraille42', title: null, points: 4120 },
  { rank: 5, pseudo: 'Saphir', title: null, points: 3990 },
];

export const toPredict: DemoToPredict[] = [
  {
    id: 'nova-ferraille',
    context: "Coupe d'hiver · Demi-finale",
    teams: 'Nova vs Ferraille',
    lockAt: inMinutes(14.2),
    choices: ['Nova', 'Ferraille'],
  },
  {
    id: 'saphir-orbite',
    context: 'Open de la Baie · Tour 5',
    teams: 'Saphir vs Orbite',
    lockAt: inMinutes(54.2),
    choices: ['Saphir', 'Orbite'],
    pick: 'Saphir 2-0',
  },
  {
    id: 'babyfoot-arbre',
    context: 'Nuit du babyfoot · Arbre complet',
    teams: '16 équipes · 15 matchs',
    lockAt: inMinutes(3 * 24 * 60),
  },
];

export const myLiveMatches: DemoMatch[] = [
  {
    id: 'kestrel-brume',
    label: 'Demi-finale · BO5',
    live: true,
    teams: [
      { name: 'Kestrel', score: 2 },
      { name: 'Brume', score: 1 },
    ],
    pick: 'Kestrel',
    footer: { left: '72 % · Kestrel', right: '+15 si 3-1', locked: true },
  },
  {
    id: 'atoll-volt',
    label: 'Tour 4 · BO3',
    live: true,
    teams: [
      { name: 'Atoll', score: 0 },
      { name: 'Volt', score: 1 },
    ],
    pick: 'Atoll',
    footer: { left: '41 % · Atoll', right: '+10 si victoire', locked: true },
  },
];

export const recentResults: {
  id: string;
  match: string;
  detail: string;
  outcome: Outcome;
  points: number;
}[] = [
  {
    id: 'r1',
    match: 'Kestrel 3-1 Volt',
    detail: 'Quart · tu avais Kestrel 3-1',
    outcome: 'exact',
    points: 15,
  },
  {
    id: 'r2',
    match: 'Brume 3-0 Atoll',
    detail: 'Quart · tu avais Brume',
    outcome: 'correct',
    points: 10,
  },
  {
    id: 'r3',
    match: 'Orbite 2-1 Sillage',
    detail: 'Tour 3 · tu avais Sillage',
    outcome: 'wrong',
    points: 0,
  },
  {
    id: 'r4',
    match: 'Nova – Lunar',
    detail: 'Tour 3 · forfait de Lunar',
    outcome: 'void',
    points: 0,
  },
];

export const correction = { match: 'Saphir – Volt', newScore: '1-2', before: 10, after: 0 };

export const groups = [
  { id: 'salle-b', name: 'Salle B', members: 8, note: 'Orage_Calme devant', rank: 2 },
  { id: 'promo-2027', name: 'Promo 2027', members: 31, note: null, rank: 5 },
  { id: 'voisins', name: 'Les voisins', members: 4, note: 'tu mènes', rank: 1 },
];

export const aroundMe = [
  { rank: 10, pseudo: 'Saphir', points: 1310, me: false },
  { rank: 11, pseudo: 'Grenat', points: 1262, me: false },
  { rank: 12, pseudo: 'Toi', points: 1245, me: true },
  { rank: 13, pseudo: 'Lunette', points: 1240, me: false },
  { rank: 14, pseudo: 'Orbite_7', points: 1198, me: false },
];

export const badges = [
  { id: 'lynx', name: 'Œil de lynx', detail: '5 scores exacts', won: true },
  { id: 'fidele', name: 'Fidèle', detail: '10 tournois suivis', won: true },
  { id: 'serie-5', name: 'Série ×5', detail: 'Encore 1 ✓', won: false },
];
