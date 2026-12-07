<script lang="ts">
  // Maquette de la page d'accueil, sur des données d'exemple (#lib/home/demo-data.ts).
  // Elle vit ici pour être validée par l'équipe sans toucher à la vraie page d'accueil.
  // /maquette/accueil?vue=connecte ouvre directement la vue connectée.
  import { page } from '$app/state';
  import MemberHome from '#lib/home/MemberHome.svelte';
  import SiteHeader from '#lib/home/SiteHeader.svelte';
  import VisitorHome from '#lib/home/VisitorHome.svelte';
  import { user } from '#lib/home/demo-data.ts';

  let loggedIn = $state(page.url.searchParams.get('vue') === 'connecte');
</script>

<svelte:head>
  <title>Maquette · Accueil · NOSTRA</title>
</svelte:head>

<div class="mockbar">
  <div class="wrap">
    <span class="label">Maquette · données d'exemple</span>
    <div class="switch" role="group" aria-label="Afficher la page en tant que">
      <button type="button" aria-pressed={!loggedIn} onclick={() => (loggedIn = false)}>
        Visiteur
      </button>
      <button type="button" aria-pressed={loggedIn} onclick={() => (loggedIn = true)}>
        Connecté
      </button>
    </div>
  </div>
</div>

<SiteHeader user={loggedIn ? user : null} />

<main id="contenu" class="wrap">
  {#if loggedIn}
    <MemberHome />
  {:else}
    <VisitorHome />
  {/if}
</main>

<style>
  .mockbar {
    border-bottom: var(--border) dashed var(--color-line);
  }

  .mockbar .wrap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding-block: var(--space-2);
  }

  .switch {
    display: inline-flex;
    border: var(--border) solid var(--color-line-strong);
  }

  .switch button {
    min-height: 40px;
    padding: 0 var(--space-4);
    border: 0;
    background: transparent;
    color: var(--color-text-muted);
    font: 600 0.75rem / 1 var(--font-mono);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    cursor: pointer;
  }

  .switch button[aria-pressed='true'] {
    background: var(--color-text);
    color: var(--color-bg);
  }

  main {
    padding-block: var(--space-12) 72px;
  }
</style>
