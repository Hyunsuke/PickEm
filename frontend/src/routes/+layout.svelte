<script lang="ts">
  import favicon from '#lib/assets/favicon.svg';
  import { signOut } from 'firebase/auth';
  import { auth } from '#lib/firebase.ts';
  import { session } from '#lib/session.svelte.ts';
  import type { LayoutProps } from './$types';

  let { children }: LayoutProps = $props();
</script>

<svelte:head>
  <link rel="icon" href={favicon} />
</svelte:head>

<a href="#contenu">Aller au contenu</a>

<header>
  <nav aria-label="Navigation principale">
    <ul>
      <li><a href="/">Accueil</a></li>
      <li><a href="/admin/imports">Importer un tournoi</a></li>
      {#if session.user}
        <li>
          Connecté : {session.user.email}
          <button type="button" onclick={() => signOut(auth)}>Se déconnecter</button>
        </li>
      {:else}
        <li><a href="/connexion">Se connecter</a></li>
      {/if}
    </ul>
  </nav>
</header>

<main id="contenu">
  {@render children()}
</main>

<style>
  :global(:focus-visible) {
    outline: 3px solid;
    outline-offset: 2px;
  }
</style>
