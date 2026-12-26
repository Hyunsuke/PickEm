<!-- Rejoindre une équipe avec le lien d'invitation envoyé par le capitaine. -->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { api } from '#lib/api.ts';
  import { session } from '#lib/session.svelte.ts';

  const tournamentId = page.params.id!;
  const token = page.url.searchParams.get('token') ?? '';
  let error = $state('');
  let busy = $state(false);

  async function join() {
    busy = true;
    error = '';
    try {
      await api(`/tournaments/${tournamentId}/teams/join`, { method: 'POST', body: { token } });
      await goto(`/tournois/${tournamentId}`);
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head>
  <title>Rejoindre une équipe – PickEm</title>
</svelte:head>

<div class="card">
  <h1>Rejoindre une équipe</h1>
  {#if !token}
    <p class="error">Lien d’invitation incomplet : demandez un nouveau lien à votre capitaine.</p>
  {:else if !session.ready}
    <p role="status">Chargement…</p>
  {:else if !session.user}
    <p>
      <a href="/connexion?redirect={encodeURIComponent(page.url.pathname + page.url.search)}"
        >Connectez-vous</a
      >
      ou
      <a href="/inscription?redirect={encodeURIComponent(page.url.pathname + page.url.search)}"
        >créez un compte joueur</a
      >
      pour rejoindre l’équipe.
    </p>
  {:else}
    <p>Vous avez été invité à rejoindre une équipe de ce tournoi.</p>
    <button type="button" disabled={busy} onclick={join}>Rejoindre l’équipe</button>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  {/if}
</div>
