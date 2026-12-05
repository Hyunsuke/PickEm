<script lang="ts">
  import { collection, onSnapshot, query, where } from 'firebase/firestore';
  import { api } from '#lib/api.ts';
  import { db } from '#lib/firebase.ts';
  import { session } from '#lib/session.svelte.ts';
  import { formatDate, STATUS_LABELS, type Tournament } from '#lib/types.ts';

  interface SearchResult {
    externalId: string;
    name: string;
    game: string;
    startAt: string | null;
    sourceUrl: string;
  }

  let text = $state('');
  let searchError = $state('');
  let searching = $state(false);
  let results = $state<SearchResult[] | null>(null);
  let message = $state('');
  let actionError = $state('');
  let busy = $state(false);
  let imported = $state<Tournament[]>([]);
  let searchInput = $state<HTMLInputElement>();

  // Tournois déjà importés, en temps réel (état de synchro compris).
  $effect(() =>
    onSnapshot(query(collection(db, 'tournaments'), where('readOnly', '==', true)), (snap) => {
      imported = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament);
    }),
  );

  async function search(event: SubmitEvent) {
    event.preventDefault();
    searchError = '';
    results = null;
    if (!text.trim()) {
      searchError = 'Indiquez un nom de tournoi (ex. « Genesis ») ou collez son URL start.gg.';
      searchInput?.focus();
      return;
    }
    searching = true;
    try {
      results = await api<SearchResult[]>(`/imports/search?q=${encodeURIComponent(text.trim())}`);
    } catch (e) {
      searchError = (e as Error).message;
    } finally {
      searching = false;
    }
  }

  // Import ou synchro : une seule action à la fois, avec un message de progression.
  async function run(progress: string, action: () => Promise<string>) {
    busy = true;
    actionError = '';
    message = progress;
    try {
      message = await action();
    } catch (e) {
      message = '';
      actionError = (e as Error).message;
    } finally {
      busy = false;
    }
  }

  const importTournament = (result: SearchResult) =>
    run(
      `Import de « ${result.name} » en cours… (jusqu’à quelques minutes pour un gros tournoi)`,
      async () => {
        await api('/imports', { method: 'POST', body: { externalId: result.externalId } });
        return `« ${result.name} » importé. Il apparaît dans la liste des tournois importés.`;
      },
    );

  const syncTournament = (tournament: Tournament) =>
    run(`Synchronisation de « ${tournament.name} » en cours…`, async () => {
      await api(`/imports/${tournament.id}/sync`, { method: 'POST' });
      return `« ${tournament.name} » est à jour.`;
    });
</script>

<svelte:head>
  <title>Importer un tournoi – PickEm</title>
</svelte:head>

<h1>Importer un tournoi start.gg</h1>

{#if !session.ready}
  <p role="status">Chargement…</p>
{:else if !session.user}
  <p>Cette page est réservée aux administrateurs. <a href="/connexion">Connectez-vous</a>.</p>
{:else}
  <form onsubmit={search}>
    <label for="search">Nom ou URL du tournoi</label>
    <p id="search-hint">Exemple : « Genesis » ou https://www.start.gg/tournament/…/event/…</p>
    <input
      id="search"
      type="search"
      bind:this={searchInput}
      bind:value={text}
      aria-invalid={searchError ? 'true' : undefined}
      aria-describedby={searchError ? 'search-hint search-error' : 'search-hint'}
    />
    <button type="submit" disabled={searching}>{searching ? 'Recherche…' : 'Rechercher'}</button>
    {#if searchError}
      <p id="search-error" role="alert">{searchError}</p>
    {/if}
  </form>

  <p role="status">{message}</p>
  {#if actionError}
    <p role="alert">Échec : {actionError}</p>
  {/if}

  {#if results}
    <section aria-labelledby="results-title">
      <h2 id="results-title">Résultats ({results.length})</h2>
      {#if results.length === 0}
        <p>Aucun tournoi trouvé. Essayez un autre nom ou collez l’URL exacte du tournoi.</p>
      {/if}
      <ul>
        {#each results as result (result.externalId)}
          <li>
            <strong>{result.name}</strong> – {result.game} –
            {result.startAt
              ? new Date(result.startAt).toLocaleDateString('fr-FR')
              : 'date inconnue'}
            –
            <a href={result.sourceUrl} target="_blank" rel="noopener noreferrer">
              voir sur start.gg (nouvel onglet)
            </a>
            <button type="button" disabled={busy} onclick={() => importTournament(result)}>
              Importer<span class="visually-hidden"> « {result.name} »</span>
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <section aria-labelledby="imported-title">
    <h2 id="imported-title">Tournois importés</h2>
    {#if imported.length === 0}
      <p>Aucun tournoi importé pour le moment.</p>
    {:else}
      <table>
        <thead>
          <tr>
            <th scope="col">Tournoi</th>
            <th scope="col">État</th>
            <th scope="col">Dernière synchro réussie</th>
            <th scope="col">Erreur de synchro</th>
            <th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
          {#each imported as tournament (tournament.id)}
            <tr>
              <td><a href="/tournois/{tournament.id}">{tournament.name}</a></td>
              <td>{STATUS_LABELS[tournament.status]}</td>
              <td>{formatDate(tournament.lastSyncedAt)}</td>
              <td>{tournament.syncError ?? 'Aucune'}</td>
              <td>
                <button type="button" disabled={busy} onclick={() => syncTournament(tournament)}>
                  Synchroniser<span class="visually-hidden"> « {tournament.name} »</span>
                </button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </section>
{/if}

<style>
  /* Texte lu par les lecteurs d'écran mais invisible à l'écran. */
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
