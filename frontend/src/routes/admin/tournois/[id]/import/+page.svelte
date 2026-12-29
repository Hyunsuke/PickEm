<!-- Import d'un fichier CSV ou JSON : aperçu (erreurs ligne par ligne), import, annulation. -->
<script lang="ts">
  import { page } from '$app/state';
  import { collection, onSnapshot, query, where } from 'firebase/firestore';
  import { api, ApiError } from '#lib/api.ts';
  import AdminOnly from '#lib/components/AdminOnly.svelte';
  import AdminTournamentNav from '#lib/components/AdminTournamentNav.svelte';
  import { db } from '#lib/firebase.ts';
  import { LiveTournament } from '#lib/live.svelte.ts';
  import { formatDate } from '#lib/types.ts';
  import type { Timestamp } from 'firebase/firestore';

  interface Preview {
    errors: { location: string; message: string }[];
    participantsAdded: string[];
    participantsUpdated: string[];
    results: { location: string; summary: string }[];
  }
  interface ImportDoc {
    id: string;
    at: Timestamp;
    format: string;
    undone: boolean;
    summary: Preview;
  }

  const id = $derived(page.params.id!);
  const live = new LiveTournament();
  $effect(() => live.watch(id));

  let history = $state<ImportDoc[]>([]);
  $effect(() =>
    onSnapshot(query(collection(db, 'fileImports'), where('tournamentId', '==', id)), (snap) => {
      history = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as ImportDoc)
        .sort((a, b) => b.at.toMillis() - a.at.toMillis());
    }),
  );

  let format = $state<'csv' | 'json'>('csv');
  let content = $state('');
  let fileName = $state('');
  let preview = $state<Preview | null>(null);
  let message = $state('');
  let error = $state('');
  let busy = $state(false);

  async function load(event: Event) {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    fileName = file.name;
    format = file.name.toLowerCase().endsWith('.json') ? 'json' : 'csv';
    content = await file.text();
    preview = null;
    message = '';
    error = '';
  }

  async function run(action: () => Promise<string>) {
    busy = true;
    error = '';
    message = '';
    try {
      message = await action();
    } catch (e) {
      error = (e as Error).message;
      if (e instanceof ApiError && Array.isArray(e.data.errors))
        preview = e.data as unknown as Preview;
    } finally {
      busy = false;
    }
  }

  const check = () =>
    run(async () => {
      preview = await api<Preview>(`/tournaments/${id}/file-imports/preview`, {
        method: 'POST',
        body: { format, content },
      });
      return preview.errors.length ? '' : 'Fichier valide : vérifiez l’aperçu puis importez.';
    });

  const apply = () =>
    run(async () => {
      await api(`/tournaments/${id}/file-imports`, { method: 'POST', body: { format, content } });
      preview = null;
      content = '';
      fileName = '';
      return 'Import terminé. Il peut être annulé ci-dessous.';
    });

  const undo = (importId: string) => {
    if (!confirm('Annuler cet import et revenir à l’état d’avant ?')) return;
    return run(async () => {
      await api(`/tournaments/${id}/file-imports/${importId}/undo`, { method: 'POST' });
      return 'Import annulé.';
    });
  };

  const latest = $derived(history.find((h) => !h.undone));
</script>

<svelte:head>
  <title>Import de fichier – {live.tournament?.name ?? 'Tournoi'} – NOSTRA</title>
</svelte:head>

<AdminOnly>
  {#if !live.tournament}
    <p role="status">Chargement…</p>
  {:else}
    <AdminTournamentNav tournament={live.tournament} title="Import de fichier" />

    <section class="card" aria-labelledby="file-title">
      <h2 id="file-title">Fichier à importer</h2>
      <p>
        Participants et équipes, seeds et résultats (par exemple d’un tournoi joué hors ligne), au
        format CSV ou JSON. Format détaillé et exemples : documentation « Importer un fichier ».
      </p>
      <div class="field">
        <label for="file">Fichier CSV ou JSON</label>
        <input
          id="file"
          type="file"
          accept=".csv,.json,text/csv,application/json"
          onchange={load}
        />
      </div>
      {#if fileName}<p class="muted">Fichier chargé : {fileName} ({format.toUpperCase()})</p>{/if}
      <div class="actions">
        <button type="button" disabled={busy || !content} onclick={check}
          >Vérifier et voir l’aperçu</button
        >
        {#if preview && preview.errors.length === 0}
          <button type="button" disabled={busy} onclick={apply}>Importer</button>
          <button type="button" class="secondary" onclick={() => (preview = null)}>Annuler</button>
        {/if}
      </div>
      <p role="status" aria-live="polite">{message}</p>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
    </section>

    {#if preview}
      <section class="card" aria-labelledby="preview-title">
        <h2 id="preview-title">Aperçu</h2>
        {#if preview.errors.length}
          <h3 class="error">{preview.errors.length} erreur(s) à corriger</h3>
          <div class="table-wrapper">
            <table>
              <thead><tr><th scope="col">Emplacement</th><th scope="col">Problème</th></tr></thead>
              <tbody>
                {#each preview.errors as e, i (i)}
                  <tr><td>{e.location}</td><td>{e.message}</td></tr>
                {/each}
              </tbody>
            </table>
          </div>
        {/if}
        {#if preview.participantsAdded.length}
          <h3>Participants ajoutés ({preview.participantsAdded.length})</h3>
          <p>{preview.participantsAdded.join(', ')}</p>
        {/if}
        {#if preview.participantsUpdated.length}
          <h3>Participants modifiés ({preview.participantsUpdated.length})</h3>
          <p>{preview.participantsUpdated.join(', ')}</p>
        {/if}
        {#if preview.results.length}
          <h3>Résultats ({preview.results.length})</h3>
          <ul>
            {#each preview.results as r, i (i)}<li>{r.location} — {r.summary}</li>{/each}
          </ul>
        {/if}
      </section>
    {/if}

    <section class="card" aria-labelledby="history-title">
      <h2 id="history-title">Imports précédents</h2>
      {#if history.length === 0}
        <p>Aucun import.</p>
      {:else}
        <ul class="items">
          {#each history as h (h.id)}
            <li>
              <div>
                <div class="tags">
                  <time datetime={h.at.toDate().toISOString()}>{formatDate(h.at)}</time>
                  <span class="tag">{h.format.toUpperCase()}</span>
                  {#if h.undone}<span class="tag">Annulé</span>{/if}
                </div>
                <span class="muted"
                  >{h.summary.participantsAdded.length} ajout(s), {h.summary.participantsUpdated
                    .length} modification(s), {h.summary.results.length} résultat(s)</span
                >
              </div>
              {#if latest?.id === h.id}
                <button
                  type="button"
                  class="secondary btn-sm"
                  disabled={busy}
                  onclick={() => undo(h.id)}>Annuler cet import</button
                >
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}
</AdminOnly>
