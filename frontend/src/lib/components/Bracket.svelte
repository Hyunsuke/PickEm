<!--
  Vue graphique d'un arbre à élimination : une colonne par tour.
  Le vainqueur est indiqué par le texte « vainqueur » (et une coche), jamais par la seule couleur.
  Les traits relient un match à sa suite ; le chemin du vainqueur est plus clair.
  Lecteur d'écran : le dessin est masqué, chaque match est lu en une phrase qui dit la même chose
  (numéro, joueurs, score, vainqueur, match suivant). La vue en liste (MatchList) reste proposée.
-->
<script lang="ts">
  import {
    bracketSections,
    describeInBracket,
    linkOf,
    matchNumbers,
    slotName,
  } from '#lib/bracket.ts';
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
  const numbers = $derived(matchNumbers(sections));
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
    {#each section.rounds as round, r (round.round)}
      {@const link = linkOf(round, section.rounds[r + 1])}
      {@const incoming = r > 0 && !!linkOf(section.rounds[r - 1]!, round)}
      <div class="round">
        <!-- Un niveau sous le titre de section, s'il y en a un. -->
        <svelte:element this={`h${sections.length > 1 ? level + 1 : level}`}
          >{round.name}</svelte:element
        >
        <ol>
          {#each round.matches as match (match.id)}
            {@const done = match.status === 'finished' && !!match.winnerId}
            <li class={[link, { incoming, done }]}>
              <p class="visually-hidden">{describeInBracket(match, matches, numbers, nameOf)}</p>
              <div class="match" class:bye={match.bye} aria-hidden="true">
                <span class="number mono">{numbers.get(match.id)}</span>
                <div class="slots">
                  {#each match.slots as slot, i (i)}
                    {@const winner = done && slot.participantId === match.winnerId}
                    <div class="slot" class:winner class:pending={!slot.participantId}>
                      <span class="name"
                        >{match.bye && !slot.participantId
                          ? 'Exempt'
                          : slotName(slot, numbers, nameOf)}</span
                      >
                      <span class="score mono">{winner ? '✓ ' : ''}{slot.score ?? ''}</span>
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
                </div>
              </div>
            </li>
          {/each}
        </ol>
      </div>
    {/each}
  </div>
{/each}

<style>
  .bracket {
    /* relative : les textes réservés aux lecteurs d'écran restent dans la zone qui défile
       (sinon ils élargissent toute la page, problème au zoom 200 %). */
    position: relative;
    display: flex;
    overflow-x: auto;
    padding-bottom: var(--space-3);
  }
  .round {
    --link: 1.25rem; /* longueur d'un demi-trait entre deux tours */
    flex: 1 0 calc(14rem + 2 * var(--link));
    max-width: 24rem;
    display: flex;
    flex-direction: column;
  }
  /* Nom du tour : libellé technique, souligné d'un trait comme une colonne de feuille de match */
  .round :is(h3, h4, h5, h6) {
    margin: 0 calc(2 * var(--link)) var(--space-2) 0;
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
    flex: 1;
  }
  /* Chaque match occupe une part égale de la colonne : il est centré face aux deux d'avant. */
  li {
    --path: var(--color-line-strong);
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    justify-content: center;
    padding: var(--space-2) calc(2 * var(--link)) var(--space-2) 0;
  }
  li.done {
    --path: var(--color-text);
  }
  /* Trait qui arrive dans le match */
  li.incoming::before {
    content: '';
    position: absolute;
    top: calc(50% - var(--border) / 2);
    left: calc(-1 * var(--link));
    width: var(--link);
    border-top: var(--border) solid var(--color-line-strong);
  }
  /* Trait qui part du match : tout droit, ou vers le milieu de la paire */
  li.straight::after,
  li.pair::after {
    content: '';
    position: absolute;
    top: calc(50% - var(--border) / 2);
    right: var(--link);
    width: var(--link);
    border-top: var(--border) solid var(--path);
  }
  li.straight::after {
    z-index: 1; /* par-dessus le trait d'arrivée du match suivant */
    right: 0;
    width: calc(2 * var(--link));
  }
  li.pair:nth-child(odd)::after {
    bottom: calc(-1 * var(--border) / 2);
    border-right: var(--border) solid var(--path);
  }
  li.pair:nth-child(even)::after {
    top: calc(-1 * var(--border) / 2);
    bottom: calc(50% - var(--border) / 2);
    border-top: 0;
    border-right: var(--border) solid var(--path);
    border-bottom: var(--border) solid var(--path);
  }
  .match {
    display: flex;
    border: var(--border) solid var(--color-line-strong);
    background: var(--color-bg);
  }
  .match.bye {
    border-style: dashed;
    color: var(--color-text-muted);
  }
  /* Numéro du match : celui que citent « Vainqueur du match 3 » et le lecteur d'écran */
  .number {
    display: grid;
    flex: none;
    place-items: center;
    width: 2rem;
    border-right: var(--border) solid var(--color-line);
    color: var(--color-text-muted);
    font-size: 0.75rem;
    font-weight: 600;
  }
  .slots {
    flex: 1;
    min-width: 0;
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
  .pending .name {
    color: var(--color-text-muted);
    font-size: var(--text-sm);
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
