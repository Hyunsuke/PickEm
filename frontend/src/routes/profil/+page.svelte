<!-- Profil : pseudo, rôle (joueur ou spectateur), badges gagnés et points corrigés. -->
<script lang="ts">
  import {
    collection,
    doc,
    getDoc,
    onSnapshot,
    query,
    where,
    type Timestamp,
  } from 'firebase/firestore';
  import { SvelteMap } from 'svelte/reactivity';
  import { api, fieldError } from '#lib/api.ts';
  import type { BadgeCounts } from '#lib/badges.ts';
  import BadgeList from '#lib/components/BadgeList.svelte';
  import { db } from '#lib/firebase.ts';
  import { refreshRole, session } from '#lib/session.svelte.ts';
  import { formatDate } from '#lib/types.ts';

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

  // Points modifiés après coup, quand le résultat d'un match est corrigé.
  interface Correction {
    id: string;
    tournamentId: string;
    before: number;
    after: number;
    reason: string;
    at: Timestamp;
  }
  let corrections = $state<Correction[] | null>(null);
  const tournamentNames = new SvelteMap<string, string>();
  $effect(() => {
    const uid = session.user?.uid;
    if (!uid) return;
    return onSnapshot(
      query(collection(db, 'pointsHistory'), where('userId', '==', uid)),
      (snap) => {
        corrections = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as Correction)
          .sort((a, b) => b.at.toMillis() - a.at.toMillis());
        for (const id of new Set(corrections.map((c) => c.tournamentId))) {
          if (tournamentNames.has(id)) continue;
          tournamentNames.set(id, 'Tournoi');
          getDoc(doc(db, 'tournaments', id)).then(
            (t) => tournamentNames.set(id, t.data()?.name ?? 'Tournoi supprimé'),
            () => {},
          );
        }
      },
    );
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

  <section class="card narrow" aria-labelledby="corrections-title">
    <h2 id="corrections-title">Points corrigés</h2>
    <p>Quand le résultat d’un match est corrigé, vos points sont recalculés. Rien n’est caché.</p>
    {#if !corrections}
      <p role="status">Chargement…</p>
    {:else if corrections.length === 0}
      <p>Aucune correction : tous vos points sont ceux du premier résultat.</p>
    {:else}
      <ul>
        {#each corrections as correction (correction.id)}
          <li>
            <a href="/tournois/{correction.tournamentId}"
              >{tournamentNames.get(correction.tournamentId)}</a
            >
            : <span class="mono">{correction.before}</span>
            <span aria-hidden="true">→</span><span class="visually-hidden">devenu</span>
            <span class="mono">{correction.after}</span> points<br />
            <span class="muted">
              {correction.reason},
              <time datetime={correction.at.toDate().toISOString()}
                >{formatDate(correction.at)}</time
              >
            </span>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/if}
