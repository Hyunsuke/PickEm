// Données affichées par MatchCard, et conversion d'un match Firestore vers ces données.
import type { Crowd } from '#lib/predictions.ts';
import type { Match } from '#lib/types.ts';

export interface CardMatch {
  id: string;
  /** Contexte au-dessus des équipes : tournoi, tour, format. */
  label: string;
  live: boolean;
  /** crowd = part du public (en %) qui voit cette équipe gagner. */
  teams: { name: string; score: number | null; crowd?: number }[];
  /** Équipe pronostiquée par l'utilisateur. */
  pick?: string;
  /** Pied de carte : état du verrouillage ou gain possible. */
  footer: { left: string; right: string; locked: boolean };
}

const time = (date: Date) =>
  date.toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * Carte d'un vrai match : un match en cours est verrouillé (pronostics fermés),
 * un match à venir est ouvert jusqu'à son début.
 */
export function toCardMatch(
  match: Match,
  tournamentName: string,
  nameOf: (id: string | null) => string,
  crowd: Crowd | undefined,
): CardMatch {
  const share = (id: string | null) => crowd?.shares.find((s) => s.participantId === id)?.percent;
  const live = match.status === 'ongoing';
  const votes = crowd?.total ?? 0;
  const count = `${votes.toLocaleString('fr-FR')} pronostic${votes > 1 ? 's' : ''}`;
  return {
    id: match.id,
    label: [tournamentName, match.roundName, match.bestOf ? `BO${match.bestOf}` : null]
      .filter(Boolean)
      .join(' · '),
    live,
    teams: match.slots.map((slot) => ({
      name: nameOf(slot.participantId),
      score: live || match.status === 'finished' ? slot.score : null,
      crowd: votes ? (share(slot.participantId) ?? 0) : undefined,
    })),
    footer: live
      ? { left: 'Pronostics verrouillés', right: count, locked: true }
      : {
          left: 'Ouvert aux pronostics',
          right: match.startAt ? `Ferme ${time(match.startAt.toDate())}` : count,
          locked: false,
        },
  };
}
