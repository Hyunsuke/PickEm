<script lang="ts">
  import AdminOnly from '#lib/components/AdminOnly.svelte';
  import TournamentEditor from '#lib/components/TournamentEditor.svelte';
  import { emptyPhase, emptyTournament } from '#lib/tournamentForm.ts';
</script>

<svelte:head>
  <title>Nouveau tournoi – PickEm</title>
</svelte:head>

<h1>Nouveau tournoi</h1>
<AdminOnly>
  <TournamentEditor initial={emptyTournament()} initialPhases={[emptyPhase(0)]} />
</AdminOnly>
