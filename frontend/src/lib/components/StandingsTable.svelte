<!-- Classement d'une étape à classement (poules, suisse, FFA), calculé par l'API. -->
<script lang="ts">
  import type { Phase } from '#lib/types.ts';

  let { phase, nameOf }: { phase: Phase; nameOf: (id: string | null) => string } = $props();

  const isFfa = $derived(phase.format === 'ffa');
  const isSwiss = $derived(phase.format === 'swiss');
</script>

{#each phase.standings ?? [] as table (table.group)}
  <div class="table-wrapper">
    <table>
      <caption>
        Classement {phase.name}{table.group ? ` – poule ${table.group}` : ''}
        <span class="muted">(mis à jour en direct)</span>
      </caption>
      <thead>
        <tr>
          <th scope="col">Rang</th>
          <th scope="col">Participant</th>
          <th scope="col">Points</th>
          <th scope="col">Joués</th>
          {#if isFfa}
            <th scope="col">Victoires</th>
          {:else}
            <th scope="col"><abbr title="Victoires">V</abbr></th>
            <th scope="col"><abbr title="Nuls">N</abbr></th>
            <th scope="col"><abbr title="Défaites">D</abbr></th>
            <th scope="col">Manches (+/−)</th>
          {/if}
          {#if isSwiss}<th scope="col">Buchholz</th>{/if}
        </tr>
      </thead>
      <tbody>
        {#each table.rows as row (row.participantId)}
          <tr>
            <td>{row.rank}</td>
            <th scope="row">{nameOf(row.participantId)}</th>
            <td>{row.points}</td>
            <td>{row.played}</td>
            {#if isFfa}
              <td>{row.wins}</td>
            {:else}
              <td>{row.wins}</td>
              <td>{row.draws}</td>
              <td>{row.losses}</td>
              <td
                >{row.gamesWon} – {row.gamesLost} ({row.gamesWon - row.gamesLost >= 0
                  ? '+'
                  : ''}{row.gamesWon - row.gamesLost})</td
              >
            {/if}
            {#if isSwiss}<td>{row.buchholz}</td>{/if}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/each}

<style>
  tbody th {
    font-weight: 600;
  }
  /* Rang, points, victoires… : chiffres du tableau d'affichage */
  td {
    font-family: var(--font-mono);
  }
  caption .muted {
    font: 400 var(--text-sm) / 1 var(--font-body);
    text-transform: none;
  }
  .table-wrapper + .table-wrapper {
    margin-top: var(--space-6);
  }
</style>
