<!-- Journal d'audit (admins) : qui a fait quoi, quand et pourquoi. Lu page par page. -->
<script lang="ts">
  import {
    collection,
    doc,
    getDoc,
    getDocs,
    limit,
    orderBy,
    query,
    startAfter,
    type QueryDocumentSnapshot,
  } from 'firebase/firestore';
  import { SvelteMap } from 'svelte/reactivity';
  import { ACTION_LABELS, auditLines, type AuditEntry } from '#lib/audit.ts';
  import AdminOnly from '#lib/components/AdminOnly.svelte';
  import { db } from '#lib/firebase.ts';
  import { session } from '#lib/session.svelte.ts';
  import { formatDate } from '#lib/types.ts';

  const PAGE_SIZE = 50;

  let entries = $state<AuditEntry[]>([]);
  let last: QueryDocumentSnapshot | null = null;
  let more = $state(false);
  let loading = $state(false);
  let loaded = $state(false);
  let error = $state('');
  let message = $state('');
  let action = $state('');

  // Noms des auteurs, des comptes visés et des tournois : lus une seule fois chacun.
  const names = new SvelteMap<string, string>();
  async function loadName(path: string, field: string, fallback: string) {
    if (names.has(path)) return;
    names.set(path, fallback);
    const snap = await getDoc(doc(db, path)).catch(() => null);
    const name = snap?.data()?.[field];
    if (name) names.set(path, name);
  }

  async function load() {
    loading = true;
    error = '';
    message = '';
    try {
      const snap = await getDocs(
        query(
          collection(db, 'auditLog'),
          orderBy('at', 'desc'),
          ...(last ? [startAfter(last)] : []),
          limit(PAGE_SIZE),
        ),
      );
      const page = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as AuditEntry);
      if (entries.length > 0) message = `${page.length} actions de plus affichées.`;
      entries = [...entries, ...page];
      last = snap.docs.at(-1) ?? last;
      more = snap.size === PAGE_SIZE;
      for (const { userId, tournamentId, details } of page) {
        if (userId) void loadName(`users/${userId}`, 'displayName', `Compte ${userId}`);
        if (typeof details.uid === 'string')
          void loadName(`users/${details.uid}`, 'displayName', `Compte ${details.uid}`);
        if (tournamentId) void loadName(`tournaments/${tournamentId}`, 'name', tournamentId);
      }
      loaded = true;
    } catch (e) {
      error = (e as Error).message;
    } finally {
      loading = false;
    }
  }

  let started = false;
  $effect(() => {
    if (session.role !== 'admin' || started) return;
    started = true;
    void load();
  });

  const shown = $derived(action ? entries.filter((e) => e.action === action) : entries);
  /** Lignes de détail, avec le pseudo du compte visé à la place de son identifiant. */
  const lines = (entry: AuditEntry) =>
    auditLines(entry).map((line) =>
      line === `Compte ${entry.details.uid}`
        ? `Compte visé : ${names.get(`users/${entry.details.uid}`) ?? entry.details.uid}`
        : line,
    );
</script>

<svelte:head>
  <title>Journal d’audit – NOSTRA</title>
</svelte:head>

<h1>Journal d’audit</h1>

<AdminOnly>
  <section class="card" aria-labelledby="journal-title">
    <h2 id="journal-title">Actions sensibles</h2>
    <p>
      Corrections de score, litiges, sanctions, imports et modération des comptes, de la plus
      récente à la plus ancienne. Personne ne peut modifier ce journal depuis la plateforme.
    </p>
    <div class="field">
      <label for="action">Type d’action</label>
      <select id="action" bind:value={action}>
        <option value="">Toutes</option>
        {#each Object.entries(ACTION_LABELS) as [value, label] (value)}
          <option {value}>{label}</option>
        {/each}
      </select>
    </div>

    {#if error}<p class="error" role="alert">Échec : {error}</p>{/if}
    <p role="status" class="visually-hidden">{message}</p>
    {#if !loaded}
      {#if !error}<p role="status">Chargement…</p>{/if}
    {:else if shown.length === 0}
      <p>
        {action
          ? `Aucune action de ce type parmi les ${entries.length} affichées.`
          : 'Aucune action.'}
      </p>
    {:else}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="table-wrapper" role="region" aria-labelledby="journal-title" tabindex="0">
        <table>
          <caption class="visually-hidden">Actions sensibles, les plus récentes d’abord</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Action</th>
              <th scope="col">Auteur</th>
              <th scope="col">Tournoi</th>
              <th scope="col">Détails</th>
            </tr>
          </thead>
          <tbody>
            {#each shown as entry (entry.id)}
              <tr>
                <td
                  ><time datetime={entry.at.toDate().toISOString()}>{formatDate(entry.at)}</time
                  ></td
                >
                <td><span class="tag">{ACTION_LABELS[entry.action] ?? entry.action}</span></td>
                <td>{entry.userId ? names.get(`users/${entry.userId}`) : 'Automatique'}</td>
                <td>
                  {#if entry.tournamentId}
                    <a href="/tournois/{entry.tournamentId}">
                      {names.get(`tournaments/${entry.tournamentId}`)}
                    </a>
                  {:else}
                    —
                  {/if}
                </td>
                <td>
                  {#each lines(entry) as line, i (i)}<div>{line}</div>{/each}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
    {#if more}
      <p>
        <button type="button" class="secondary" disabled={loading} onclick={load}>
          {loading ? 'Chargement…' : 'Afficher plus d’actions'}
        </button>
      </p>
    {/if}
  </section>
</AdminOnly>
