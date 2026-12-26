<!--
  Pick'em d'un tournoi, en temps réel : répondre avant la clôture, voir sa réponse,
  puis la bonne réponse, ses points et le taux de réussite une fois la question résolue.
  La clôture est vérifiée par le serveur (horloge du serveur) ; ici, elle ne sert qu'à l'affichage.
-->
<script lang="ts">
  import { collection, onSnapshot, query, where } from 'firebase/firestore';
  import { api, fieldError } from '#lib/api.ts';
  import { db } from '#lib/firebase.ts';
  import {
    answerText,
    outcomeText,
    successText,
    type Answer,
    type MyAnswer,
    type Question,
  } from '#lib/pickems.ts';
  import { session } from '#lib/session.svelte.ts';
  import { formatDate, type Participant } from '#lib/types.ts';

  let {
    tournamentId,
    participants,
    nameOf,
  }: {
    tournamentId: string;
    participants: Participant[];
    nameOf: (id: string) => string;
  } = $props();

  let questions = $state<Question[]>([]);
  let mine = $state<Record<string, MyAnswer>>({});
  // Réponse en cours de saisie, par question.
  let drafts = $state<Record<string, Answer>>({});
  let errors = $state<Record<string, unknown>>({});
  let message = $state('');
  let busy = $state(false);

  $effect(() =>
    onSnapshot(collection(db, 'tournaments', tournamentId, 'pickems'), (snap) => {
      questions = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as Question)
        .sort((a, b) => a.closesAt.toMillis() - b.closesAt.toMillis());
    }),
  );

  // Mes réponses (les règles Firestore n'autorisent que les siennes).
  $effect(() => {
    const uid = session.user?.uid;
    if (!uid) {
      mine = {};
      return;
    }
    return onSnapshot(
      query(
        collection(db, 'pickemAnswers'),
        where('tournamentId', '==', tournamentId),
        where('userId', '==', uid),
      ),
      (snap) => {
        mine = Object.fromEntries(
          snap.docs.map((d) => [d.data().questionId, d.data() as MyAnswer]),
        );
      },
    );
  });

  const active = $derived(
    participants
      .filter((p) => !p.status || !['withdrawn', 'rejected', 'absent'].includes(p.status))
      .sort((a, b) => a.name.localeCompare(b.name)),
  );
  const isOpen = (q: Question) => q.status === 'open' && q.closesAt.toMillis() > Date.now();
  const draftOf = (q: Question) => drafts[q.id] ?? mine[q.id]?.answer;

  function toggle(q: Question, id: string, checked: boolean) {
    const current = (draftOf(q) as string[] | undefined) ?? [];
    drafts[q.id] = checked ? [...current, id] : current.filter((x) => x !== id);
  }

  async function submit(event: SubmitEvent, q: Question) {
    event.preventDefault();
    busy = true;
    message = '';
    errors[q.id] = null;
    try {
      await api(`/tournaments/${tournamentId}/pickems/${q.id}/answer`, {
        method: 'PUT',
        body: { answer: draftOf(q) ?? null },
      });
      message = `Réponse enregistrée : « ${q.title} »`;
    } catch (e) {
      errors[q.id] = e;
      // Erreur générale (question close…) : le message est aussi rangé sous le champ.
      if (!fieldError(e, 'answer')) message = (e as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<section class="card" id="pickem" aria-labelledby="pickem-title">
  <h2 id="pickem-title">Pick'em</h2>
  <p class="hint">
    Des questions sur tout le tournoi. Répondez avant la clôture : les points s’ajoutent à vos
    pronostics.
  </p>
  <p role="status" aria-live="polite">{message}</p>
  {#if questions.length === 0}<p>Aucune question pour le moment.</p>{/if}

  {#each questions as q (q.id)}
    {@const answer = mine[q.id]}
    {@const error = fieldError(errors[q.id], 'answer')}
    <article class="question">
      <h3>{q.title}</h3>
      <p class="muted">
        {q.category} · {q.points} points ·
        {isOpen(q) ? `clôture le ${formatDate(q.closesAt)}` : 'réponses closes'}
      </p>

      {#if q.status === 'cancelled'}
        <p class="notice">Question annulée : {q.cancelReason}.</p>
      {:else if q.status === 'resolved' && q.correctAnswer !== null}
        <p>
          <strong>Bonne réponse :</strong>
          {answerText(q, q.correctAnswer, nameOf)} · {successText(q.stats)}
        </p>
      {/if}

      {#if answer}
        <p>
          Votre réponse : {answerText(q, answer.answer, nameOf)}
          {#if q.status !== 'open'}— <strong>{outcomeText(answer, q)}</strong>{/if}
        </p>
      {/if}

      {#if isOpen(q)}
        {#if !session.user}
          <p><a href="/connexion">Connectez-vous</a> pour répondre.</p>
        {:else}
          <form onsubmit={(e) => submit(e, q)}>
            {#if q.answerType === 'participants'}
              <fieldset aria-describedby="hint-{q.id}{error ? ` error-${q.id}` : ''}">
                <legend>Votre top {q.size}<span class="visually-hidden"> : {q.title}</span></legend>
                <p id="hint-{q.id}" class="hint">Cochez exactement {q.size} participants.</p>
                {#each active as p (p.id)}
                  <label class="choice">
                    <input
                      type="checkbox"
                      checked={((draftOf(q) as string[] | undefined) ?? []).includes(p.id)}
                      onchange={(e) => toggle(q, p.id, e.currentTarget.checked)}
                    />
                    {p.name}
                  </label>
                {/each}
              </fieldset>
            {:else if q.answerType === 'boolean'}
              <fieldset aria-describedby={error ? `error-${q.id}` : undefined}>
                <legend>Votre réponse<span class="visually-hidden"> : {q.title}</span></legend>
                {#each [true, false] as value (value)}
                  <label class="choice">
                    <input
                      type="radio"
                      name="answer-{q.id}"
                      checked={draftOf(q) === value}
                      onchange={() => (drafts[q.id] = value)}
                    />
                    {value ? 'Oui' : 'Non'}
                  </label>
                {/each}
              </fieldset>
            {:else}
              <div class="field">
                <label for="answer-{q.id}"
                  >Votre réponse<span class="visually-hidden"> : {q.title}</span></label
                >
                {#if q.answerType === 'number'}
                  <input
                    id="answer-{q.id}"
                    type="number"
                    min="0"
                    step="1"
                    value={draftOf(q) ?? ''}
                    oninput={(e) => (drafts[q.id] = e.currentTarget.valueAsNumber)}
                    aria-invalid={error ? 'true' : undefined}
                    aria-describedby={error ? `error-${q.id}` : undefined}
                  />
                {:else if q.answerType === 'choice' && q.open}
                  <!-- Réponse libre : les valeurs déjà vues sont proposées en suggestions. -->
                  <p id="hint-{q.id}" class="hint">
                    Tapez un nom ; suggestions : valeurs déjà vues dans le tournoi.
                  </p>
                  <input
                    id="answer-{q.id}"
                    list="choices-{q.id}"
                    maxlength="60"
                    value={draftOf(q) ?? ''}
                    oninput={(e) => (drafts[q.id] = e.currentTarget.value)}
                    aria-invalid={error ? 'true' : undefined}
                    aria-describedby="hint-{q.id}{error ? ` error-${q.id}` : ''}"
                  />
                  <datalist id="choices-{q.id}">
                    {#each q.choices as choice (choice)}<option value={choice}></option>{/each}
                  </datalist>
                {:else}
                  <select
                    id="answer-{q.id}"
                    value={draftOf(q) ?? ''}
                    onchange={(e) => (drafts[q.id] = e.currentTarget.value)}
                    aria-invalid={error ? 'true' : undefined}
                    aria-describedby={error ? `error-${q.id}` : undefined}
                  >
                    <option value="" disabled>Choisir…</option>
                    {#if q.answerType === 'choice'}
                      {#each q.choices as choice (choice)}
                        <option value={choice}>{choice}</option>
                      {/each}
                    {:else}
                      {#each active as p (p.id)}
                        <option value={p.id}>{p.name}</option>
                      {/each}
                    {/if}
                  </select>
                {/if}
              </div>
            {/if}
            {#if error}<p id="error-{q.id}" class="error">{error}</p>{/if}
            <button type="submit" disabled={busy}>
              {answer ? 'Modifier ma réponse' : 'Valider ma réponse'}<span class="visually-hidden">
                : {q.title}</span
              >
            </button>
          </form>
        {/if}
      {/if}
    </article>
  {/each}
</section>

<style>
  .question + .question {
    margin-top: var(--space-6);
    padding-top: var(--space-6);
    border-top: var(--border) solid var(--color-line);
  }
  .question h3 {
    margin-bottom: var(--space-1);
  }
  /* Top N : les participants en colonnes */
  .question fieldset {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
    column-gap: var(--space-4);
  }
  .question fieldset > :is(legend, .hint) {
    grid-column: 1 / -1;
  }
</style>
