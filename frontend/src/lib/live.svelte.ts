// Écoute en temps réel d'un tournoi et de ses sous-collections (phases, participants, matchs).
// Utilisation dans un composant :
//   const live = new LiveTournament();
//   $effect(() => live.watch(page.params.id!));
/* eslint-disable svelte/prefer-svelte-reactivity -- la Map est recréée à chaque changement et le Set est local : rien à observer dedans */
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';
import type { Match, Participant, Phase, Tournament } from './types';

export class LiveTournament {
  tournament = $state<Tournament | null>(null);
  notFound = $state(false);
  phases = $state<Phase[]>([]);
  participants = $state<Participant[]>([]);
  matches = $state<Match[]>([]);
  /** Vrai quand le tournoi et ses 3 sous-collections ont été reçus au moins une fois. */
  loaded = $state(false);

  names = $derived(new Map(this.participants.map((p) => [p.id, p.name])));
  sortedPhases = $derived([...this.phases].sort((a, b) => a.order - b.order));

  nameOf = (id: string | null) => (id ? (this.names.get(id) ?? 'Inconnu') : 'À déterminer');

  /** Démarre l'écoute ; renvoie la fonction qui l'arrête (à retourner depuis $effect). */
  watch(id: string) {
    const ref = doc(db, 'tournaments', id);
    const received = new Set<string>();
    const mark = (name: string) => {
      received.add(name);
      if (received.size === 4) this.loaded = true;
    };
    const list = <T>(name: string, set: (items: T[]) => void) =>
      onSnapshot(collection(ref, name), (snap) => {
        set(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T));
        mark(name);
      });
    const unsubscribes = [
      onSnapshot(ref, (snap) => {
        this.notFound = !snap.exists();
        this.tournament = snap.exists() ? ({ id: snap.id, ...snap.data() } as Tournament) : null;
        mark('tournament');
      }),
      list<Phase>('phases', (items) => (this.phases = items)),
      list<Participant>('participants', (items) => (this.participants = items)),
      list<Match>('matches', (items) => (this.matches = items)),
    ];
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }
}
