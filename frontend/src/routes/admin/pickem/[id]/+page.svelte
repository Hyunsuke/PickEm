<!--
  Constructeur de Pick'em d'un tournoi (interne ou importé) : l'admin ne voit que les
  questions qu'on saura résoudre avec les données du tournoi, choisit le barème et la clôture.
-->
<script lang="ts">
  import { page } from '$app/state';
  import { collection, doc, onSnapshot } from 'firebase/firestore';
  import { api, fieldError } from '#lib/api.ts';
  import AdminOnly from '#lib/components/AdminOnly.svelte';
  import AdminTournamentNav from '#lib/components/AdminTournamentNav.svelte';
  import { db } from '#lib/firebase.ts';
  import { successText, type AvailableQuestion, type Question } from '#lib/pickems.ts';
  import { session } from '#lib/session.svelte.ts';
  import { formatDate, type Tournament } from '#lib/types.ts';

  const id = $derived(page.params.id!);

  let tournament = $state<Tournament | null>(null);
  let questions = $state<Question[]>([]);
  let available = $state<AvailableQuestion[]>([]);
  let questionId = $state('');
  let points = $state(10);
  let closesAt = $state('');
  let error = $state<unknown>(null);
  let message = $state('');
  let busy = $state(false);

  $effect(() =>
    onSnapshot(
      doc(db, 'tournaments', id),
      (s) => (tournament = s.exists() ? ({ id: s.id, ...s.data() } as Tournament) : null),
    ),
  );
  $effect(() =>
    onSnapshot(collection(db, 'tournaments', id, 'pickems'), (snap) => {
      questions = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Question);
    }),
  );

  async function loadAvailable() {
    available = await api<AvailableQuestion[]>(`/tournaments/${id}/pickems/available`);
  }
  $effect(() => {
    if (session.role === 'admin') loadAvailable().catch((e) => (error = e));
  });

  // Clôture proposée par défaut : le début du tournoi, ou dans une heure s'il a déjà commencé
  // (une date passée est refusée). Format du champ datetime-local, à l'heure locale.
  $effect(() => {
    const start = tournament?.startAt?.toDate();
    if (start && !closesAt) {
      const inOneHour = Date.now() + 3_600_000;
      const date = new Date(Math.max(start.getTime(), inOneHour));
      closesAt = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
        .toISOString()
        .slice(0, 16);
    }
  });

  const categories = $derived([...new Set(available.map((q) => q.category))]);

  async function create(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = null;
    message = '';
    try {
      await api(`/tournaments/${id}/pickems`, {
        method: 'POST',
        body: { questionId, points, closesAt: closesAt ? new Date(closesAt).toISOString() : null },
      });
      const title = available.find((q) => q.id === questionId)?.title;
      message = `Question ajoutée : « ${title} »`;
      questionId = '';
      await loadAvailable();
    } catch (e) {
      error = e;
    } finally {
      busy = false;
    }
  }

  const STATUS = { open: 'Ouverte', resolved: 'Résolue', cancelled: 'Annulée' };
  const questionError = $derived(fieldError(error, 'questionId'));
  const pointsError = $derived(fieldError(error, 'points'));
  const closesError = $derived(fieldError(error, 'closesAt'));
</script>

<svelte:head>
  <title>Pick'em – {tournament?.name ?? 'Tournoi'} – NOSTRA</title>
</svelte:head>

<AdminOnly>
  {#if tournament}
    <AdminTournamentNav {tournament} title="Pick'em" />
  {:else}
    <h1>Pick'em</h1>
  {/if}

  <section class="card" aria-labelledby="new-title">
    <h2 id="new-title">Ajouter une question</h2>
    <p class="hint">
      Seules les questions qu’on saura résoudre avec les données de ce tournoi sont proposées (par
      exemple, pas de question sur les personnages si l’import ne les fournit pas).
    </p>
    {#if available.length === 0}
      <p>Toutes les questions disponibles pour ce tournoi sont déjà posées.</p>
    {:else}
      <form onsubmit={create}>
        <div class="field">
          <label for="question">Question</label>
          <select
            id="question"
            bind:value={questionId}
            required
            aria-invalid={questionError ? 'true' : undefined}
            aria-describedby={questionError ? 'question-error' : undefined}
          >
            <option value="" disabled>Choisir une question…</option>
            {#each categories as category (category)}
              <optgroup label={category}>
                {#each available.filter((q) => q.category === category) as q (q.id)}
                  <option value={q.id}>{q.title}</option>
                {/each}
              </optgroup>
            {/each}
          </select>
          {#if questionError}<p id="question-error" class="error">{questionError}</p>{/if}
        </div>
        <div class="row">
          <div class="field">
            <label for="points">Points pour une bonne réponse</label>
            <input
              id="points"
              type="number"
              min="1"
              max="1000"
              bind:value={points}
              required
              aria-invalid={pointsError ? 'true' : undefined}
              aria-describedby={pointsError ? 'points-error' : undefined}
            />
            {#if pointsError}<p id="points-error" class="error">{pointsError}</p>{/if}
          </div>
          <div class="field">
            <label for="closes-at">Clôture des réponses</label>
            <input
              id="closes-at"
              type="datetime-local"
              bind:value={closesAt}
              required
              aria-invalid={closesError ? 'true' : undefined}
              aria-describedby="closes-hint{closesError ? ' closes-error' : ''}"
            />
            <p id="closes-hint" class="hint">En général, le début du tournoi.</p>
            {#if closesError}<p id="closes-error" class="error">{closesError}</p>{/if}
          </div>
        </div>
        {#if error && !questionError && !pointsError && !closesError}
          <p class="error" role="alert">{(error as Error).message}</p>
        {/if}
        <button type="submit" disabled={busy}>{busy ? 'Ajout…' : 'Ajouter la question'}</button>
      </form>
    {/if}
    <p role="status">{message}</p>
  </section>

  <section class="card" aria-labelledby="list-title">
    <h2 id="list-title">Questions posées ({questions.length})</h2>
    {#if questions.length === 0}
      <p>Aucune question pour le moment.</p>
    {:else}
      <div class="table-wrapper">
        <table>
          <thead>
            <tr>
              <th scope="col">Question</th>
              <th scope="col">Points</th>
              <th scope="col">Clôture</th>
              <th scope="col">État</th>
              <th scope="col">Réussite</th>
            </tr>
          </thead>
          <tbody>
            {#each questions as q (q.id)}
              <tr>
                <td>{q.title}</td>
                <td class="mono">{q.points}</td>
                <td class="mono">{formatDate(q.closesAt)}</td>
                <td>
                  <span class={['tag', { 'tag-danger': q.status === 'cancelled' }]}
                    >{STATUS[q.status]}</span
                  >{#if q.cancelReason}<br /><span class="muted">{q.cancelReason}</span>{/if}
                </td>
                <td>{q.status === 'resolved' ? successText(q.stats) : '—'}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </section>
</AdminOnly>
