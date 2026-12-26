<!-- Liste publique des tournois (internes publics et importés), en temps réel. -->
<script lang="ts">
  import { collection, onSnapshot, query, where } from 'firebase/firestore';
  import { db } from '#lib/firebase.ts';
  import {
    formatDate,
    SOURCE_LABELS,
    STATUS_LABELS,
    type Status,
    type Tournament,
  } from '#lib/types.ts';

  let tournaments = $state<Tournament[]>([]);
  let loaded = $state(false);
  let filter = $state<Status | 'all'>('all');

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
  <title>Tournois – PickEm</title>
</svelte:head>

<h1>Tournois</h1>

<div class="field filter">
  <label for="status-filter">Afficher</label>
  <select id="status-filter" bind:value={filter}>
    <option value="all">Tous les tournois</option>
    <option value="upcoming">À venir</option>
    <option value="ongoing">En cours</option>
    <option value="finished">Terminés</option>
  </select>
</div>

{#if !loaded}
  <p role="status">Chargement…</p>
{:else if listed.length === 0}
  <p class="card">Aucun tournoi pour le moment.</p>
{:else}
  <ul class="tournaments" aria-live="polite">
    {#each listed as t (t.id)}
      <li class="card">
        <h2><a href="/tournois/{t.id}">{t.name}</a></h2>
        <p class="muted">
          {t.game} · {STATUS_LABELS[t.status]} · {formatDate(t.startAt)}
          {#if t.readOnly}· importé depuis {SOURCE_LABELS[t.source] ?? t.source}{/if}
        </p>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .filter {
    max-width: 16rem;
  }
  .tournaments {
    list-style: none;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
    gap: 1rem;
  }
  .tournaments .card {
    margin: 0;
  }
  h2 {
    font-size: 1.15rem;
    margin: 0 0 0.25rem;
  }
</style>
