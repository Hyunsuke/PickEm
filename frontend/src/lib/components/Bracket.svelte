<!--
  Vue graphique d'un arbre à élimination : une colonne par tour.
  Le vainqueur est indiqué par le texte « vainqueur » (et une coche), jamais par la seule couleur.
  La vue en liste (MatchList) est l'alternative équivalente, proposée à côté.
-->
<script lang="ts">
  import { bracketSections } from '#lib/bracket.ts';
  import type { Match, Phase } from '#lib/types.ts';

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

  const sections = $derived(bracketSections(phase, matches));
</script>

{#each sections as section (section.title)}
  {#if sections.length > 1}<svelte:element this={`h${level}`}>{section.title}</svelte:element>{/if}
  <!-- Zone qui défile horizontalement : atteignable au clavier (flèches) et nommée. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    class="bracket"
    role="region"
    tabindex="0"
    aria-label="{phase.name}{sections.length > 1
      ? ` – ${section.title}`
      : ''} : arbre (défilement horizontal)"
  >
    {#each section.rounds as round (round.round)}
      <section class="round" aria-label={round.name}>
        <!-- Un niveau sous le titre de section, s'il y en a un. -->
        <svelte:element this={`h${sections.length > 1 ? level + 1 : level}`}
          >{round.name}</svelte:element
        >
        <ol>
          {#each round.matches as match (match.id)}
            <li class="match" class:bye={match.bye}>
              {#each match.slots as slot, i (i)}
                {@const winner =
                  match.status === 'finished' &&
                  slot.participantId === match.winnerId &&
                  !!slot.participantId}
                <div class="slot" class:winner>
                  <span class="name"
                    >{match.bye && !slot.participantId
                      ? 'Exempt'
                      : nameOf(slot.participantId)}</span
                  >
                  <span class="score">
                    {#if winner}<span aria-hidden="true">✓</span><span class="visually-hidden"
                        >vainqueur</span
                      >{/if}
                    {slot.score ?? ''}
                  </span>
                </div>
              {/each}
              {#if match.forfeit}<p class="tag">Forfait</p>{/if}
              {#if match.status === 'ongoing'}<p class="tag">En cours</p>{/if}
              {#if match.dispute?.status === 'open'}<p class="tag">Litige en cours</p>{/if}
            </li>
          {/each}
        </ol>
      </section>
    {/each}
  </div>
{/each}

<style>
  .bracket {
    /* relative : les textes réservés aux lecteurs d'écran restent dans la zone qui défile
       (sinon ils élargissent toute la page, problème au zoom 200 %). */
    position: relative;
    display: flex;
    gap: 1rem;
    overflow-x: auto;
    padding-bottom: 0.5rem;
  }
  .round {
    min-width: 13rem;
    display: flex;
    flex-direction: column;
  }
  .round :is(h3, h4, h5) {
    margin: 0 0 0.5rem;
    font-size: 0.95rem;
  }
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-around;
    flex: 1;
    gap: 0.5rem;
  }
  .match {
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .match.bye {
    border-style: dashed;
    color: var(--muted);
  }
  .slot {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.25rem 0.5rem;
  }
  .slot + .slot {
    border-top: 1px solid var(--border);
  }
  .slot.winner {
    font-weight: 700;
    background: var(--background);
  }
  .tag {
    margin: 0;
    padding: 0 0.5rem 0.25rem;
    font-size: 0.85rem;
    color: var(--muted);
  }
</style>
