<!--
  Vue en liste des matchs d'une étape, par poule puis par tour.
  Alternative équivalente à la vue graphique de l'arbre (exigence d'accessibilité).
-->
<script lang="ts">
  import { describeMatch } from '#lib/bracket.ts';
  import { groupMatches } from '#lib/matches.ts';
  import { formatDate, type Match, type Phase } from '#lib/types.ts';

  let {
    phase,
    matches,
    nameOf,
  }: { phase: Phase; matches: Match[]; nameOf: (id: string | null) => string } = $props();

  const pools = $derived(
    groupMatches(
      [phase],
      matches.filter((m) => !m.skipped),
    )[0]?.pools ?? [],
  );
</script>

{#each pools as { pool, rounds } (pool)}
  {#if pools.length > 1}<h4>Poule {pool}</h4>{/if}
  <div class="grid">
    {#each rounds as round (round.round)}
      <div>
        <h5>{round.name}</h5>
        <ul>
          {#each round.matches as match (match.id)}
            <li>
              {describeMatch(match, nameOf)}
              {#if match.startAt && match.status !== 'finished'}
                <span class="muted">
                  — {formatDate(match.startAt)}{match.station ? `, ${match.station}` : ''}</span
                >
              {/if}
            </li>
          {/each}
        </ul>
      </div>
    {/each}
  </div>
{:else}
  <p>Aucun match pour le moment.</p>
{/each}
