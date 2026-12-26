<script lang="ts">
  import '../app.css';
  import favicon from '#lib/assets/favicon.svg';
  import { signOut } from 'firebase/auth';
  import { auth } from '#lib/firebase.ts';
  import { session } from '#lib/session.svelte.ts';
  import { keepFocusAfterSubmit } from '#lib/focus.ts';
  import { onMount } from 'svelte';
  import type { LayoutProps } from './$types';
  import '#lib/styles/index.ts';

  let { children }: LayoutProps = $props();

  onMount(keepFocusAfterSubmit);
</script>

<svelte:head>
  <link rel="icon" href={favicon} />
  <title>NOSTRA</title>
</svelte:head>

<a class="skip-link" href="#contenu">Aller au contenu</a>

<header class="site-header">
  <nav class="container" aria-label="Navigation principale">
    <a class="brand" href="/">PickEm</a>
    <ul>
      <li><a href="/tournois">Tournois</a></li>
      {#if session.user}
        <li><a href="/notifications">Notifications</a></li>
      {/if}
      {#if session.role === 'admin'}
        <li><a href="/admin/tournois">Gérer les tournois</a></li>
        <li><a href="/admin/jeux">Jeux</a></li>
        <li><a href="/admin/imports">Importer de start.gg</a></li>
      {/if}
    </ul>
    <div class="user">
      {#if session.user}
        <a href="/profil">Mon profil</a>
        <button type="button" class="secondary" onclick={() => signOut(auth)}>
          Se déconnecter
        </button>
      {:else}
        <a href="/connexion">Se connecter</a> · <a href="/inscription">Créer un compte</a>
      {/if}
    </div>
  </nav>
</header>

<main id="contenu" class="container">
  {@render children()}
</main>

<footer class="site-footer">
  <p class="container">
    <a href="/accessibilite">Accessibilité : partiellement conforme</a>
  </p>
</footer>
