<!--
  Liste de tournois en cartes (accueil, /tournois). Chaque carte a un vrai titre qui porte
  le lien (navigation par titres au lecteur d'écran) ; toute la carte est cliquable.
-->
<script lang="ts">
  import { formatDate, SOURCE_LABELS, STATUS_LABELS, type Tournament } from '#lib/types.ts';

  let {
    tournaments,
    level = 2,
  }: {
    tournaments: Tournament[];
    /** Niveau du titre de chaque carte (un de plus que le titre de la section). */
    level?: number;
  } = $props();
</script>

<ul class="tours">
  {#each tournaments as t (t.id)}
    <li class="tour">
      <span class="top">
        {#if t.status === 'ongoing'}
          <span class="live">En direct</span>
        {:else}
          <span class="label">{STATUS_LABELS[t.status]}</span>
        {/if}
        <span class="tag">{t.readOnly ? (SOURCE_LABELS[t.source] ?? t.source) : 'Interne'}</span>
      </span>
      <svelte:element this={`h${level}`} class="name">
        <a href="/tournois/{t.id}">{t.name}</a>
      </svelte:element>
      <span class="tags"><span class="tag">{t.game}</span></span>
      <span class="when">
        <span class="label">Début</span>
        <span class="mono">{formatDate(t.startAt)}</span>
      </span>
    </li>
  {/each}
</ul>

<style>
  .tours {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(18rem, 100%), 1fr));
    margin: 0;
    padding: 0;
    border-top: var(--border) solid var(--color-line);
    border-left: var(--border) solid var(--color-line);
    list-style: none;
  }

  .tour {
    position: relative;
    display: grid;
    grid-template-rows: auto 1fr auto auto;
    gap: var(--space-3);
    min-width: 0;
    padding: var(--space-6) var(--space-4);
    border-right: var(--border) solid var(--color-line);
    border-bottom: var(--border) solid var(--color-line);
  }

  .tour:hover {
    background: var(--color-surface);
  }

  .top {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .name {
    margin: 0;
    font-size: 1.625rem;
    line-height: 1;
  }

  .name a {
    text-decoration: none;
  }

  /* Toute la carte est cliquable : le lien du titre la recouvre. */
  .name a::after {
    content: '';
    position: absolute;
    inset: 0;
  }

  .tour:hover .name a {
    text-decoration: underline;
    text-decoration-color: var(--color-accent);
    text-decoration-thickness: 3px;
  }

  .when {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-3);
    padding-top: var(--space-3);
    border-top: var(--border) solid var(--color-line);
  }
</style>
