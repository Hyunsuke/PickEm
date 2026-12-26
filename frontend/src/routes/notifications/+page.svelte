<!-- Notifications de l'utilisateur (match appelé, horaire, litige…), en temps réel. -->
<script lang="ts">
  import { collection, onSnapshot, query, where } from 'firebase/firestore';
  import { db } from '#lib/firebase.ts';
  import { session } from '#lib/session.svelte.ts';
  import { formatDate, type Notification } from '#lib/types.ts';

  let notifications = $state<Notification[]>([]);

  $effect(() => {
    if (!session.user) return;
    return onSnapshot(
      query(collection(db, 'notifications'), where('userId', '==', session.user.uid)),
      (snap) => {
        notifications = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as Notification)
          .sort((a, b) => b.at.toMillis() - a.at.toMillis());
      },
    );
  });
</script>

<svelte:head>
  <title>Notifications – PickEm</title>
</svelte:head>

<h1>Notifications</h1>
{#if !session.ready}
  <p role="status">Chargement…</p>
{:else if !session.user}
  <p class="card"><a href="/connexion">Connectez-vous</a> pour voir vos notifications.</p>
{:else if notifications.length === 0}
  <p class="card">Aucune notification.</p>
{:else}
  <ul class="card list" aria-live="polite">
    {#each notifications.slice(0, 50) as n (n.id)}
      <li>
        <a href="/tournois/{n.tournamentId}">{n.message}</a>
        <span class="muted"> — {formatDate(n.at)}</span>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .list {
    list-style: none;
  }
  .list li + li {
    border-top: 1px solid var(--border);
    padding-top: 0.5rem;
    margin-top: 0.5rem;
  }
</style>
