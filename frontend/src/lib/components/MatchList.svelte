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
    level = 4,
  }: {
    phase: Phase;
    matches: Match[];
    nameOf: (id: string | null) => string;
    /** Niveau du premier titre (un de plus que le titre qui précède le composant). */
    level?: number;
  } = $props();

  const pools = $derived(
    groupMatches(
      [phase],
      matches.filter((m) => !m.skipped),
    )[0]?.pools ?? [],
  );
</script>

{#each pools as { pool, rounds } (pool)}
  {#if pools.length > 1}<svelte:element this={`h${level}`}>Poule {pool}</svelte:element>{/if}
  <div class="grid">
    {#each rounds as round (round.round)}
      <div>
        <svelte:element this={`h${pools.length > 1 ? level + 1 : level}`}
          >{round.name}</svelte:element
        >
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
