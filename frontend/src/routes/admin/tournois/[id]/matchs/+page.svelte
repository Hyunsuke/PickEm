<!--
  Matchs d'un tournoi (admin) : litiges à trancher, saisie et correction des scores,
  planning (horaire, durée, poste), appel des matchs, forfaits.
-->
<script lang="ts">
  import { page } from '$app/state';
  import { tick } from 'svelte';
  import { doc, onSnapshot } from 'firebase/firestore';
  import { api } from '#lib/api.ts';
  import { describeMatch } from '#lib/bracket.ts';
  import AdminOnly from '#lib/components/AdminOnly.svelte';
  import AdminTournamentNav from '#lib/components/AdminTournamentNav.svelte';
  import GamesEditor from '#lib/components/GamesEditor.svelte';
  import { downloadEvidence, formatSize } from '#lib/evidence.ts';
  import { db } from '#lib/firebase.ts';
  import { LiveTournament } from '#lib/live.svelte.ts';
  import { groupMatches } from '#lib/matches.ts';
  import {
    formatDate,
    fromLocalInput,
    STATUS_LABELS,
    toLocalInput,
    type GameStat,
    type Match,
    type PlayedGame,
  } from '#lib/types.ts';

  const id = $derived(page.params.id!);
  const live = new LiveTournament();
  $effect(() => live.watch(id));

  let stats = $state<GameStat[]>([]);
  $effect(() => {
    const gameId = live.tournament?.gameId;
    if (!gameId) return;
    return onSnapshot(doc(db, 'games', gameId), (snap) => (stats = snap.data()?.stats ?? []));
  });

  const t = $derived(live.tournament);
  const disputes = $derived(live.matches.filter((m) => m.dispute?.status === 'open'));
  const grouped = $derived(
    groupMatches(
      live.phases,
      live.matches.filter((m) => !m.bye && !m.skipped),
    ),
  );
  const formatOf = (match: Match) => live.phases.find((p) => p.id === match.phaseId)?.format;

  let selected = $state<string | null>(null);
  let scores = $state<[string, string]>(['', '']);
  let ranking = $state<string[]>([]);
  let games = $state<PlayedGame[]>([]);
  let schedule = $state({ startAt: '', durationMinutes: '', station: '' });
  let forfeit = $state({ participantId: '', reason: 'forfeit' });
  let decision = $state('');
  let roundStart = $state<Record<string, string>>({});
  let message = $state('');
  let error = $state('');
  let busy = $state(false);

  // Le bouton cliqué est remplacé par le panneau (et inversement) : on déplace le focus nous-mêmes,
  // sinon il retombe en haut de la page pour un lecteur d'écran.
  async function open(match: Match) {
    selected = match.id;
    scores = [String(match.slots[0]?.score ?? ''), String(match.slots[1]?.score ?? '')];
    ranking = match.slots.some((s) => s.placement)
      ? [...match.slots]
          .sort((a, b) => (a.placement ?? 0) - (b.placement ?? 0))
          .map((s) => s.participantId!)
      : [];
    // Manches déjà relevées, sinon celles déclarées par un joueur : l'admin les corrige au besoin.
    games = match.games?.length
      ? match.games
      : (Object.values(match.reports ?? {}).findLast((r) => r.games?.length)?.games ?? []);
    schedule = {
      startAt: toLocalInput(match.startAt),
      durationMinutes: match.durationMinutes ? String(match.durationMinutes) : '',
      station: match.station ?? '',
    };
    forfeit = { participantId: '', reason: 'forfeit' };
    decision = '';
    message = '';
    error = '';
    await tick();
    document
      .querySelector<HTMLElement>(
        `:is(#dispute-${match.id}, #match-${match.id}) :is(input, select, textarea)`,
      )
      ?.focus();
  }

  async function close(match: Match) {
    selected = null;
    await tick();
    document.getElementById(`manage-${match.id}`)?.focus();
  }

  async function run(action: () => Promise<string>) {
    busy = true;
    error = '';
    message = '';
    try {
      message = await action();
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }

  // Pièce jointe d'un litige : servie par l'API (réservée à l'admin et aux joueurs du match).
  const download = (match: Match) =>
    run(async () => {
      const file = match.dispute!.evidenceFile!;
      await downloadEvidence(id, match.id, file.name);
      return `Pièce jointe « ${file.name} » téléchargée.`;
    });

  /** Manches envoyées : pas plus que le score n'en compte (2-1 corrigé en 2-0 : la 3e disparaît). */
  const playedGames = (match: Match) =>
    (match.bestOf ?? 1) > 1 ? games.slice(0, Number(scores[0]) + Number(scores[1])) : games;

  const resultBody = (match: Match) =>
    formatOf(match) === 'ffa'
      ? { ranking, games }
      : { scores: scores.map(Number), games: playedGames(match) };

  const saveResult = (event: SubmitEvent, match: Match) => {
    event.preventDefault();
    const correction = match.status === 'finished';
    if (
      correction &&
      !confirm(
        'Corriger ce résultat ? Les matchs suivants seront recalculés et la correction journalisée.',
      )
    )
      return;
    return run(async () => {
      await api(`/tournaments/${id}/matches/${match.id}/result`, {
        method: 'PUT',
        body: resultBody(match),
      });
      return correction
        ? 'Résultat corrigé : arbre, qualifiés et points recalculés.'
        : 'Résultat enregistré.';
    });
  };

  const resolve = (match: Match, withResult: boolean) =>
    run(async () => {
      await api(`/tournaments/${id}/matches/${match.id}/dispute/resolve`, {
        method: 'POST',
        body: { decision, result: withResult ? resultBody(match) : null },
      });
      return 'Litige tranché.';
    });

  const saveSchedule = (event: SubmitEvent, match: Match) => {
    event.preventDefault();
    return run(async () => {
      await api(`/tournaments/${id}/matches/${match.id}`, {
        method: 'PATCH',
        body: {
          startAt: fromLocalInput(schedule.startAt),
          durationMinutes: schedule.durationMinutes ? Number(schedule.durationMinutes) : null,
          station: schedule.station.trim() || null,
        },
      });
      return 'Planning enregistré, participants notifiés.';
    });
  };

  const call = (match: Match) =>
    run(async () => {
      await api(`/tournaments/${id}/matches/${match.id}/call`, { method: 'POST' });
      return 'Match appelé : participants notifiés.';
    });

  const saveForfeit = (event: SubmitEvent, match: Match) => {
    event.preventDefault();
    return run(async () => {
      await api(`/tournaments/${id}/matches/${match.id}/forfeit`, {
        method: 'POST',
        body: forfeit,
      });
      return 'Forfait enregistré.';
    });
  };

  const scheduleRound = (event: SubmitEvent, phaseId: string, round: number) => {
    event.preventDefault();
    return run(async () => {
      const r = await api<{ updated: number }>(
        `/tournaments/${id}/matches/rounds/${phaseId}/${round}`,
        {
          method: 'PATCH',
          body: { startAt: fromLocalInput(roundStart[`${phaseId}/${round}`] ?? '') },
        },
      );
      return `Horaire appliqué à ${r.updated} match(s).`;
    });
  };

  const playable = (match: Match) => match.slots.every((s) => s.participantId);
</script>

<svelte:head>
  <title>Matchs – {t?.name ?? 'Tournoi'} – NOSTRA</title>
</svelte:head>

{#snippet resultFields(match: Match)}
  {#if formatOf(match) === 'ffa'}
    {#each match.slots as _, place (place)}
      <div class="field">
        <label for="rank-{place}">{place + 1}<sup>e</sup> place</label>
        <select id="rank-{place}" bind:value={ranking[place]} required>
          <option value="">— Choisir —</option>
          {#each match.slots as slot (slot.participantId)}
            <option value={slot.participantId}>{live.nameOf(slot.participantId)}</option>
          {/each}
        </select>
      </div>
    {/each}
  {:else}
    <div class="row">
      {#each match.slots as slot, i (i)}
        <div class="field">
          <label for="score-{i}">Manches gagnées par {live.nameOf(slot.participantId)}</label>
          <input id="score-{i}" type="number" min="0" required bind:value={scores[i]} />
        </div>
      {/each}
    </div>
  {/if}
  <GamesEditor {match} {stats} nameOf={live.nameOf} bind:games />
{/snippet}

<AdminOnly>
  {#if !t}
    <p role="status">Chargement…</p>
  {:else}
    <AdminTournamentNav tournament={t} title="Matchs et litiges" />
    <p role="status" aria-live="polite">{message}</p>
    {#if error}<p class="error" role="alert">{error}</p>{/if}

    {#if disputes.length}
      <section class="card" aria-labelledby="disputes-title">
        <h2 id="disputes-title">Litiges à trancher ({disputes.length})</h2>
        {#each disputes as match (match.id)}
          <article class="dispute" id="dispute-{match.id}">
            <h3>{match.roundName} : {describeMatch(match, live.nameOf)}</h3>
            <p><strong>Motif :</strong> {match.dispute!.reason}</p>
            {#if match.dispute!.evidenceUrl}
              <p>
                <a href={match.dispute!.evidenceUrl} target="_blank" rel="noopener noreferrer"
                  >Voir la preuve (nouvel onglet)</a
                >
              </p>
            {/if}
            {#if match.dispute!.evidenceFile}
              {@const file = match.dispute!.evidenceFile}
              <p>
                <button type="button" class="secondary" onclick={() => download(match)}>
                  Télécharger la pièce jointe
                </button>
                ({file.name}, {formatSize(file.size)})
              </p>
            {/if}
            {#if match.reports && Object.keys(match.reports).length}
              <p><strong>Déclarations :</strong></p>
              <ul>
                {#each Object.entries(match.reports) as [participantId, report] (participantId)}
                  <li>
                    {live.nameOf(participantId)} :
                    {report.scores
                      ? report.scores.join(' – ')
                      : report.ranking?.map(live.nameOf).join(' > ')}
                  </li>
                {/each}
              </ul>
            {/if}
            {#if selected === match.id}
              <form
                onsubmit={(e) => {
                  e.preventDefault();
                  resolve(match, true);
                }}
              >
                <div class="field">
                  <label for="decision">Décision (envoyée aux participants)</label>
                  <textarea id="decision" rows="2" bind:value={decision} required></textarea>
                </div>
                {@render resultFields(match)}
                <div class="actions">
                  <button type="submit" disabled={busy}>Trancher avec ce score</button>
                  <button
                    type="button"
                    class="secondary"
                    disabled={busy || match.status !== 'finished'}
                    onclick={() => resolve(match, false)}
                  >
                    Maintenir le résultat actuel
                  </button>
                </div>
              </form>
            {:else}
              <button type="button" onclick={() => open(match)}>Trancher ce litige</button>
            {/if}
          </article>
        {/each}
      </section>
    {/if}

    {#each grouped as { phase, pools } (phase.id)}
      <section class="card" aria-labelledby="phase-{phase.id}">
        <h2 id="phase-{phase.id}">{phase.name}</h2>
        {#each pools as { pool, rounds } (pool)}
          {#if pools.length > 1}<h3>Poule {pool}</h3>{/if}
          {#each rounds as round (round.round)}
            <div class="round-head">
              <svelte:element this={pools.length > 1 ? 'h4' : 'h3'}>{round.name}</svelte:element>
              <form class="inline-form" onsubmit={(e) => scheduleRound(e, phase.id, round.round)}>
                <label for="round-{phase.id}-{pool}-{round.round}" class="visually-hidden"
                  >Horaire de {round.name}</label
                >
                <input
                  id="round-{phase.id}-{pool}-{round.round}"
                  type="datetime-local"
                  bind:value={roundStart[`${phase.id}/${round.round}`]}
                />
                <button type="submit" class="secondary btn-sm" disabled={busy}
                  >Planifier tout le tour</button
                >
              </form>
            </div>
            <ul class="items">
              {#each round.matches as match (match.id)}
                <li id="match-{match.id}">
                  <div>
                    <div>{describeMatch(match, live.nameOf)}</div>
                    <div class="tags">
                      {#if match.status === 'ongoing'}<span class="live">En cours</span>
                      {:else}<span class="tag">{STATUS_LABELS[match.status]}</span>{/if}
                      {#if match.dispute?.status === 'open'}<span class="tag tag-danger"
                          >Litige</span
                        >{/if}
                      {#if match.startAt}<time
                          class="muted"
                          datetime={match.startAt.toDate().toISOString()}
                          >{formatDate(match.startAt)}</time
                        >{/if}
                      {#if match.station}<span class="muted">{match.station}</span>{/if}
                    </div>
                  </div>
                  {#if selected === match.id && match.dispute?.status !== 'open'}
                    <div class="panel">
                      {#if playable(match)}
                        <form onsubmit={(e) => saveResult(e, match)}>
                          <fieldset>
                            <legend
                              >{match.status === 'finished'
                                ? 'Corriger le résultat'
                                : 'Saisir le résultat'} (BO{match.bestOf ?? 1})</legend
                            >
                            {@render resultFields(match)}
                            <button type="submit" disabled={busy}>Enregistrer le résultat</button>
                          </fieldset>
                        </form>
                      {/if}
                      <form onsubmit={(e) => saveSchedule(e, match)}>
                        <fieldset>
                          <legend>Planning</legend>
                          <div class="row">
                            <div class="field">
                              <label for="when">Date et heure</label>
                              <input
                                id="when"
                                type="datetime-local"
                                bind:value={schedule.startAt}
                              />
                            </div>
                            <div class="field">
                              <label for="duration">Durée estimée (minutes)</label>
                              <input
                                id="duration"
                                type="number"
                                min="1"
                                bind:value={schedule.durationMinutes}
                              />
                            </div>
                            <div class="field">
                              <label for="station">Poste, table ou terrain</label>
                              <input id="station" bind:value={schedule.station} />
                            </div>
                          </div>
                          <button type="submit" class="secondary" disabled={busy}
                            >Enregistrer le planning</button
                          >
                        </fieldset>
                      </form>
                      {#if playable(match) && match.status !== 'finished'}
                        <form onsubmit={(e) => saveForfeit(e, match)}>
                          <fieldset>
                            <legend>Forfait, disqualification ou retard</legend>
                            <div class="row">
                              <div class="field">
                                <label for="loser">Participant concerné</label>
                                <select id="loser" bind:value={forfeit.participantId} required>
                                  <option value="">— Choisir —</option>
                                  {#each match.slots as slot (slot.participantId)}
                                    <option value={slot.participantId}
                                      >{live.nameOf(slot.participantId)}</option
                                    >
                                  {/each}
                                </select>
                              </div>
                              <div class="field">
                                <label for="reason">Motif</label>
                                <select id="reason" bind:value={forfeit.reason}>
                                  <option value="forfeit">Forfait</option>
                                  <option value="late">Retard</option>
                                  <option value="disqualification"
                                    >Disqualification (tous ses matchs)</option
                                  >
                                </select>
                              </div>
                            </div>
                            <button type="submit" class="secondary" disabled={busy}
                              >Valider le forfait</button
                            >
                          </fieldset>
                        </form>
                      {/if}
                      <button type="button" class="secondary" onclick={() => close(match)}
                        >Fermer</button
                      >
                    </div>
                  {:else}
                    <div class="actions">
                      <button
                        type="button"
                        class="secondary btn-sm"
                        id="manage-{match.id}"
                        onclick={() => open(match)}
                      >
                        Gérer<span class="visually-hidden">
                          le match {describeMatch(match, live.nameOf)}</span
                        >
                      </button>
                      {#if match.status === 'upcoming' && playable(match)}
                        <button
                          type="button"
                          class="btn-sm"
                          disabled={busy}
                          onclick={() => call(match)}
                        >
                          Appeler<span class="visually-hidden">
                            le match {describeMatch(match, live.nameOf)}</span
                          >
                        </button>
                      {/if}
                    </div>
                  {/if}
                </li>
              {/each}
            </ul>
          {/each}
        {/each}
      </section>
    {:else}
      <p class="card">Tournoi pas encore lancé : aucun match.</p>
    {/each}
  {/if}
</AdminOnly>

<style>
  /* Tour : son nom à gauche, son horaire à droite */
  .round-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
    margin: var(--space-6) 0 var(--space-3);
  }
  .round-head :is(h3, h4) {
    margin: 0;
  }
  .panel {
    flex: 1 0 100%;
  }
  .panel form {
    margin-bottom: var(--space-3);
  }
  .tags {
    margin-top: var(--space-1);
  }
  .dispute {
    padding-left: var(--space-4);
    border-left: 6px solid var(--color-danger);
  }
  .dispute + .dispute {
    margin-top: var(--space-6);
  }
</style>
