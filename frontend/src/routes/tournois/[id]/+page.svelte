<script lang="ts">
  import { page } from '$app/state';
  import { collection, doc, onSnapshot } from 'firebase/firestore';
  import { db } from '#lib/firebase.ts';
  import { groupMatches } from '#lib/matches.ts';
  import SourceInfo from '#lib/components/SourceInfo.svelte';
  import {
    formatDate,
    STATUS_LABELS,
    type Match,
    type Participant,
    type Phase,
    type Tournament,
  } from '#lib/types.ts';

  let tournament = $state<Tournament | null>(null);
  let notFound = $state(false);
  let phases = $state<Phase[]>([]);
  let participants = $state<Participant[]>([]);
  let matches = $state<Match[]>([]);

  // Écoute en temps réel : la page se met à jour à chaque nouveau résultat.
  $effect(() => {
    const ref = doc(db, 'tournaments', page.params.id!);
    const list = <T,>(name: string, set: (items: T[]) => void) =>
      onSnapshot(collection(ref, name), (snap) =>
        set(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T)),
      );

    const unsubscribes = [
      onSnapshot(ref, (snap) => {
        notFound = !snap.exists();
        tournament = snap.exists() ? ({ id: snap.id, ...snap.data() } as Tournament) : null;
      }),
      list<Phase>('phases', (items) => (phases = items)),
      list<Participant>('participants', (items) => (participants = items)),
      list<Match>('matches', (items) => (matches = items)),
    ];
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  });

  const names = $derived(new Map(participants.map((p) => [p.id, p.name])));
  const grouped = $derived(groupMatches(phases, matches));
  const standings = $derived(
    participants.filter((p) => p.placement != null).sort((a, b) => a.placement! - b.placement!),
  );

  const nameOf = (id: string | null) => (id ? (names.get(id) ?? 'Inconnu') : 'À déterminer');

  // Ex. « Alpha (2) contre Beta (1) — vainqueur : Alpha ». Le résultat est écrit en toutes lettres.
  function describe(match: Match) {
    const players = match.slots
      .map((slot) => nameOf(slot.participantId) + (slot.score != null ? ` (${slot.score})` : ''))
      .join(' contre ');
    const details = [
      match.winnerId && `vainqueur : ${nameOf(match.winnerId)}`,
      match.forfeit && 'forfait',
      match.status !== 'finished' && STATUS_LABELS[match.status],
    ].filter(Boolean);
    return details.length ? `${players} — ${details.join(', ')}` : players;
  }
</script>

<svelte:head>
  <title>{tournament?.name ?? 'Tournoi'} – PickEm</title>
</svelte:head>

{#if notFound}
  <h1>Tournoi introuvable</h1>
  <p>Ce tournoi n’existe pas ou a été supprimé. <a href="/">Retour à l’accueil</a></p>
{:else if !tournament}
  <p role="status">Chargement du tournoi…</p>
{:else}
  <h1>{tournament.name}</h1>
  <p class="muted">
    {tournament.game} · {STATUS_LABELS[tournament.status]} · début : {formatDate(
      tournament.startAt,
    )}
  </p>

  <SourceInfo {tournament} />

  {#if standings.length}
    <section class="card" aria-labelledby="standings-title">
      <h2 id="standings-title">Classement final</h2>
      <ol>
        {#each standings.slice(0, 8) as participant (participant.id)}
          <li value={participant.placement}>{participant.name}</li>
        {/each}
      </ol>
    </section>
  {/if}

  <section aria-labelledby="matches-title">
    <h2 id="matches-title">Matchs</h2>
    {#each grouped as { phase, pools } (phase.id)}
      <div class="card">
        <h3>{phase.name}</h3>
        {#each pools as { pool, rounds } (pool)}
          {#if pools.length > 1}<h4>Poule {pool}</h4>{/if}
          <div class="grid">
            {#each rounds as round (round.round)}
              <div>
                <h5>{round.name}</h5>
                <ul>
                  {#each round.matches as match (match.id)}
                    <li>{describe(match)}</li>
                  {/each}
                </ul>
              </div>
            {/each}
          </div>
        {/each}
      </div>
    {:else}
      <p>Aucun match pour le moment.</p>
    {/each}
  </section>
{/if}
