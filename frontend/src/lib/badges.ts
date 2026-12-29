// Badges et titres des pronostiqueurs. Règles : backend/src/predictions/badges.ts.
export type BadgeId =
  'perfect_bracket' | 'best' | 'streak_10' | 'podium' | 'streak_5' | 'sharpshooter';

/** Du plus prestigieux au moins prestigieux. `title` : affiché à côté du pseudo. */
export const BADGES: { id: BadgeId; title: string; description: string }[] = [
  {
    id: 'perfect_bracket',
    title: 'Oracle',
    description: 'Un arbre complet pronostiqué sans aucune erreur',
  },
  {
    id: 'best',
    title: 'Meilleur pronostiqueur',
    description: 'Premier du classement d’un tournoi (au moins 3 pronostiqueurs)',
  },
  { id: 'streak_10', title: 'Inarrêtable', description: '10 bons pronostics d’affilée' },
  { id: 'podium', title: 'Sur le podium', description: '2e ou 3e du classement d’un tournoi' },
  { id: 'streak_5', title: 'En série', description: '5 bons pronostics d’affilée' },
  {
    id: 'sharpshooter',
    title: 'Œil de lynx',
    description: '3 scores exacts dans le même tournoi',
  },
];

export type BadgeCounts = Partial<Record<BadgeId, number>>;

export const titleOf = (id: BadgeId | null | undefined) =>
  BADGES.find((badge) => badge.id === id)?.title ?? null;

/** Badges obtenus, avec leur nombre, du plus prestigieux au moins prestigieux. */
export const earnedBadges = (counts: BadgeCounts | undefined) =>
  BADGES.flatMap((badge) => (counts?.[badge.id] ? [{ ...badge, count: counts[badge.id]! }] : []));
