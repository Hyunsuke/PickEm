<!-- Classement de pronostiqueurs : tournoi, saison, général ou groupe d'amis. -->
<script lang="ts">
  import { titleOf } from '#lib/badges.ts';
  import type { LeaderRow } from '#lib/predictions.ts';
  import { session } from '#lib/session.svelte.ts';

  let { caption, rows, players }: { caption: string; rows: LeaderRow[]; players: number } =
    $props();
</script>

<div class="table-wrapper">
  <table>
    <caption
      >{caption}
      <span class="muted">({players} pronostiqueur{players > 1 ? 's' : ''})</span></caption
    >
    <thead>
      <tr>
        <th scope="col">Rang</th>
        <th scope="col">Pseudo</th>
        <th scope="col" class="num">Points</th>
        <th scope="col" class="num">Bons pronostics</th>
      </tr>
    </thead>
    <tbody>
      {#each rows as row (row.userId)}
        <tr>
          <td class="mono">{row.rank}</td>
          <td>
            {row.name}{row.userId === session.user?.uid ? ' (vous)' : ''}
            {#if titleOf(row.title)}<span class="tag">{titleOf(row.title)}</span>{/if}
          </td>
          <td class="mono num">{row.points}</td>
          <td class="mono num">{row.correct}</td>
        </tr>
      {:else}
        <tr><td colspan="4">Pas encore de points.</td></tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .table-wrapper {
    margin-bottom: var(--space-6);
  }
  .num {
    text-align: right;
  }
</style>
