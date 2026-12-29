<!-- Profil : pseudo, rôle (joueur ou spectateur) et badges gagnés. -->
<script lang="ts">
  import { doc, onSnapshot } from 'firebase/firestore';
  import { api, fieldError } from '#lib/api.ts';
  import type { BadgeCounts } from '#lib/badges.ts';
  import BadgeList from '#lib/components/BadgeList.svelte';
  import { db } from '#lib/firebase.ts';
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

  let badges = $state<BadgeCounts | undefined>();
  $effect(() => {
    const uid = session.user?.uid;
    if (!uid) return;
    return onSnapshot(doc(db, 'leaderboard', 'general'), (snap) => {
      badges = snap.data()?.badges?.[uid];
    });
  });

  const nameError = $derived(fieldError(error, 'displayName'));
</script>

<svelte:head>
  <title>Mon profil – NOSTRA</title>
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

{#if session.user}
  <section class="card narrow" aria-labelledby="badges-title">
    <h2 id="badges-title">Mes badges</h2>
    <BadgeList counts={badges} empty="Pas encore de badge : pronostiquez pour en gagner." />
    <p><a href="/classements#badges">Tous les badges</a></p>
  </section>
{/if}
