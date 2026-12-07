<script lang="ts">
  // Accueil d'un visiteur non connecté : donner envie de pronostiquer.
  import LockIcon from '#lib/brand/LockIcon.svelte';
  import MatchCard from './MatchCard.svelte';
  import SectionHead from './SectionHead.svelte';
  import { heroMatch, topPlayers, tournaments } from './demo-data.ts';

  const fr = (n: number) => n.toLocaleString('fr-FR');
</script>

<section class="hero" aria-labelledby="h-hero">
  <div class="copy">
    <span class="label">Tournois · pronostics en direct</span>
    <h1 id="h-hero">Vois le vainqueur <em>avant</em> tout le monde.</h1>
    <p class="lead">
      Suis les tournois en direct, pronostique chaque match ou l'arbre entier, et grimpe au
      classement face au public et à tes amis.
    </p>
    <div class="cta">
      <a class="btn btn-primary" href="/inscription">Créer un compte</a>
      <a class="btn" href="/tournois">Voir les tournois en direct</a>
    </div>
    <p class="note mono">
      Gratuit. Aucune mise, aucun achat : uniquement des points, des badges et des titres.
    </p>
  </div>
  <figure>
    <MatchCard match={heroMatch} />
    <figcaption class="label">72 % du public voit Kestrel gagner</figcaption>
  </figure>
</section>

<section aria-labelledby="h-live">
  <SectionHead
    id="h-live"
    title="En direct maintenant"
    link={{ href: '/tournois', label: 'Tous les tournois' }}
  />
  <ul class="tours">
    {#each tournaments as tournament (tournament.id)}
      <li>
        <a class="tour" href="/tournois/{tournament.id}">
          <span class="row">
            {#if tournament.when}
              <span class="label">{tournament.when}</span>
            {:else}
              <span class="live">En direct</span>
            {/if}
            <span class="tag">{tournament.source}</span>
          </span>
          <span class="name">{tournament.name}</span>
          <span class="row start">
            <span class="tag">{tournament.game}</span>
            <span class="tag">{tournament.format}</span>
          </span>
          <span class="stats">
            {#each tournament.stats as stat (stat.label)}
              <span><b class="mono">{stat.value}</b><span class="label">{stat.label}</span></span>
            {/each}
          </span>
        </a>
      </li>
    {/each}
  </ul>
</section>

<section aria-labelledby="h-how">
  <SectionHead id="h-how" title="Comment ça marche" />
  <ol class="steps">
    <li>
      <div class="visual" aria-hidden="true">
        <span class="btn btn-sm btn-primary">Kestrel</span><span class="btn btn-sm">Brume</span>
      </div>
      <h3><span class="mono">1</span>Pronostique</h3>
      <p>
        Choisis le vainqueur de chaque match, ou remplis l'arbre complet avant le début de la phase.
        Ajoute le score exact pour un bonus.
      </p>
    </li>
    <li>
      <div class="visual locked" aria-hidden="true">
        <span class="mono"><LockIcon /> Verrouillé à 20:00</span>
      </div>
      <h3><span class="mono">2</span>Ça se ferme</h3>
      <p>
        Au coup d'envoi, les pronostics se verrouillent sur l'horloge du serveur. Tu découvres alors
        ceux de tes amis.
      </p>
    </li>
    <li>
      <div class="visual" aria-hidden="true">
        <span class="mono gains">+10 · <b>+20</b> · <b>+40</b></span>
      </div>
      <h3><span class="mono">3</span>Grimpe</h3>
      <p>
        Chaque bon pronostic rapporte des points, et plus on avance dans l'arbre, plus ça rapporte.
        Classement général, par tournoi et entre amis.
      </p>
    </li>
  </ol>
</section>

<section class="split" aria-labelledby="h-top">
  <div>
    <SectionHead
      id="h-top"
      title="Meilleurs pronostiqueurs"
      link={{ href: '/classements', label: 'Classement complet' }}
    />
    <table class="board">
      <caption class="sr-only">Classement général de la saison</caption>
      <thead>
        <tr
          ><th scope="col">#</th><th scope="col">Pronostiqueur</th><th scope="col">Titre</th><th
            scope="col"
            class="r">Points</th
          ></tr
        >
      </thead>
      <tbody>
        {#each topPlayers as player (player.pseudo)}
          <tr>
            <td class="mono">{player.rank}</td>
            <td>{player.pseudo}</td>
            <td>
              {#if player.title}<span class="tag" class:tag-mine={player.rank === 1}
                  >{player.title}</span
                >{:else}—{/if}
            </td>
            <td class="r mono">{fr(player.points)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <aside class="promise" aria-labelledby="h-promise">
    <h3 id="h-promise">Ici, on joue pour la gloire</h3>
    <ul>
      <li>Des points, des badges et des titres. Jamais d'argent.</li>
      <li>Des groupes privés pour te mesurer à tes amis.</li>
      <li>Sur le web et sur l'application mobile, avec des notifications avant la fermeture.</li>
    </ul>
    <a class="btn btn-primary" href="/inscription">Créer un compte</a>
  </aside>
</section>

<style>
  section + section {
    margin-top: var(--space-12);
  }

  .hero {
    display: grid;
    grid-template-columns: 1.1fr 1fr;
    gap: var(--space-12);
    align-items: center;
  }

  .copy {
    display: grid;
    gap: var(--space-6);
    min-width: 0;
  }

  h1 {
    margin: 0;
    font-size: clamp(3rem, 7vw, 5.75rem);
    font-weight: 900;
    line-height: 0.92;
  }

  h1 em {
    padding: 0 0.08em;
    background: var(--color-accent);
    color: var(--color-on-accent);
    font-style: normal;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
  }

  .lead {
    max-width: 46ch;
    margin: 0;
    color: var(--color-text-muted);
    font-size: 1.1875rem;
  }

  .cta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
  }

  .note {
    margin: 0;
    color: var(--color-text-muted);
    font-size: 0.8125rem;
  }

  figure {
    display: grid;
    gap: var(--space-3);
    margin: 0;
    min-width: 0;
  }

  .tours,
  .steps {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    margin: 0;
    padding: 0;
    border-left: var(--border) solid var(--color-line);
    list-style: none;
  }

  .tours > li,
  .steps > li {
    min-width: 0;
    border-right: var(--border) solid var(--color-line);
    border-bottom: var(--border) solid var(--color-line);
  }

  .tour {
    display: grid;
    gap: var(--space-3);
    height: 100%;
    padding: var(--space-6) var(--space-4);
    text-decoration: none;
  }

  .tour:hover {
    background: var(--color-surface);
  }

  .tour:hover .name {
    text-decoration: underline;
    text-decoration-color: var(--color-accent);
    text-decoration-thickness: 3px;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .row.start {
    justify-content: start;
  }

  .name {
    font: 800 1.625rem / 1 var(--font-display);
    text-transform: uppercase;
  }

  .stats {
    display: flex;
    gap: var(--space-6);
    padding-top: var(--space-3);
    border-top: var(--border) solid var(--color-line);
  }

  .stats b {
    display: block;
    font-size: 1.125rem;
  }

  .steps > li {
    display: grid;
    grid-template-rows: 96px auto auto;
    gap: var(--space-3);
    padding: var(--space-6) var(--space-4);
  }

  .visual {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    justify-content: center;
    border: var(--border) solid var(--color-line);
  }

  .visual.locked {
    background: var(--pattern-locked);
  }

  .gains {
    font-size: 1.75rem;
    font-weight: 600;
  }

  .gains b {
    color: var(--color-accent-text);
  }

  .steps h3 {
    display: flex;
    gap: var(--space-3);
    align-items: baseline;
    margin: 0;
    font-size: 1.5rem;
  }

  .steps h3 .mono {
    color: var(--color-accent-text);
    font-size: 1rem;
  }

  .steps p {
    margin: 0;
    color: var(--color-text-muted);
  }

  .split {
    display: grid;
    grid-template-columns: 1.4fr 1fr;
    gap: var(--space-12);
    align-items: start;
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

  .promise {
    display: grid;
    gap: var(--space-4);
    padding: var(--space-6);
    border: var(--border) solid var(--color-line);
  }

  .promise h3 {
    margin: 0;
    font-size: 1.5rem;
  }

  .promise ul {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .promise li {
    display: grid;
    grid-template-columns: 22px 1fr;
  }

  .promise li::before {
    content: '■';
    color: var(--color-accent-text);
  }

  @media (max-width: 900px) {
    .hero,
    .split,
    .tours,
    .steps {
      grid-template-columns: 1fr;
    }
  }
</style>
