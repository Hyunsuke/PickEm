<script lang="ts">
  // Maquette de l'accueil d'un utilisateur connecté, sur des données d'exemple
  // (#lib/home/demo-data.ts) : groupes d'amis, séries et badges n'existent pas encore.
  // L'accueil visiteur, lui, est la vraie page d'accueil (src/routes/+page.svelte).
  import MemberHome from '#lib/home/MemberHome.svelte';
</script>

<svelte:head>
  <title>Maquette · Accueil connecté · NOSTRA</title>
</svelte:head>

<p class="notice mockup">
  <strong>Maquette, données d’exemple.</strong> Accueil prévu pour un utilisateur connecté : rien n’est
  encore branché sur les vraies données.
</p>

<MemberHome />

<style>
  .mockup {
    margin: 0 0 var(--space-8);
  }
</style>
