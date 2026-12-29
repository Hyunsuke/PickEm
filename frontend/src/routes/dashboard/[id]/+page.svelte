<!--
  Dashboard en direct d'un tournoi, projetable en plein écran (salle de LAN) :
  matchs en cours, à venir et derniers résultats ; arbre ou classement ; classements des
  pronostiqueurs (tournoi et général) ; répartition du public ; réussite des Pick'em.
  Tout est lu en temps réel dans Firestore.
-->
<script lang="ts">
  import { page } from '$app/state';
  import Logo from '#lib/brand/Logo.svelte';
  import { collection, doc, onSnapshot } from 'firebase/firestore';
  import { describeMatch, isElimination } from '#lib/bracket.ts';
  import Bracket from '#lib/components/Bracket.svelte';
  import LeaderTable from '#lib/components/LeaderTable.svelte';
  import MatchList from '#lib/components/MatchList.svelte';
  import StandingsTable from '#lib/components/StandingsTable.svelte';
  import { db } from '#lib/firebase.ts';
  import { groupRows } from '#lib/groups.ts';
  import { LiveTournament } from '#lib/live.svelte.ts';
  import { MyGroups } from '#lib/myGroups.svelte.ts';
  import { session } from '#lib/session.svelte.ts';
  import { successText, type Question } from '#lib/pickems.ts';
  import { isOpen, type Crowd, type Standings } from '#lib/predictions.ts';
  import { formatDate, STATUS_LABELS, type Match } from '#lib/types.ts';

  const id = $derived(page.params.id!);
  const live = new LiveTournament();
  $effect(() => live.watch(id));

  let crowds = $state<Record<string, Crowd>>({});
  let standings = $state<Standings | null>(null);
  let general = $state<Standings | null>(null);
  let questions = $state<Question[]>([]);
  $effect(() =>
    onSnapshot(collection(db, 'tournaments', id, 'crowd'), (snap) => {
      crowds = Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as Crowd]));
    }),
  );
  $effect(() =>
    onSnapshot(doc(db, 'tournaments', id, 'live', 'standings'), (snap) => {
      standings = (snap.data() as Standings | undefined) ?? null;
    }),
  );
  $effect(() =>
    onSnapshot(doc(db, 'leaderboard', 'general'), (snap) => {
      general = (snap.data() as Standings | undefined) ?? null;
    }),
  );
  $effect(() =>
    onSnapshot(collection(db, 'tournaments', id, 'pickems'), (snap) => {
      questions = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Question);
    }),
  );

  // Classement d'un de mes groupes privés, si je suis connecté.
  const myGroups = new MyGroups();
  $effect(() => myGroups.watch(session.user?.uid));
  let groupId = $state('');
  const group = $derived(myGroups.list.find((g) => g.id === groupId));

  const t = $derived(live.tournament);
  const played = (m: Match) => !m.bye && !m.skipped;
  const ongoing = $derived(live.matches.filter((m) => played(m) && m.status === 'ongoing'));
  const upcoming = $derived(
    live.matches
      .filter((m) => played(m) && m.status === 'upcoming' && m.slots.every((s) => s.participantId))
      .sort((a, b) => (a.startAt?.toMillis() ?? Infinity) - (b.startAt?.toMillis() ?? Infinity))
      .slice(0, 6),
  );
  const order = $derived(new Map(live.sortedPhases.map((p) => [p.id, p.order])));
  // Derniers résultats : par heure du résultat, sinon par étape et tour les plus avancés.
  const recent = $derived(
    live.matches
      .filter((m) => played(m) && m.status === 'finished')
      .sort(
        (a, b) =>
          (b.resultAt?.toMillis() ?? 0) - (a.resultAt?.toMillis() ?? 0) ||
          (order.get(b.phaseId) ?? 0) - (order.get(a.phaseId) ?? 0) ||
          Math.abs(b.round) - Math.abs(a.round),
      )
      .slice(0, 6),
  );
  // Étape affichée : la première pas encore terminée, sinon la dernière.
  const phase = $derived(
    live.sortedPhases.find((p) =>
      live.matches.some((m) => m.phaseId === p.id && m.status !== 'finished'),
    ) ?? live.sortedPhases.at(-1),
  );
  // Répartition du public : matchs en cours puis à venir qui ont des pronostics.
  const crowdMatches = $derived(
    [...ongoing, ...live.matches.filter((m) => isOpen(m, Date.now()))]
      .filter((m, i, list) => list.indexOf(m) === i && crowds[m.id]?.total)
      .slice(0, 4),
  );
  const resolved = $derived(questions.filter((q) => q.status === 'resolved'));

  let view = $state<'graphic' | 'list'>('graphic');

  // Annonce des nouveaux résultats aux lecteurs d'écran, regroupée : au plus une toutes les 15 s.
  let announcement = $state('');
  let lastAnnounced = 0;
  let pending: ReturnType<typeof setTimeout> | null = null;
  $effect(() => {
    const latest = recent[0];
    if (!latest) return;
    const text = `Dernier résultat : ${latest.roundName}, ${describeMatch(latest, live.nameOf)}`;
    const wait = Math.max(0, lastAnnounced + 15_000 - Date.now());
    if (pending) clearTimeout(pending);
    pending = setTimeout(() => {
      announcement = text;
      lastAnnounced = Date.now();
    }, wait);
  });

  let screen = $state<HTMLElement>();
  let fullscreen = $state(false);
  $effect(() => {
    const update = () => (fullscreen = document.fullscreenElement === screen);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  });
  const toggleFullscreen = () =>
    fullscreen ? document.exitFullscreen() : screen?.requestFullscreen();
</script>

<svelte:head>
  <title>Dashboard – {t?.name ?? 'Tournoi'} – NOSTRA</title>
</svelte:head>

{#if live.notFound}
  <h1>Tournoi introuvable</h1>
  <p><a href="/tournois">Voir tous les tournois</a></p>
{:else if !t}
  <p role="status">Chargement du dashboard…</p>
{:else}
  <!-- Toujours en thème sombre : il est projeté en salle (charte). -->
  <div class="dashboard" class:fullscreen bind:this={screen} data-theme="dark">
    <header class="top">
      <div class="title">
        <!-- Logo seulement en plein écran : le reste du temps, l'en-tête du site le montre. -->
        {#if fullscreen}<Logo width={136} />{/if}
        <div>
          <p class="meta">
            {#if t.status === 'ongoing'}
              <span class="live">En direct</span>
            {:else}
              <span class="tag">{STATUS_LABELS[t.status]}</span>
            {/if}
            <span class="tag">{t.game}</span>
          </p>
          <h1>{t.name}</h1>
        </div>
      </div>
      <div class="actions">
        <a class="btn btn-sm" href="/tournois/{t.id}">Page du tournoi</a>
        <button type="button" class="btn-sm" onclick={toggleFullscreen}>
          {fullscreen ? 'Quitter le plein écran' : 'Plein écran'}
        </button>
      </div>
    </header>
    <p class="visually-hidden" aria-live="polite">{announcement}</p>

    <div class="panels">
      <section class="card" aria-labelledby="dash-matches">
        <h2 id="dash-matches">Matchs</h2>
        <h3>En cours ({ongoing.length})</h3>
        {#if ongoing.length === 0}<p class="muted">Aucun match en cours.</p>{/if}
        <ul class="matches">
          {#each ongoing as m (m.id)}
            <li>
              <strong>{m.roundName}</strong> : {describeMatch(m, live.nameOf)}{m.station
                ? ` — ${m.station}`
                : ''}
            </li>
          {/each}
        </ul>
        <h3>À venir</h3>
        {#if upcoming.length === 0}<p class="muted">Aucun match prévu.</p>{/if}
        <ul class="matches">
          {#each upcoming as m (m.id)}
            <li>
              <strong>{m.roundName}</strong> : {describeMatch(m, live.nameOf)}
              {#if m.startAt}<span class="muted mono">— {formatDate(m.startAt)}</span>{/if}
            </li>
          {/each}
        </ul>
        <h3>Derniers résultats</h3>
        {#if recent.length === 0}<p class="muted">Pas encore de résultat.</p>{/if}
        <ul class="matches">
          {#each recent as m (m.id)}
            <li><strong>{m.roundName}</strong> : {describeMatch(m, live.nameOf)}</li>
          {/each}
        </ul>
      </section>

      {#if phase}
        <section class="card wide" aria-labelledby="dash-phase">
          <h2 id="dash-phase">{phase.name}</h2>
          {#if phase.standings?.length}
            <StandingsTable {phase} nameOf={live.nameOf} />
          {/if}
          {#if isElimination(phase)}
            <div class="toggle-group" role="group" aria-label="Affichage de {phase.name}">
              <button
                type="button"
                class="secondary btn-sm"
                aria-pressed={view === 'graphic'}
                onclick={() => (view = 'graphic')}
              >
                Vue arbre
              </button>
              <button
                type="button"
                class="secondary btn-sm"
                aria-pressed={view === 'list'}
                onclick={() => (view = 'list')}
              >
                Vue liste
              </button>
            </div>
            {#if view === 'graphic'}
              <Bracket {phase} matches={live.matches} nameOf={live.nameOf} level={3} />
            {:else}
              <MatchList {phase} matches={live.matches} nameOf={live.nameOf} level={3} />
            {/if}
          {/if}
        </section>
      {/if}

      <section class="card" aria-labelledby="dash-leaders">
        <h2 id="dash-leaders">Meilleurs pronostiqueurs</h2>
        <LeaderTable
          caption="Ce tournoi"
          rows={standings?.rows.slice(0, 10) ?? []}
          players={standings?.players ?? 0}
        />
        <LeaderTable
          caption="Général"
          rows={general?.rows.slice(0, 10) ?? []}
          players={general?.players ?? 0}
        />
        {#if myGroups.list.length}
          <div class="field group-choice">
            <label for="dash-group">Groupe d’amis</label>
            <select id="dash-group" bind:value={groupId}>
              <option value="">Aucun</option>
              {#each myGroups.list as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
            </select>
          </div>
          {#if group}
            <LeaderTable
              caption="{group.name}, ce tournoi"
              rows={groupRows(group, standings)}
              players={group.members.length}
            />
          {/if}
        {/if}
      </section>

      <section class="card" aria-labelledby="dash-crowd">
        <h2 id="dash-crowd">Ce que pense le public</h2>
        {#if crowdMatches.length === 0}<p class="muted">
            Pas de pronostic sur les matchs en cours ou à venir.
          </p>{/if}
        {#each crowdMatches as m (m.id)}
          {@const crowd = crowds[m.id]!}
          <h3>{m.roundName} <span class="muted">({crowd.total} pronostics)</span></h3>
          <ul class="bars">
            {#each crowd.shares as share (share.participantId)}
              <li>
                <span
                  ><b class="mono">{share.percent} %</b> voient {live.nameOf(share.participantId)} gagner</span
                >
                <span class="bar" style="width: {share.percent}%" aria-hidden="true"></span>
              </li>
            {/each}
          </ul>
        {/each}

        <h2>Pick’em</h2>
        {#if questions.length === 0}<p class="muted">Aucune question.</p>{/if}
        <ul class="matches">
          {#each resolved as q (q.id)}
            <li>{q.title} — <strong>{successText(q.stats)}</strong></li>
          {/each}
          {#each questions.filter((q) => q.status === 'open') as q (q.id)}
            <li>{q.title} — <span class="muted">en attente du résultat</span></li>
          {/each}
        </ul>
      </section>
    </div>
  </div>
{/if}

<style>
  /* Bloc sombre même si le reste du site est en thème clair (data-theme="dark") */
  .dashboard {
    padding: var(--space-6) 0;
  }
  @media (prefers-color-scheme: light) {
    .dashboard {
      padding-inline: var(--space-4);
    }
  }
  /* En plein écran : toute la surface, texte plus grand pour être lu de loin. */
  .dashboard.fullscreen {
    margin: 0;
    padding: var(--space-6);
    overflow: auto;
    font-size: 1.25rem;
  }
  .top {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: end;
    gap: var(--space-4);
    margin-bottom: var(--space-6);
    padding-bottom: var(--space-4);
    border-bottom: var(--border) solid var(--color-text);
  }
  .title {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-4) var(--space-8);
    min-width: 0;
  }
  .title :global(svg) {
    margin-bottom: 0.35em;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: 0 0 var(--space-2);
  }
  .top h1 {
    margin: 0;
    font-size: clamp(2rem, 1.5rem + 2.5vw, 3.5rem);
  }
  .panels {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(30rem, 100%), 1fr));
    grid-auto-flow: dense;
    gap: var(--space-4);
  }
  .group-choice {
    margin-top: var(--space-6);
  }
  .panels .card {
    margin: 0;
  }
  .wide {
    grid-column: 1 / -1;
  }
  h3 {
    margin: var(--space-6) 0 var(--space-2);
  }
  h2 + h3 {
    margin-top: 0;
  }
  .matches {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .matches li {
    padding: var(--space-2) 0;
    border-bottom: var(--border) solid var(--color-line);
  }
  .bars {
    margin: 0 0 var(--space-6);
    padding: 0;
    list-style: none;
  }
  .bars li {
    margin-bottom: var(--space-3);
  }
  .bars b {
    font-size: 1.125em;
  }
  /* Barre de répartition : redite visuelle du pourcentage écrit à côté */
  .bar {
    display: block;
    height: 10px;
    margin-top: var(--space-1);
    background: var(--color-text);
    box-shadow: 0 0 0 var(--border) var(--color-line);
  }
</style>
