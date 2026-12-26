<!-- Liste publique des tournois (internes publics et importés), en temps réel. -->
<script lang="ts">
  import { collection, onSnapshot, query, where } from 'firebase/firestore';
  import { db } from '#lib/firebase.ts';
  import TournamentList from '#lib/components/TournamentList.svelte';
  import type { Status, Tournament } from '#lib/types.ts';

  let tournaments = $state<Tournament[]>([]);
  let loaded = $state(false);
  let filter = $state<Status | 'all'>('all');
  const FILTERS: { value: Status | 'all'; label: string }[] = [
    { value: 'all', label: 'Tous' },
    { value: 'ongoing', label: 'En cours' },
    { value: 'upcoming', label: 'À venir' },
    { value: 'finished', label: 'Terminés' },
  ];

  $effect(() =>
    // Seuls les tournois publics peuvent être listés (règle Firestore) : un tournoi sur
    // invitation reste accessible uniquement par son lien.
    onSnapshot(
      query(collection(db, 'tournaments'), where('visibility', '==', 'public')),
      (snap) => {
        tournaments = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament);
        loaded = true;
      },
    ),
  );

  // Les modèles ne sont pas listés publiquement.
  const listed = $derived(
    tournaments
      .filter((t) => !t.isTemplate)
      .filter((t) => filter === 'all' || t.status === filter)
      .sort((a, b) => (b.startAt?.toMillis() ?? 0) - (a.startAt?.toMillis() ?? 0)),
  );
</script>

<svelte:head>
  <title>Tournois – NOSTRA</title>
</svelte:head>

<h1>Tournois</h1>
<p class="lead muted">
  Tournois internes et tournois importés de start.gg, mis à jour en direct. Pronostics ouverts
  jusqu’au début de chaque match.
</p>

<div class="toggle-group" role="group" aria-label="Afficher">
  {#each FILTERS as f (f.value)}
    <button
      type="button"
      class="secondary btn-sm"
      aria-pressed={filter === f.value}
      onclick={() => (filter = f.value)}>{f.label}</button
    >
  {/each}
</div>

{#if !loaded}
  <p role="status">Chargement…</p>
{:else if listed.length === 0}
  <p class="card">
    {filter === 'all' ? 'Aucun tournoi pour le moment.' : 'Aucun tournoi dans cette catégorie.'}
  </p>
{:else}
  <div aria-live="polite">
    <TournamentList tournaments={listed} />
  </div>
{/if}

<style>
  .lead {
    max-width: 60ch;
    margin: 0 0 var(--space-6);
  }
</style>
