<!-- Classements des pronostiqueurs, général et par saison, et liste des badges. -->
<script lang="ts">
  import { doc, onSnapshot } from 'firebase/firestore';
  import { BADGES } from '#lib/badges.ts';
  import LeaderTable from '#lib/components/LeaderTable.svelte';
  import { db } from '#lib/firebase.ts';
  import { boardId } from '#lib/groups.ts';
  import type { Standings } from '#lib/predictions.ts';

  let season = $state(''); // vide = toutes les saisons
  let general = $state<Standings | null>(null);
  let board = $state<Standings | null>(null);
  let loaded = $state(false);

  $effect(() =>
    onSnapshot(doc(db, 'leaderboard', 'general'), (snap) => {
      general = (snap.data() as Standings | undefined) ?? null;
      loaded = true;
    }),
  );
  $effect(() => {
    if (!season) {
      board = null;
      return;
    }
    return onSnapshot(doc(db, 'leaderboard', boardId(season)), (snap) => {
      board = (snap.data() as Standings | undefined) ?? null;
    });
  });
  const shown = $derived(season ? board : general);
</script>

<svelte:head>
  <title>Classements – NOSTRA</title>
</svelte:head>

<h1>Classements</h1>

<section class="card" aria-labelledby="board-title">
  <h2 id="board-title">Pronostiqueurs</h2>
  <div class="field">
    <label for="season">Période</label>
    <select id="season" bind:value={season}>
      <option value="">Général (toutes les saisons)</option>
      {#each general?.seasons ?? [] as s (s)}<option value={s}>Saison {s}</option>{/each}
    </select>
    <p class="hint">Une saison va de septembre à août, selon la date de début des tournois.</p>
  </div>
  {#if !loaded}
    <p role="status">Chargement…</p>
  {:else}
    <LeaderTable
      caption={season ? `Saison ${season}` : 'Général'}
      rows={shown?.rows ?? []}
      players={shown?.players ?? 0}
    />
  {/if}
  <p>
    Le classement d’un tournoi est sur sa page et son dashboard. Pour vous comparer entre amis,
    <a href="/groupes">créez un groupe</a>.
  </p>
</section>

<section class="card" id="badges" aria-labelledby="badges-title">
  <h2 id="badges-title">Badges</h2>
  <p>
    Gagnés à la fin de chaque tournoi. Le plus prestigieux devient le titre affiché à côté du pseudo
    ; ils sont classés ici du plus au moins prestigieux.
  </p>
  <dl>
    {#each BADGES as badge (badge.id)}
      <div>
        <dt><span class="tag">{badge.title}</span></dt>
        <dd>{badge.description}</dd>
      </div>
    {/each}
  </dl>
</section>

<style>
  dl {
    margin: 0;
  }
  dl div {
    padding: var(--space-3) 0;
    border-bottom: var(--border) solid var(--color-line);
  }
  dd {
    margin: var(--space-2) 0 0;
  }
</style>
