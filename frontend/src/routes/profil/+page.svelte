<!-- Profil : pseudo et rôle (joueur ou spectateur). -->
<script lang="ts">
  import { api, fieldError } from '#lib/api.ts';
  import { refreshRole, session } from '#lib/session.svelte.ts';

  let displayName = $state('');
  let role = $state<'player' | 'spectator'>('player');
  let error = $state<unknown>(null);
  let message = $state('');
  let busy = $state(false);

  $effect(() => {
    if (!session.user) return;
    api<{ displayName?: string; role?: string }>('/me').then((me) => {
      displayName = me.displayName ?? '';
      role = me.role === 'spectator' ? 'spectator' : 'player';
    });
  });

  async function save(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = null;
    message = '';
    try {
      await api('/me', { method: 'PUT', body: { displayName, role } });
      await refreshRole();
      message = 'Profil enregistré.';
    } catch (e) {
      error = e;
    } finally {
      busy = false;
    }
  }

  const nameError = $derived(fieldError(error, 'displayName'));
</script>

<svelte:head>
  <title>Mon profil – PickEm</title>
</svelte:head>

<div class="card narrow">
  <h1>Mon profil</h1>
  {#if !session.ready}
    <p role="status">Chargement…</p>
  {:else if !session.user}
    <p><a href="/connexion">Connectez-vous</a> pour modifier votre profil.</p>
  {:else}
    <form onsubmit={save} novalidate>
      <div class="field">
        <label for="display-name">Pseudo</label>
        <input
          id="display-name"
          bind:value={displayName}
          required
          aria-invalid={nameError ? 'true' : undefined}
          aria-describedby={nameError ? 'display-name-error' : undefined}
        />
        {#if nameError}<p id="display-name-error" class="error">{nameError}</p>{/if}
      </div>
      {#if session.role === 'admin'}
        <p>Rôle : administrateur.</p>
      {:else}
        <fieldset class="field">
          <legend>Rôle</legend>
          <label class="choice"
            ><input type="radio" name="role" bind:group={role} value="player" /> Joueur : je m’inscris
            à des tournois</label
          >
          <label class="choice"
            ><input type="radio" name="role" bind:group={role} value="spectator" /> Spectateur : je suis
            et je pronostique</label
          >
        </fieldset>
      {/if}
      <button type="submit" disabled={busy}>Enregistrer</button>
      <p role="status">{message}</p>
      {#if error && !nameError}<p class="error" role="alert">{(error as Error).message}</p>{/if}
    </form>
  {/if}
</div>
