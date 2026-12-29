<!--
  Page publique d'un tournoi (interne ou importé), mise à jour en temps réel :
  infos, inscription, mes matchs, arbres (vue graphique + vue liste), classements,
  planning, participants.
-->
<script lang="ts">
  import { page } from '$app/state';
  import { doc, onSnapshot } from 'firebase/firestore';
  import { db } from '#lib/firebase.ts';
  import { isElimination } from '#lib/bracket.ts';
  import Bracket from '#lib/components/Bracket.svelte';
  import FullBracketSection from '#lib/components/FullBracketSection.svelte';
  import MatchList from '#lib/components/MatchList.svelte';
  import MyMatches from '#lib/components/MyMatches.svelte';
  import MyRegistration from '#lib/components/MyRegistration.svelte';
  import PickemSection from '#lib/components/PickemSection.svelte';
  import PredictionSection from '#lib/components/PredictionSection.svelte';
  import { session } from '#lib/session.svelte.ts';
  import SourceInfo from '#lib/components/SourceInfo.svelte';
  import StandingsTable from '#lib/components/StandingsTable.svelte';
  import { LiveTournament } from '#lib/live.svelte.ts';
  import {
    FORMAT_LABELS,
    formatDate,
    LOCATION_LABELS,
    PARTICIPANT_STATUS_LABELS,
    SOURCE_LABELS,
    STATUS_LABELS,
    type GameStat,
  } from '#lib/types.ts';

  const live = new LiveTournament();
  $effect(() => live.watch(page.params.id!));

  const t = $derived(live.tournament);

  // Statistiques du jeu (pour déclarer le détail des manches).
  let stats = $state<GameStat[]>([]);
  $effect(() => {
    const gameId = live.tournament?.gameId;
    if (!gameId) return;
    return onSnapshot(doc(db, 'games', gameId), (snap) => (stats = snap.data()?.stats ?? []));
  });
  const internal = $derived(!!t && !t.readOnly);
  const shown = $derived(
    live.participants
      .filter((p) => !p.status || !['withdrawn', 'rejected'].includes(p.status))
      .sort((a, b) => (a.seed ?? 999) - (b.seed ?? 999) || a.name.localeCompare(b.name)),
  );
  const standings = $derived(
    live.participants
      .filter((p) => p.placement != null)
      .sort((a, b) => a.placement! - b.placement!),
  );
  const schedule = $derived(
    live.matches
      .filter((m) => m.status !== 'finished' && m.startAt)
      .sort((a, b) => a.startAt!.toMillis() - b.startAt!.toMillis()),
  );

  // Vue de chaque arbre : graphique ou liste (la liste est l'alternative accessible).
  let views = $state<Record<string, 'graphic' | 'list'>>({});
  const viewOf = (phaseId: string) => views[phaseId] ?? 'graphic';
</script>

<svelte:head>
  <title>{t?.name ?? 'Tournoi'} – NOSTRA</title>
</svelte:head>

{#if live.notFound}
  <h1>Tournoi introuvable</h1>
  <p>Ce tournoi n’existe pas ou a été supprimé. <a href="/tournois">Voir tous les tournois</a></p>
{:else if !t}
  <p role="status">Chargement du tournoi…</p>
{:else}
  <p class="tags">
    {#if t.status === 'ongoing'}
      <span class="live">En direct</span>
    {:else}
      <span class="tag">{STATUS_LABELS[t.status]}</span>
    {/if}
    <span class="tag">{t.game}</span>
    <span class="tag">{t.readOnly ? (SOURCE_LABELS[t.source] ?? t.source) : 'Interne'}</span>
  </p>
  <h1>{t.name}</h1>
  <p class="label dates">
    Début : <span class="mono">{formatDate(t.startAt)}</span>
    {#if t.endAt}· fin : <span class="mono">{formatDate(t.endAt)}</span>{/if}
  </p>

  <nav aria-label="Sections de la page" class="sections-nav">
    <ul class="sections">
      <li><a href="#infos">Infos</a></li>
      {#if live.matches.length}<li><a href="#matchs">Arbres et matchs</a></li>{/if}
      {#if schedule.length}<li><a href="#planning">Planning</a></li>{/if}
      <li><a href="#participants">Participants ({shown.length})</a></li>
      <li><a href="#pronostics">Pronostics</a></li>
      <li><a href="#pickem">Pick'em</a></li>
      {#if session.role === 'admin'}
        <li><a href="/admin/pickem/{t.id}">Gérer les Pick'em</a></li>
        <li><a href="/admin/pronostics/{t.id}">Régler les pronostics</a></li>
      {/if}
    </ul>
    <a class="btn btn-sm" href="/dashboard/{t.id}">Dashboard en direct</a>
  </nav>

  <SourceInfo tournament={t} />

  <PredictionSection tournamentId={t.id} matches={live.matches} nameOf={live.nameOf} />

  <FullBracketSection
    tournament={t}
    phases={live.sortedPhases}
    matches={live.matches}
    nameOf={live.nameOf}
  />

  <PickemSection tournamentId={t.id} participants={live.participants} nameOf={live.nameOf} />

  {#if standings.length}
    <section class="card" aria-labelledby="final-title">
      <h2 id="final-title">Classement final</h2>
      <ol class="podium">
        {#each standings.slice(0, 8) as participant (participant.id)}
          <li value={participant.placement}>
            <span class="mono place">{participant.placement}</span>
            {participant.name}
          </li>
        {/each}
      </ol>
    </section>
  {/if}

  {#if internal}
    <section class="card" id="infos" aria-labelledby="infos-title">
      <h2 id="infos-title">Infos</h2>
      <dl class="infos">
        {#if t.location}
          <dt>Lieu</dt>
          <dd>
            {LOCATION_LABELS[t.location.mode]}{t.location.address ? ` — ${t.location.address}` : ''}
          </dd>
        {/if}
        <dt>Participants</dt>
        <dd>
          {t.participantType === 'team'
            ? `Équipes de ${t.teamSize?.min} titulaires, jusqu’à ${t.teamSize?.max} membres`
            : 'En solo'}
          · {t.registration?.maxParticipants} places
          {#if t.registration?.mode === 'approval'}· inscription validée par l’organisateur{/if}
        </dd>
        {#if t.registration?.closesAt}
          <dt>Fin des inscriptions</dt>
          <dd>{formatDate(t.registration.closesAt)}</dd>
        {/if}
        {#if t.checkIn}
          <dt>Check-in</dt>
          <dd>du {formatDate(t.checkIn.opensAt)} au {formatDate(t.checkIn.closesAt)}</dd>
        {/if}
        <dt>Format</dt>
        <dd>
          {live.sortedPhases
            .map(
              (p) =>
                `${p.name} (${FORMAT_LABELS[p.format] ?? p.format}${p.settings ? `, BO${p.settings.bestOf}` : ''})`,
            )
            .join(' → ') || 'À venir'}
        </dd>
      </dl>
      {#if t.description}
        <h3>Description</h3>
        <p class="pre">{t.description}</p>
      {/if}
      {#if t.rules}
        <details>
          <summary>Règlement</summary>
          <p class="pre">{t.rules}</p>
        </details>
      {/if}
    </section>

    <MyRegistration tournament={t} participants={live.participants} />
    <MyMatches
      tournamentId={t.id}
      participants={live.participants}
      phases={live.phases}
      matches={live.matches}
      {stats}
      nameOf={live.nameOf}
    />
  {/if}

  {#if live.matches.length}
    <section id="matchs" aria-labelledby="matches-title">
      <h2 id="matches-title">Arbres et matchs</h2>
      {#each live.sortedPhases as phase (phase.id)}
        <div class="card">
          <h3>
            {phase.name}
            {#if phase.name.toLowerCase() !== (FORMAT_LABELS[phase.format] ?? phase.format).toLowerCase()}
              <span class="tag">{FORMAT_LABELS[phase.format] ?? phase.format}</span>
            {/if}
          </h3>
          {#if phase.standings?.length}
            <StandingsTable {phase} nameOf={live.nameOf} />
          {/if}
          {#if isElimination(phase)}
            <div class="toggle-group" role="group" aria-label="Affichage de {phase.name}">
              <button
                type="button"
                class="secondary btn-sm"
                aria-pressed={viewOf(phase.id) === 'graphic'}
                onclick={() => (views[phase.id] = 'graphic')}>Vue arbre</button
              >
              <button
                type="button"
                class="secondary btn-sm"
                aria-pressed={viewOf(phase.id) === 'list'}
                onclick={() => (views[phase.id] = 'list')}>Vue liste</button
              >
            </div>
            {#if viewOf(phase.id) === 'graphic'}
              <Bracket {phase} matches={live.matches} nameOf={live.nameOf} />
            {:else}
              <MatchList {phase} matches={live.matches} nameOf={live.nameOf} />
            {/if}
          {:else}
            <details open={phase.format !== 'round_robin'}>
              <summary>Matchs de {phase.name}</summary>
              <MatchList {phase} matches={live.matches} nameOf={live.nameOf} />
            </details>
          {/if}
        </div>
      {/each}
    </section>
  {/if}

  {#if schedule.length}
    <section class="card" id="planning" aria-labelledby="schedule-title">
      <h2 id="schedule-title">Planning</h2>
      <div class="table-wrapper">
        <table aria-labelledby="schedule-title">
          <thead>
            <tr>
              <th scope="col">Horaire</th>
              <th scope="col">Match</th>
              <th scope="col">Poste / table</th>
              <th scope="col">État</th>
            </tr>
          </thead>
          <tbody>
            {#each schedule as match (match.id)}
              <tr>
                <td
                  >{formatDate(match.startAt)}{match.durationMinutes
                    ? ` (${match.durationMinutes} min)`
                    : ''}</td
                >
                <td
                  >{match.roundName} : {match.slots
                    .map((s) => live.nameOf(s.participantId))
                    .join(' contre ')}</td
                >
                <td>{match.station ?? '—'}</td>
                <td>{STATUS_LABELS[match.status]}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </section>
  {/if}

  <section class="card" id="participants" aria-labelledby="participants-title">
    <h2 id="participants-title">Participants ({shown.length})</h2>
    {#if shown.length === 0}
      <p>Aucun participant pour le moment.</p>
    {:else}
      <div class="table-wrapper">
        <table aria-labelledby="participants-title">
          <thead>
            <tr>
              <th scope="col">Seed</th>
              <th scope="col">{t.participantType === 'team' ? 'Équipe' : 'Joueur'}</th>
              {#if t.participantType === 'team'}<th scope="col">Membres</th>{/if}
              {#if internal}<th scope="col">Statut</th>{/if}
            </tr>
          </thead>
          <tbody>
            {#each shown as p (p.id)}
              <tr>
                <td>{p.seed ?? '—'}</td>
                <td>{p.name}</td>
                {#if t.participantType === 'team'}
                  <td
                    >{p.members
                      ?.map((m) => m.name + (m.role === 'sub' ? ' (remplaçant)' : ''))
                      .join(', ')}</td
                  >
                {/if}
                {#if internal}<td>{p.status ? PARTICIPANT_STATUS_LABELS[p.status] : '—'}</td>{/if}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </section>
{/if}

<style>
  .tags {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin: 0 0 var(--space-4);
  }
  .dates {
    margin: 0 0 var(--space-6);
  }
  /* Sommaire de la page : onglets en monospace, et le dashboard à droite */
  .sections-nav {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    margin-bottom: var(--space-6);
    padding-block: var(--space-2);
    border-block: var(--border) solid var(--color-line);
  }
  .sections {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .sections a {
    display: block;
    padding: var(--space-2) var(--space-3);
    color: var(--color-text-muted);
    font: 600 0.8125rem / 1.2 var(--font-mono);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    text-decoration: none;
  }
  .sections a:hover {
    color: var(--color-text);
    box-shadow: inset 0 -3px 0 var(--color-accent);
  }
  h3 .tag {
    margin-left: var(--space-2);
    vertical-align: middle;
  }
  /* Classement final : rang en monospace, le vainqueur en tête */
  .podium {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .podium li {
    display: flex;
    gap: var(--space-4);
    padding: var(--space-2) 0;
    border-bottom: var(--border) solid var(--color-line);
  }
  .podium li:first-child {
    font: 800 var(--text-lg) / 1.2 var(--font-display);
    text-transform: uppercase;
  }
  .place {
    min-width: 2ch;
    color: var(--color-text-muted);
  }
  .infos {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--space-2) var(--space-6);
  }
  .infos dt {
    padding-top: 0.2em;
    color: var(--color-text-muted);
    font: 600 0.75rem / 1.4 var(--font-mono);
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .infos dd {
    margin: 0;
  }
  .pre {
    white-space: pre-line;
  }
  @media (max-width: 30rem) {
    .infos {
      grid-template-columns: 1fr;
    }
    .infos dd + dt {
      margin-top: var(--space-2);
    }
  }
</style>
