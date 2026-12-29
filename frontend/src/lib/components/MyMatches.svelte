<!--
  Matchs du joueur connecté : déclarer le score (double confirmation), ouvrir un litige.
-->
<script lang="ts">
  import { api } from '#lib/api.ts';
  import {
    downloadEvidence,
    EVIDENCE_ACCEPT,
    evidenceError,
    formatSize,
    readEvidence,
  } from '#lib/evidence.ts';
  import { describeMatch, matchesOf } from '#lib/bracket.ts';
  import GamesEditor from '#lib/components/GamesEditor.svelte';
  import { session } from '#lib/session.svelte.ts';
  import {
    formatDate,
    type GameStat,
    type Match,
    type Participant,
    type Phase,
    type PlayedGame,
  } from '#lib/types.ts';

  let {
    tournamentId,
    participants,
    phases,
    matches,
    stats,
    nameOf,
  }: {
    tournamentId: string;
    participants: Participant[];
    phases: Phase[];
    matches: Match[];
    stats: GameStat[];
    nameOf: (id: string | null) => string;
  } = $props();

  const mine = $derived(
    participants.find(
      (p) => session.user && p.memberIds?.includes(session.user.uid) && p.status !== 'withdrawn',
    ),
  );
  const canReport = $derived(!!mine && (!mine.captainId || mine.captainId === session.user?.uid));
  const myMatches = $derived(
    mine
      ? matchesOf(matches, mine.id).sort(
          (a, b) => Number(a.status === 'finished') - Number(b.status === 'finished'),
        )
      : [],
  );
  const formatOf = (match: Match) => phases.find((p) => p.id === match.phaseId)?.format;

  let scores = $state<Record<string, [string, string]>>({});
  let rankings = $state<Record<string, string[]>>({});
  let details = $state<Record<string, PlayedGame[]>>({});
  let disputeFor = $state<string | null>(null);
  let reason = $state('');
  let evidenceUrl = $state('');
  let evidenceFile = $state<File | null>(null);
  let fileError = $state('');
  let message = $state('');
  let error = $state('');
  let busy = $state(false);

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

  const report = (event: SubmitEvent, match: Match) => {
    event.preventDefault();
    const ffa = formatOf(match) === 'ffa';
    const games = details[match.id] ?? [];
    const body = ffa
      ? { ranking: rankings[match.id] ?? [], games }
      : { scores: (scores[match.id] ?? ['', '']).map(Number), games };
    return run(async () => {
      const res = await api<{ status: string }>(
        `/tournaments/${tournamentId}/matches/${match.id}/report`,
        { method: 'POST', body },
      );
      return {
        confirmed: 'Score confirmé par les deux camps : résultat enregistré.',
        waiting_confirmation:
          'Score envoyé. Il sera validé quand votre adversaire aura déclaré le même.',
        disputed:
          'Les scores déclarés ne correspondent pas : un litige est ouvert, un admin va trancher.',
      }[res.status]!;
    });
  };

  // Pièce jointe choisie : vérifiée tout de suite (format, taille) pour corriger avant d'envoyer.
  function chooseFile(event: Event) {
    const file = (event.currentTarget as HTMLInputElement).files?.[0] ?? null;
    evidenceFile = file;
    fileError = file ? evidenceError(file) : '';
  }

  // Ouvre ou ferme le formulaire de litige. Le fichier choisi n'est pas affiché par un champ
  // neuf : on l'oublie, pour ne jamais l'envoyer avec le litige d'un autre match.
  function showDispute(matchId: string | null) {
    disputeFor = matchId;
    evidenceFile = null;
    fileError = '';
  }

  const openDispute = (event: SubmitEvent, match: Match) => {
    event.preventDefault();
    if (fileError) {
      document.getElementById(`evidence-file-${match.id}`)?.focus();
      return;
    }
    return run(async () => {
      await api(`/tournaments/${tournamentId}/matches/${match.id}/dispute`, {
        method: 'POST',
        body: {
          reason,
          evidenceUrl: evidenceUrl || null,
          evidenceFile: evidenceFile ? await readEvidence(evidenceFile) : null,
        },
      });
      showDispute(null);
      reason = '';
      evidenceUrl = '';
      return 'Litige ouvert : l’organisateur a été prévenu.';
    });
  };

  const playable = (match: Match) =>
    match.status !== 'finished' && match.slots.every((s) => s.participantId);
</script>

{#if mine && myMatches.length > 0}
  <section class="card" aria-labelledby="my-matches-title">
    <h2 id="my-matches-title">Mes matchs</h2>
    <p role="status">{message}</p>
    {#if error}<p class="error" role="alert">{error}</p>{/if}

    <ul class="my-matches">
      {#each myMatches as match (match.id)}
        {@const reported = mine && match.reports?.[mine.id]}
        <li>
          <h3>{match.roundName}</h3>
          <p>
            {describeMatch(match, nameOf)}
            {#if match.startAt && match.status !== 'finished'}
              <br /><span class="muted"
                >Prévu : {formatDate(match.startAt)}{match.station
                  ? ` — ${match.station}`
                  : ''}</span
              >
            {/if}
          </p>

          {#if match.dispute?.status === 'open'}
            <p class="notice">Litige en cours : {match.dispute.reason}</p>
            {#if match.dispute.evidenceFile}
              {@const file = match.dispute.evidenceFile}
              <p>
                <button
                  type="button"
                  class="secondary"
                  onclick={() =>
                    run(async () => {
                      await downloadEvidence(tournamentId, match.id, file.name);
                      return `Pièce jointe « ${file.name} » téléchargée.`;
                    })}
                >
                  Télécharger la pièce jointe<span class="visually-hidden">
                    : {match.roundName}</span
                  >
                </button>
                ({file.name}, {formatSize(file.size)})
              </p>
            {/if}
          {:else if match.dispute?.decision}
            <p class="muted">Litige tranché : {match.dispute.decision}</p>
          {/if}

          {#if canReport && playable(match) && match.dispute?.status !== 'open'}
            {#if reported}
              <p class="muted">
                Vous avez déclaré ce score : en attente de confirmation de l’adversaire.
              </p>
            {/if}
            <form onsubmit={(e) => report(e, match)}>
              <fieldset>
                <legend
                  >Déclarer le score {match.bestOf && match.bestOf > 1
                    ? `(BO${match.bestOf}, en manches gagnées)`
                    : ''}</legend
                >
                {#if formatOf(match) === 'ffa'}
                  {#each match.slots as _, place (place)}
                    <div class="field">
                      <label for="rank-{match.id}-{place}">{place + 1}<sup>e</sup> place</label>
                      <select
                        id="rank-{match.id}-{place}"
                        required
                        bind:value={
                          () => rankings[match.id]?.[place] ?? '',
                          (v) => ((rankings[match.id] ??= [])[place] = v)
                        }
                      >
                        <option value="">— Choisir —</option>
                        {#each match.slots as slot (slot.participantId)}
                          <option value={slot.participantId}>{nameOf(slot.participantId)}</option>
                        {/each}
                      </select>
                    </div>
                  {/each}
                {:else}
                  <div class="scores">
                    {#each match.slots as slot, i (i)}
                      <div class="field">
                        <label for="score-{match.id}-{i}">{nameOf(slot.participantId)}</label>
                        <input
                          id="score-{match.id}-{i}"
                          type="number"
                          min="0"
                          inputmode="numeric"
                          required
                          bind:value={
                            () => scores[match.id]?.[i] ?? '',
                            (v) => ((scores[match.id] ??= ['', ''])[i] = String(v ?? ''))
                          }
                        />
                      </div>
                    {/each}
                  </div>
                {/if}
                <GamesEditor
                  {match}
                  {stats}
                  {nameOf}
                  bind:games={() => details[match.id] ?? [], (v) => (details[match.id] = v)}
                />
                <button type="submit" disabled={busy}>Envoyer le score</button>
              </fieldset>
            </form>
          {/if}

          {#if match.dispute?.status !== 'open' && match.slots.every((s) => s.participantId)}
            {#if disputeFor === match.id}
              <form onsubmit={(e) => openDispute(e, match)}>
                <div class="field">
                  <label for="reason-{match.id}">Que s’est-il passé ?</label>
                  <textarea
                    id="reason-{match.id}"
                    bind:value={reason}
                    required
                    minlength="10"
                    rows="3"></textarea>
                </div>
                <div class="field">
                  <label for="evidence-{match.id}"
                    >Lien vers une preuve (capture, vidéo) — facultatif</label
                  >
                  <p id="evidence-hint-{match.id}" class="hint">
                    Ex. https://imgur.com/… ou un lien de partage de fichier.
                  </p>
                  <input
                    id="evidence-{match.id}"
                    type="url"
                    bind:value={evidenceUrl}
                    aria-describedby="evidence-hint-{match.id}"
                  />
                </div>
                <div class="field">
                  <label for="evidence-file-{match.id}"
                    >Pièce jointe (capture, photo, PDF) — facultatif</label
                  >
                  <p id="evidence-file-hint-{match.id}" class="hint">
                    Image PNG, JPEG ou WebP, ou PDF, 500 Ko maximum.
                  </p>
                  <input
                    id="evidence-file-{match.id}"
                    type="file"
                    accept={EVIDENCE_ACCEPT}
                    onchange={chooseFile}
                    aria-invalid={fileError ? 'true' : undefined}
                    aria-describedby="evidence-file-hint-{match.id}{fileError
                      ? ` evidence-file-error-${match.id}`
                      : ''}"
                  />
                  {#if fileError}
                    <p id="evidence-file-error-{match.id}" class="error" role="alert">
                      {fileError}
                    </p>
                  {/if}
                </div>
                <button type="submit" disabled={busy}>Ouvrir le litige</button>
                <button type="button" class="secondary" onclick={() => showDispute(null)}
                  >Annuler</button
                >
              </form>
            {:else}
              <button type="button" class="secondary" onclick={() => showDispute(match.id)}>
                Contester ce match<span class="visually-hidden"> : {match.roundName}</span>
              </button>
            {/if}
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .my-matches {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .my-matches > li + li {
    border-top: var(--border) solid var(--color-line);
    margin-top: var(--space-6);
    padding-top: var(--space-6);
  }
  .my-matches h3 {
    margin: 0 0 var(--space-1);
  }
  .scores {
    display: flex;
    gap: var(--space-4);
    flex-wrap: wrap;
  }
  .scores .field {
    flex: 1;
    min-width: 8rem;
  }
</style>
