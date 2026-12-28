<!--
  Pronostics match par match d'un tournoi, en temps réel : choisir le vainqueur (et le score
  exact) des matchs à venir, voir la répartition du public, ses points et son rang.
  Le verrouillage est vérifié par le serveur (horloge du serveur) ; ici il ne sert qu'à l'affichage.
-->
<script lang="ts">
  import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
  import { api, fieldError } from '#lib/api.ts';
  import { describeMatch } from '#lib/bracket.ts';
  import { db } from '#lib/firebase.ts';
  import {
    crowdText,
    exactScores,
    exactScoreToSend,
    isOpen,
    predictionOutcomeText,
    type Crowd,
    type MyPrediction,
    type Standings,
  } from '#lib/predictions.ts';
  import { session } from '#lib/session.svelte.ts';
  import type { Match } from '#lib/types.ts';

  let {
    tournamentId,
    matches,
    nameOf,
  }: { tournamentId: string; matches: Match[]; nameOf: (id: string | null) => string } = $props();

  let crowds = $state<Record<string, Crowd>>({});
  let mine = $state<Record<string, MyPrediction>>({});
  let standings = $state<Standings | null>(null);
  // Saisie en cours, par match : vainqueur et score exact (« 2-1 » ou '').
  let winners = $state<Record<string, string>>({});
  let scores = $state<Record<string, string>>({});
  let errors = $state<Record<string, unknown>>({});
  let message = $state('');
  let busy = $state(false);
  // Heure affichée rafraîchie chaque minute (le serveur fait foi).
  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 60_000);
    return () => clearInterval(timer);
  });

  $effect(() =>
    onSnapshot(collection(db, 'tournaments', tournamentId, 'crowd'), (snap) => {
      crowds = Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as Crowd]));
    }),
  );
  $effect(() =>
    onSnapshot(doc(db, 'tournaments', tournamentId, 'live', 'standings'), (snap) => {
      standings = (snap.data() as Standings | undefined) ?? null;
    }),
  );
  // Mes pronostics (les règles Firestore n'autorisent que les siens).
  $effect(() => {
    const uid = session.user?.uid;
    if (!uid) {
      mine = {};
      return;
    }
    return onSnapshot(
      query(
        collection(db, 'predictions'),
        where('tournamentId', '==', tournamentId),
        where('userId', '==', uid),
      ),
      (snap) => {
        mine = Object.fromEntries(
          snap.docs
            .filter((d) => d.data().kind === 'match')
            .map((d) => [d.data().matchId, d.data() as MyPrediction]),
        );
      },
    );
  });

  const open = $derived(matches.filter((m) => isOpen(m, now)));
  const done = $derived(matches.filter((m) => mine[m.id] && mine[m.id]!.outcome !== 'pending'));
  const myTotal = $derived(session.user ? standings?.totals?.[session.user.uid] : undefined);
  const myRank = $derived(
    session.user ? standings?.rows.find((r) => r.userId === session.user!.uid)?.rank : undefined,
  );

  async function submit(event: SubmitEvent, match: Match) {
    event.preventDefault();
    busy = true;
    message = '';
    errors[match.id] = null;
    const winnerId = winners[match.id] ?? mine[match.id]?.winnerId;
    const exact = exactScoreToSend(scores[match.id], mine[match.id]?.score);
    const [winner, loser] = exact ? exact.split('-').map(Number) : [];
    try {
      await api(`/tournaments/${tournamentId}/predictions/${match.id}`, {
        method: 'PUT',
        body: { winnerId, score: exact ? { winner, loser } : null },
      });
      message = `Pronostic enregistré : ${nameOf(winnerId ?? null)}${exact ? ` (${exact})` : ''}`;
    } catch (e) {
      errors[match.id] = e;
      message = (e as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<section class="card" id="pronostics" aria-labelledby="predictions-title">
  <h2 id="predictions-title">Pronostics</h2>
  <p class="hint">
    Choisissez le vainqueur de chaque match avant son début. Bon vainqueur : des points, plus un
    bonus pour le score exact ; les points augmentent à chaque tour de l’arbre.
  </p>
  {#if myTotal}
    <dl class="kpis">
      <div>
        <dt class="label">Vos points</dt>
        <dd class="mono">{myTotal.points}</dd>
      </div>
      {#if myRank}
        <div>
          <dt class="label">Rang</dt>
          <dd class="mono">{myRank}<small> / {standings?.players}</small></dd>
        </div>
      {/if}
      <div>
        <dt class="label">Bons pronostics <span class="nowrap">(Pick’em compris)</span></dt>
        <dd class="mono">{myTotal.correct}</dd>
      </div>
    </dl>
  {/if}
  <p role="status" aria-live="polite">{message}</p>

  {#if open.length === 0}
    <p>Aucun match ouvert aux pronostics pour le moment.</p>
  {/if}
  {#each open as match (match.id)}
    {@const current = mine[match.id]}
    {@const choices = exactScores(match)}
    {@const error = errors[match.id]}
    <form class="prediction" onsubmit={(e) => submit(e, match)}>
      <fieldset>
        <legend>{match.roundName} : {describeMatch(match, nameOf)}</legend>
        <p class="muted">Public : {crowdText(crowds[match.id], (id) => nameOf(id))}</p>
        {#if crowds[match.id]?.total}
          <!-- Répartition en barre : redite visuelle du texte ci-dessus. -->
          <div class="crowd" aria-hidden="true">
            <i style:width="{crowds[match.id]!.shares[0]?.percent ?? 0}%"></i>
          </div>
        {/if}
        <div class="picks">
          {#each match.slots as slot (slot.participantId)}
            <label class="choice pick">
              <input
                type="radio"
                name="winner-{match.id}"
                value={slot.participantId}
                checked={(winners[match.id] ?? current?.winnerId) === slot.participantId}
                onchange={() => (winners[match.id] = slot.participantId!)}
                required
              />
              <span>{nameOf(slot.participantId)} <span class="win">gagne</span></span>
            </label>
          {/each}
        </div>
        {#if choices.length}
          <label for="score-{match.id}">Score exact (facultatif, bonus)</label>
          <select
            id="score-{match.id}"
            value={scores[match.id] ??
              (current?.score ? `${current.score.winner}-${current.score.loser}` : '')}
            onchange={(e) => (scores[match.id] = e.currentTarget.value)}
            aria-invalid={fieldError(error, 'score') ? 'true' : undefined}
            aria-describedby={fieldError(error, 'score') ? `score-error-${match.id}` : undefined}
          >
            <option value="">Pas de score exact</option>
            {#each choices as s (s.loser)}
              <option value="{s.winner}-{s.loser}">{s.winner}-{s.loser} pour le vainqueur</option>
            {/each}
          </select>
          {#if fieldError(error, 'score')}
            <p id="score-error-{match.id}" class="error">{fieldError(error, 'score')}</p>
          {/if}
        {/if}
        {#if error && !fieldError(error, 'score')}
          <p class="error" role="alert">{(error as Error).message}</p>
        {/if}
        {#if !session.user}
          <p><a href="/connexion">Connectez-vous</a> pour pronostiquer.</p>
        {:else}
          <button type="submit" disabled={busy}>
            {current ? 'Modifier mon pronostic' : 'Pronostiquer'}<span class="visually-hidden"
              >: {describeMatch(match, nameOf)}</span
            >
          </button>
        {/if}
      </fieldset>
    </form>
  {/each}

  {#if done.length}
    <h3>Mes pronostics joués</h3>
    <ul class="played-list">
      {#each done as match (match.id)}
        <li class="played">
          <span>
            {match.roundName} : {describeMatch(match, nameOf)} — vous aviez choisi
            {nameOf(mine[match.id]!.winnerId)}.
          </span>
          <strong class="outcome {mine[match.id]!.outcome}"
            >{predictionOutcomeText(mine[match.id]!)}</strong
          >
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .kpis {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-8);
    margin: 0 0 var(--space-4);
    padding: var(--space-4) 0;
    border-block: var(--border) solid var(--color-line);
  }
  .kpis dd {
    margin: 0;
    font-size: var(--text-xl);
    font-weight: 600;
    line-height: 1.2;
  }
  .kpis small {
    color: var(--color-text-muted);
    font-size: var(--text-base);
  }
  .nowrap {
    white-space: nowrap;
  }
  .prediction fieldset {
    background: var(--color-bg);
  }
  .prediction legend {
    font: 800 var(--text-lg) / 1.2 var(--font-display);
    text-transform: uppercase;
  }
  .prediction button[type='submit'] {
    margin-top: var(--space-4);
  }
  .crowd {
    display: flex;
    height: 8px;
    margin: calc(-1 * var(--space-2)) 0 var(--space-4);
    background: var(--color-line);
  }
  .crowd i {
    background: var(--color-text);
  }
  /* Choix du vainqueur : de vrais boutons radio, présentés en grandes tuiles */
  .picks {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: var(--space-2);
    margin-bottom: var(--space-4);
  }
  .pick {
    min-height: 56px;
    padding: var(--space-2) var(--space-4);
    border: var(--border) solid var(--color-line-strong);
    background: var(--color-surface);
    font: 800 var(--text-lg) / 1.1 var(--font-display);
    text-transform: uppercase;
    cursor: pointer;
  }
  .pick:hover {
    border-color: var(--color-text);
  }
  /* Ton pronostic : bande sodium, comme sur les cartes de match */
  .pick:has(input:checked) {
    border-color: var(--color-accent);
    box-shadow: inset 6px 0 0 var(--color-accent);
  }
  .win {
    color: var(--color-text-muted);
    font: 600 0.75rem / 1 var(--font-mono);
    letter-spacing: 0.1em;
  }
  .played-list {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .played {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-1) var(--space-4);
    padding: var(--space-3) 0;
    border-bottom: var(--border) solid var(--color-line);
  }
  .outcome {
    font: 600 var(--text-sm) / 1.4 var(--font-mono);
  }
  .outcome.wrong {
    color: var(--color-danger);
  }
  .outcome.void {
    color: var(--color-text-muted);
  }
</style>
