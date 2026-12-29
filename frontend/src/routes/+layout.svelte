<script lang="ts">
  // Charte NOSTRA (variables, polices, boutons) puis composants communs du site.
  import '#lib/styles/index.ts';
  import '../app.css';
  import favicon from '#lib/assets/favicon.svg';
  import SiteHeader from '#lib/components/SiteHeader.svelte';
  import { keepFocusAfterSubmit } from '#lib/focus.ts';
  import { onMount } from 'svelte';
  import type { LayoutProps } from './$types';

  let { children }: LayoutProps = $props();

  onMount(keepFocusAfterSubmit);
</script>

<svelte:head>
  <link rel="icon" href={favicon} />
</svelte:head>

<a class="skip-link" href="#contenu">Aller au contenu</a>

<SiteHeader />

<main id="contenu" class="wrap">
  {@render children()}
</main>

<footer class="site-footer">
  <div class="wrap">
    <p class="label">NOSTRA · Tournois et pronostics en direct · Aucun jeu d’argent</p>
    <p><a href="/accessibilite">Accessibilité : partiellement conforme</a></p>
  </div>
</footer>

<style>
  .site-footer {
    border-top: var(--border) solid var(--color-line);
  }

  .site-footer .wrap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-6);
    padding-block: var(--space-6);
  }

  .site-footer p {
    margin: 0;
  }

  .site-footer a {
    font-size: var(--text-sm);
  }
</style>
