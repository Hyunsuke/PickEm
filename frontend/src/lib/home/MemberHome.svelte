<script lang="ts">
  // Accueil d'un utilisateur connecté : ce qu'il doit faire maintenant, puis où il en est.
  import Countdown from './Countdown.svelte';
  import MatchCard from './MatchCard.svelte';
  import SectionHead from './SectionHead.svelte';
  import {
    aroundMe,
    badges,
    correction,
    groups,
    myLiveMatches,
    recentResults,
    toPredict,
    user,
    type Outcome,
  } from './demo-data.ts';

  const fr = (n: number) => n.toLocaleString('fr-FR');
  const time = (date: Date) =>
    date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  // Symbole + mot : l'état ne repose jamais sur la couleur seule.
  const OUTCOMES: Record<Outcome, { text: string; tone: 'ok' | 'ko' | 'muted' }> = {
    exact: { text: '✓ Score exact', tone: 'ok' },
    correct: { text: '✓ Juste', tone: 'ok' },
    wrong: { text: '✕ Faux', tone: 'ko' },
    void: { text: '— Annulé', tone: 'muted' },
  };

  const next = aroundMe.find((row) => row.rank === user.rank - 1);
</script>

<div class="hello">
  <div class="greet">
    <span class="label">Bon retour</span>
    <h1>Salut {user.pseudo}</h1>
  </div>
  <dl class="kpis">
    <div>
      <dt class="label">Général</dt>
      <dd class="mono">{user.rank}<small>e</small></dd>
    </div>
    <div>
      <dt class="label">Points</dt>
      <dd class="mono">{fr(user.points)}</dd>
    </div>
    <div>
      <dt class="label">Série</dt>
      <dd class="mono ok">{user.streak} ✓</dd>
    </div>
    <div>
      <dt class="label">Réussite</dt>
      <dd class="mono">{user.successRate} %</dd>
    </div>
  </dl>
</div>

<div class="dash">
  <div class="col">
    <section aria-labelledby="h-soon">
      <SectionHead
        id="h-soon"
        title="Ferme bientôt"
        link={{ href: '/pronostics', label: 'Tous mes pronos' }}
      />
      <ul class="list">
        {#each toPredict as item (item.id)}
          <li class="todo">
            <div class="when">
              <Countdown until={item.lockAt} />
              <span class="label">Avant {time(item.lockAt)}</span>
            </div>
            <div class="vs">
              <span class="label">{item.context}</span>
              <span class="teams">{item.teams}</span>
            </div>
            <div class="actions">
              {#if item.pick}
                <span class="tag tag-mine">Ton prono</span>
                <span class="mono">{item.pick}</span>
                <a class="btn btn-sm" href="/pronostics/{item.id}">Modifier</a>
              {:else if item.choices}
                {#each item.choices as choice (choice)}
                  <button type="button" class="btn btn-sm choice" aria-label="{choice} gagne">
                    {choice}
                  </button>
                {/each}
              {:else}
                <a class="btn btn-sm btn-primary" href="/pronostics/{item.id}">Remplir l'arbre</a>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    </section>

    <section aria-labelledby="h-now">
      <SectionHead
        id="h-now"
        title="En direct"
        link={{ href: '/tournois', label: 'Voir les arbres' }}
      />
      <div class="lives">
        {#each myLiveMatches as match (match.id)}
          <MatchCard {match} compact />
        {/each}
      </div>
    </section>

    <section aria-labelledby="h-res">
      <SectionHead
        id="h-res"
        title="Mes derniers résultats"
        link={{ href: '/profil/historique', label: 'Historique' }}
      />
      <ul class="list">
        {#each recentResults as result (result.id)}
          {@const outcome = OUTCOMES[result.outcome]}
          <li class="result">
            <div class="what">
              <b>{result.match}</b>
              <span class="label">{result.detail}</span>
            </div>
            <span class="mono status {outcome.tone}">{outcome.text}</span>
            <span class="mono pts {outcome.tone}"
              >{result.points > 0 ? `+${result.points}` : '0'}</span
            >
          </li>
        {/each}
      </ul>
      <p class="correction">
        <span class="tag">Correction</span>
        <span>
          Litige tranché sur <b>{correction.match}</b> : le score passe à {correction.newScore}.
          <span class="mono muted">Tes points : {correction.before} → {correction.after}</span>
        </span>
      </p>
    </section>
  </div>

  <div class="col">
    <section aria-labelledby="h-groups">
      <SectionHead
        id="h-groups"
        title="Mes groupes"
        link={{ href: '/groupes/nouveau', label: 'Créer' }}
      />
      <ul class="list">
        {#each groups as group (group.id)}
          <li>
            <a class="group" href="/groupes/{group.id}">
              <span class="ginfo">
                <span class="gname">{group.name}</span>
                <span class="label"
                  >{group.members} membres{group.note ? ` · ${group.note}` : ''}</span
                >
              </span>
              <span class="grank mono" class:ok={group.rank === 1}>
                {group.rank}<small>/{group.members}</small>
              </span>
            </a>
          </li>
        {/each}
      </ul>
    </section>

    <section aria-labelledby="h-rank">
      <SectionHead
        id="h-rank"
        title="Autour de toi"
        link={{ href: '/classements', label: 'Général' }}
      />
      <table class="board">
        <caption class="visually-hidden">Classement général autour de ta position</caption>
        <thead>
          <tr
            ><th scope="col">#</th><th scope="col">Pronostiqueur</th><th scope="col" class="r"
              >Pts</th
            ></tr
          >
        </thead>
        <tbody>
          {#each aroundMe as row (row.rank)}
            <tr class:me={row.me}>
              <td class="mono">{row.rank}</td>
              <td
                >{#if row.me}<b>{row.pseudo}</b>{:else}{row.pseudo}{/if}</td
              >
              <td class="r mono">{fr(row.points)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
      {#if next}
        <p class="label gap">{next.points - user.points} pts pour passer {next.rank}e</p>
      {/if}
    </section>

    <section aria-labelledby="h-badges">
      <SectionHead id="h-badges" title="Badges" link={{ href: '/profil/badges', label: 'Tous' }} />
      <ul class="badges">
        {#each badges as badge (badge.id)}
          <li class="badge" class:won={badge.won}>
            <b>{badge.name}</b>
            <span class="label">{badge.won ? badge.detail : `En cours · ${badge.detail}`}</span>
          </li>
        {/each}
      </ul>
    </section>
  </div>
</div>

<style>
  .hello {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    justify-content: space-between;
    gap: var(--space-6);
    padding-bottom: var(--space-8);
  }

  .greet {
    display: grid;
    gap: var(--space-2);
  }

  h1 {
    margin: 0;
    font-size: clamp(2.5rem, 5vw, 3.75rem);
  }

  .kpis {
    display: grid;
    grid-template-columns: repeat(4, minmax(110px, auto));
    gap: var(--border);
    margin: 0;
    border: var(--border) solid var(--color-line);
    background: var(--color-line);
  }

  .kpis > div {
    display: grid;
    gap: 6px;
    padding: var(--space-3) var(--space-6);
    background: var(--color-bg);
  }

  .kpis dd {
    margin: 0;
    font-size: 1.5rem;
    font-weight: 600;
  }

  small {
    color: var(--color-text-muted);
    font-size: 0.8125rem;
  }

  .dash {
    display: grid;
    grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
    gap: var(--space-12);
    align-items: start;
  }

  .col {
    display: grid;
    gap: var(--space-12);
    min-width: 0;
  }

  .list {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .list > li {
    border-bottom: var(--border) solid var(--color-line);
  }

  .todo {
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr) auto;
    gap: var(--space-4);
    align-items: center;
    padding-block: var(--space-4);
  }

  .when,
  .vs,
  .what,
  .ginfo {
    display: grid;
    gap: var(--space-1);
    min-width: 0;
  }

  .teams {
    font: 800 1.375rem / 1.05 var(--font-display);
    text-transform: uppercase;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: end;
    gap: var(--space-2);
  }

  .choice {
    min-width: 104px;
  }

  .lives {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-4);
    padding-top: var(--space-4);
  }

  .result {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: var(--space-4);
    align-items: center;
    padding-block: var(--space-3);
  }

  .status {
    font-size: 0.8125rem;
    font-weight: 600;
    text-transform: uppercase;
    white-space: nowrap;
  }

  .pts {
    min-width: 52px;
    font-weight: 600;
    text-align: right;
  }

  .ok {
    color: var(--color-accent-text);
  }

  .ko {
    color: var(--color-danger);
  }

  .muted {
    color: var(--color-text-muted);
  }

  .correction {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--space-3);
    align-items: start;
    margin: var(--space-4) 0 0;
    padding: var(--space-3) var(--space-4);
    border: var(--border) solid var(--color-line-strong);
    font-size: 0.9375rem;
  }

  .group {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-3);
    align-items: center;
    padding-block: var(--space-4);
    text-decoration: none;
  }

  .group:hover .gname {
    text-decoration: underline;
    text-decoration-color: var(--color-accent);
  }

  .gname {
    font: 800 1.375rem / 1 var(--font-display);
    text-transform: uppercase;
  }

  .grank {
    font-size: 1.125rem;
    font-weight: 600;
  }

  .board {
    width: 100%;
    border-collapse: collapse;
  }

  .board th,
  .board td {
    padding: var(--space-3);
    border-bottom: var(--border) solid var(--color-line);
    text-align: left;
  }

  .board th {
    color: var(--color-text-muted);
    font: 600 0.6875rem / 1 var(--font-mono);
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .board .r {
    text-align: right;
  }

  .board tr.me td {
    background: var(--color-surface);
  }

  .board tr.me td:first-child {
    box-shadow: inset 6px 0 0 var(--color-accent);
  }

  .gap {
    margin: var(--space-3) 0 0;
  }

  .badges {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: 0;
    padding: var(--space-4) 0 0;
    list-style: none;
  }

  .badge {
    display: grid;
    flex: 1 1 140px;
    gap: var(--space-1);
    padding: var(--space-3);
    border: var(--border) solid var(--color-line-strong);
    background: var(--pattern-locked);
  }

  .badge.won {
    border-color: var(--color-accent);
    background: none;
  }

  .badge b {
    font: 800 1.125rem / 1 var(--font-display);
    text-transform: uppercase;
  }

  .badge.won b::before {
    content: '■ ';
    color: var(--color-accent-text);
  }

  @media (max-width: 960px) {
    .dash {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 640px) {
    .kpis {
      grid-template-columns: repeat(2, 1fr);
      width: 100%;
    }

    .todo {
      grid-template-columns: 80px minmax(0, 1fr);
    }

    .actions {
      grid-column: 1 / -1;
      justify-content: start;
    }

    .lives {
      grid-template-columns: 1fr;
    }
  }
</style>
