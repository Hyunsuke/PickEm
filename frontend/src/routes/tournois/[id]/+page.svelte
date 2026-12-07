<!--
  Page publique d'un tournoi (interne ou importé), mise à jour en temps réel :
  infos, inscription, matchs, participants.
-->
<script lang="ts">
  import { page } from '$app/state';
  import MyRegistration from '#lib/components/MyRegistration.svelte';
  import SourceInfo from '#lib/components/SourceInfo.svelte';
  import { LiveTournament } from '#lib/live.svelte.ts';
  import { groupMatches } from '#lib/matches.ts';
  import {
    FORMAT_LABELS,
    formatDate,
    LOCATION_LABELS,
    PARTICIPANT_STATUS_LABELS,
    STATUS_LABELS,
    type Match,
  } from '#lib/types.ts';

  const live = new LiveTournament();
  $effect(() => live.watch(page.params.id!));

  const t = $derived(live.tournament);

  const internal = $derived(!!t && !t.readOnly);
  const shown = $derived(
    [...live.participants].sort(
      (a, b) => (a.seed ?? 999) - (b.seed ?? 999) || a.name.localeCompare(b.name),
    ),
  );
  const standings = $derived(
    live.participants
      .filter((p) => p.placement != null)
      .sort((a, b) => a.placement! - b.placement!),
  );
  const grouped = $derived(groupMatches(live.phases, live.matches));

  // Ex. « Alpha (2) contre Beta (1) — vainqueur : Alpha ». Le résultat est écrit en toutes lettres.
  function describe(match: Match) {
    const players = match.slots
      .map(
        (slot) => live.nameOf(slot.participantId) + (slot.score != null ? ` (${slot.score})` : ''),
      )
      .join(' contre ');
    const details = [
      match.winnerId && `vainqueur : ${live.nameOf(match.winnerId)}`,
      match.forfeit && 'forfait',
      match.status !== 'finished' && STATUS_LABELS[match.status],
    ].filter(Boolean);
    return details.length ? `${players} — ${details.join(', ')}` : players;
  }
</script>

<svelte:head>
  <title>{t?.name ?? 'Tournoi'} – PickEm</title>
</svelte:head>

{#if live.notFound}
  <h1>Tournoi introuvable</h1>
  <p>Ce tournoi n’existe pas ou a été supprimé. <a href="/tournois">Voir tous les tournois</a></p>
{:else if !t}
  <p role="status">Chargement du tournoi…</p>
{:else}
  <h1>{t.name}</h1>
  <p class="muted">
    {t.game} · {STATUS_LABELS[t.status]} · début : {formatDate(t.startAt)}
    {#if t.endAt}· fin : {formatDate(t.endAt)}{/if}
  </p>

  <nav aria-label="Sections de la page" class="card">
    <ul class="sections">
      <li><a href="#infos">Infos</a></li>
      {#if live.matches.length}<li><a href="#matchs">Matchs</a></li>{/if}
      <li><a href="#participants">Participants ({shown.length})</a></li>
    </ul>
  </nav>

  <SourceInfo tournament={t} />

  {#if standings.length}
    <section class="card" aria-labelledby="final-title">
      <h2 id="final-title">Classement final</h2>
      <ol>
        {#each standings.slice(0, 8) as participant (participant.id)}
          <li value={participant.placement}>{participant.name}</li>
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
  {/if}

  {#if live.matches.length}
    <section id="matchs" aria-labelledby="matches-title">
      <h2 id="matches-title">Matchs</h2>
      {#each grouped as { phase, pools } (phase.id)}
        <div class="card">
          <h3>{phase.name}</h3>
          {#each pools as { pool, rounds } (pool)}
            {#if pools.length > 1}<h4>Poule {pool}</h4>{/if}
            <div class="grid">
              {#each rounds as round (round.round)}
                <div>
                  <h5>{round.name}</h5>
                  <ul>
                    {#each round.matches as match (match.id)}
                      <li>{describe(match)}</li>
                    {/each}
                  </ul>
                </div>
              {/each}
            </div>
          {/each}
        </div>
      {/each}
    </section>
  {/if}

  <section class="card" id="participants" aria-labelledby="participants-title">
    <h2 id="participants-title">Participants ({shown.length})</h2>
    {#if shown.length === 0}
      <p>Aucun participant pour le moment.</p>
    {:else}
      <div class="table-wrapper">
        <table>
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
  .sections {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .infos {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 0.25rem 1rem;
  }
  .infos dt {
    font-weight: 600;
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
  }
</style>
