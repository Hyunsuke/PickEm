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
                  <span class="score mono">
                    {#if winner}<span aria-hidden="true">✓</span><span class="visually-hidden"
                        >vainqueur</span
                      >{/if}
                    {slot.score ?? ''}
                  </span>
                </div>
              {/each}
              {#if match.forfeit || match.status === 'ongoing' || match.dispute?.status === 'open'}
                <p class="states">
                  {#if match.status === 'ongoing'}<span class="live">En cours</span>{/if}
                  {#if match.forfeit}<span class="tag">Forfait</span>{/if}
                  {#if match.dispute?.status === 'open'}<span class="tag tag-danger"
                      >Litige en cours</span
                    >{/if}
                </p>
              {/if}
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
    gap: var(--space-6);
    overflow-x: auto;
    padding-bottom: var(--space-3);
  }
  .round {
    min-width: 14rem;
    display: flex;
    flex-direction: column;
  }
  /* Nom du tour : libellé technique, souligné d'un trait comme une colonne de feuille de match */
  .round :is(h3, h4, h5, h6) {
    margin: 0 0 var(--space-3);
    padding-bottom: var(--space-2);
    border-bottom: var(--border) solid var(--color-line-strong);
    color: var(--color-text-muted);
    font: 600 0.75rem / 1.3 var(--font-mono);
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-around;
    flex: 1;
    gap: var(--space-3);
  }
  .match {
    border: var(--border) solid var(--color-line);
    background: var(--color-bg);
  }
  .match.bye {
    border-style: dashed;
    color: var(--color-text-muted);
  }
  .slot {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2);
    min-height: 2.5rem;
    padding: var(--space-1) var(--space-3);
  }
  .slot + .slot {
    border-top: var(--border) solid var(--color-line);
  }
  .name {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .score {
    flex: none;
    font-weight: 600;
  }
  /* Vainqueur : trait plein à gauche, en gras, avec ✓ (jamais la couleur seule) */
  .slot.winner {
    font-weight: 700;
    box-shadow: inset 4px 0 0 var(--color-text);
  }
  .states {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-top: var(--border) solid var(--color-line);
  }
</style>
