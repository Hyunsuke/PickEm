<!-- Rejoindre un groupe privé avec le lien envoyé par un ami. -->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { api } from '#lib/api.ts';
  import { session } from '#lib/session.svelte.ts';

  const code = page.url.searchParams.get('code') ?? '';
  const back = encodeURIComponent(page.url.pathname + page.url.search);
  let error = $state('');
  let busy = $state(false);

  async function join() {
    busy = true;
    error = '';
    try {
      const { id } = await api<{ id: string }>('/groups/join', { method: 'POST', body: { code } });
      await goto(`/groupes/${id}`);
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head>
  <title>Rejoindre un groupe – NOSTRA</title>
</svelte:head>

<div class="card">
  <h1>Rejoindre un groupe</h1>
  {#if !code}
    <p class="error">Lien d’invitation incomplet : demandez un nouveau lien à votre ami.</p>
  {:else if !session.ready}
    <p role="status">Chargement…</p>
  {:else if !session.user}
    <p>
      <a href="/connexion?redirect={back}">Connectez-vous</a> ou
      <a href="/inscription?redirect={back}">créez un compte</a> pour rejoindre le groupe.
    </p>
  {:else}
    <p>
      Les membres du groupe verront votre pseudo, vos points et vos pronostics une fois verrouillés.
    </p>
    <button type="button" disabled={busy} onclick={join}>Rejoindre le groupe</button>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  {/if}
</div>
