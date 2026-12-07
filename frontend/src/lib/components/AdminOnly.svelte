<!--
  Affiche le contenu seulement pour un administrateur connecté.
  (Confort d'affichage : les vraies vérifications sont faites par l'API.)
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { session } from '#lib/session.svelte.ts';

  let { children }: { children: Snippet } = $props();
</script>

{#if !session.ready}
  <p role="status">Chargement…</p>
{:else if !session.user}
  <p class="card">Page réservée aux administrateurs. <a href="/connexion">Connectez-vous</a>.</p>
{:else if session.role !== 'admin'}
  <p class="card">Page réservée aux administrateurs.</p>
{:else}
  {@render children()}
{/if}
