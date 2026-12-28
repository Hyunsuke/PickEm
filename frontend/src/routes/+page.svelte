<!--
  Accueil : accroche, un vrai match en direct (ou le prochain ouvert aux pronostics) avec la
  répartition du public, les tournois en direct et à venir, le fonctionnement des pronostics
  et les meilleurs pronostiqueurs. Tout est lu en temps réel dans Firestore.
-->
<script lang="ts">
  import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
  import LockIcon from '#lib/brand/LockIcon.svelte';
  import { db } from '#lib/firebase.ts';
  import MatchCard from '#lib/home/MatchCard.svelte';
  import SectionHead from '#lib/home/SectionHead.svelte';
  import TournamentList from '#lib/components/TournamentList.svelte';
  import { toCardMatch } from '#lib/home/match-card.ts';
  import { LiveTournament } from '#lib/live.svelte.ts';
  import { isOpen, type Crowd, type Standings } from '#lib/predictions.ts';
  import { session } from '#lib/session.svelte.ts';
  import type { Tournament } from '#lib/types.ts';

  let tournaments = $state<Tournament[]>([]);
  let loaded = $state(false);
  let general = $state<Standings | null>(null);
  let crowds = $state<Record<string, Crowd>>({});

  // Seuls les tournois publics peuvent être listés (règle Firestore).
  $effect(() =>
    onSnapshot(
      query(collection(db, 'tournaments'), where('visibility', '==', 'public')),
      (snap) => {
        tournaments = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as Tournament)
          .filter((t) => !t.isTemplate);
        loaded = true;
      },
    ),
  );
  $effect(() =>
    onSnapshot(doc(db, 'leaderboard', 'general'), (snap) => {
      general = (snap.data() as Standings | undefined) ?? null;
    }),
  );

  const millis = (t: Tournament) => t.startAt?.toMillis() ?? 0;
  const ongoing = $derived(
    tournaments.filter((t) => t.status === 'ongoing').sort((a, b) => millis(b) - millis(a)),
  );
  const upcoming = $derived(
    tournaments.filter((t) => t.status === 'upcoming').sort((a, b) => millis(a) - millis(b)),
  );
  const current = $derived([...ongoing, ...upcoming].slice(0, 6));
  // Rien en direct ni à venir : les derniers tournois terminés.
  const past = $derived(
    tournaments
      .filter((t) => t.status === 'finished')
      .sort((a, b) => millis(b) - millis(a))
      .slice(0, 3),
  );
  const listed = $derived(current.length ? current : past);

  // Match mis en avant : dans le tournoi en cours le plus récent (sinon le prochain à venir),
  // un match en cours, sinon le prochain match ouvert aux pronostics.
  const featured = $derived(ongoing[0] ?? upcoming[0] ?? null);
  // L'identifiant seul : `featured` est un nouvel objet à chaque mise à jour de la liste, ce qui
  // relancerait toutes les écoutes ci-dessous.
  const featuredId = $derived(featured?.id);
  const live = new LiveTournament();
  $effect(() => {
    if (featuredId) return live.watch(featuredId);
  });
  $effect(() => {
    if (!featuredId) return;
    return onSnapshot(collection(db, 'tournaments', featuredId, 'crowd'), (snap) => {
      crowds = Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as Crowd]));
    });
  });
  // Un match dont l'heure passe n'est plus ouvert, même sans nouvelle donnée reçue.
  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(timer);
  });
  const heroReady = $derived(!featured || (live.loaded && live.tournament?.id === featured.id));
  const heroMatch = $derived.by(() => {
    if (!featured || !heroReady) return null;
    const ready = live.matches.filter(
      (m) => !m.bye && !m.skipped && m.slots.length >= 2 && m.slots.every((s) => s.participantId),
    );
    const byStart = (a: (typeof ready)[number], b: (typeof ready)[number]) =>
      (a.startAt?.toMillis() ?? Infinity) - (b.startAt?.toMillis() ?? Infinity);
    const match =
      ready
        .filter((m) => m.status === 'ongoing')
        .sort((a, b) => (crowds[b.id]?.total ?? 0) - (crowds[a.id]?.total ?? 0))[0] ??
      ready.filter((m) => isOpen(m, now)).sort(byStart)[0];
    return match ? toCardMatch(match, featured.name, live.nameOf, crowds[match.id]) : null;
  });
  // Équipe la plus pronostiquée par le public.
  const favorite = $derived(
    heroMatch?.teams
      .filter((team) => team.crowd !== undefined)
      .sort((a, b) => b.crowd! - a.crowd!)[0],
  );

  const top = $derived(general?.rows.slice(0, 5) ?? []);
  const fr = (n: number) => n.toLocaleString('fr-FR');
</script>

<svelte:head>
  <title>NOSTRA · Tournois et pronostics en direct</title>
</svelte:head>

<section class="hero" aria-labelledby="h-hero">
  <div class="copy">
    <span class="label">Tournois · pronostics en direct</span>
    <h1 id="h-hero">Vois le vainqueur <em>avant</em> tout le monde.</h1>
    <p class="lead">
      Suis les tournois en direct, pronostique chaque match et grimpe au classement face au public.
    </p>
    <div class="actions">
      {#if session.user}
        <a class="btn btn-primary" href="/tournois">Voir les tournois</a>
        <a class="btn" href="/profil">Mon profil</a>
      {:else}
        <a class="btn btn-primary" href="/inscription">Créer un compte</a>
        <a class="btn" href="/tournois">Voir les tournois</a>
      {/if}
    </div>
    <p class="note mono">
      Gratuit. Aucune mise, aucun achat : uniquement des points et un classement.
    </p>
  </div>

  {#if heroMatch && featured}
    <figure>
      <MatchCard match={heroMatch} />
      <figcaption>
        {#if favorite?.crowd !== undefined}
          <span class="label">{favorite.crowd} % du public voit {favorite.name} gagner</span>
        {:else}
          <span class="label">Pas encore de pronostic sur ce match</span>
        {/if}
        <a class="label" href="/tournois/{featured.id}#pronostics">
          {heroMatch.live ? 'Suivre le tournoi' : 'Pronostiquer'} →
        </a>
      </figcaption>
    </figure>
  {:else if loaded && heroReady}
    <div class="empty">
      <span class="label">Match en direct</span>
      <p>
        Aucun match en cours ni ouvert aux pronostics
        {featured ? `dans « ${featured.name} »` : ''} pour le moment.
      </p>
      <a class="label" href="/tournois">Tous les tournois →</a>
    </div>
  {/if}
</section>

<section aria-labelledby="h-tours">
  <SectionHead
    id="h-tours"
    title={current.length || !loaded ? 'En direct et à venir' : 'Derniers tournois'}
    link={{ href: '/tournois', label: 'Tous les tournois' }}
  />
  {#if !loaded}
    <p role="status">Chargement…</p>
  {:else if listed.length === 0}
    <p class="muted">Aucun tournoi pour le moment.</p>
  {:else}
    <TournamentList tournaments={listed} level={3} />
  {/if}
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
        Choisis le vainqueur de chaque match avant son début, et ajoute le score exact pour un
        bonus. Réponds aussi aux questions Pick’em du tournoi.
      </p>
    </li>
    <li>
      <div class="visual locked" aria-hidden="true">
        <span class="mono"><LockIcon /> Verrouillé à 20:00</span>
      </div>
      <h3><span class="mono">2</span>Ça se ferme</h3>
      <p>
        Au début du match, les pronostics se verrouillent sur l’horloge du serveur : plus de retour
        en arrière.
      </p>
    </li>
    <li>
      <div class="visual" aria-hidden="true">
        <span class="mono gains">+10 · <b>+20</b> · <b>+40</b></span>
      </div>
      <h3><span class="mono">3</span>Grimpe</h3>
      <p>
        Chaque bon pronostic rapporte des points, et plus on avance dans l’arbre, plus ça rapporte.
        Classement par tournoi et classement général.
      </p>
    </li>
  </ol>
</section>

<section class="split" aria-labelledby="h-top">
  <div>
    <SectionHead id="h-top" title="Meilleurs pronostiqueurs" />
    <div class="table-wrapper">
      <table>
        <caption class="visually-hidden">Classement général des pronostiqueurs</caption>
        <thead>
          <tr>
            <th scope="col">Rang</th>
            <th scope="col">Pronostiqueur</th>
            <th scope="col" class="r">Bons pronostics</th>
            <th scope="col" class="r">Points</th>
          </tr>
        </thead>
        <tbody>
          {#each top as row (row.userId)}
            <tr>
              <td class="mono">{row.rank}</td>
              <td>
                {row.name}
                {#if row.userId === session.user?.uid}<span class="tag tag-mine">Toi</span>{/if}
              </td>
              <td class="r mono">{fr(row.correct)}</td>
              <td class="r mono">{fr(row.points)}</td>
            </tr>
          {:else}
            <tr><td colspan="4" class="muted">Pas encore de points.</td></tr>
          {/each}
        </tbody>
      </table>
    </div>
  </div>
  <aside class="promise" aria-labelledby="h-promise">
    <h3 id="h-promise">Ici, on joue pour la gloire</h3>
    <ul>
      <li>Des points et un classement. Jamais d’argent : ni mise, ni achat.</li>
      <li>Des questions Pick’em sur tout le tournoi : meilleur joueur, finaliste, oui ou non…</li>
      <li>Un dashboard en direct, à projeter dans la salle pendant le tournoi.</li>
    </ul>
    {#if !session.user}
      <a class="btn btn-primary" href="/inscription">Créer un compte</a>
    {/if}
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
    padding-top: var(--space-4);
  }

  .copy {
    display: grid;
    gap: var(--space-6);
    min-width: 0;
  }

  h1 {
    margin: 0;
    font-size: clamp(3rem, 7vw, 5.75rem);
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

  figcaption {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
  }

  figcaption a,
  .empty a {
    color: var(--color-text);
  }

  .empty {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-6);
    border: var(--border) solid var(--color-line);
    background: var(--pattern-locked);
  }

  .empty p {
    margin: 0;
    font: 800 var(--text-xl) / 1.05 var(--font-display);
    text-transform: uppercase;
  }

  .steps {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    margin: 0;
    padding: 0;
    border-left: var(--border) solid var(--color-line);
    list-style: none;
  }

  .steps > li {
    min-width: 0;
    border-right: var(--border) solid var(--color-line);
    border-bottom: var(--border) solid var(--color-line);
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

  .split > * {
    min-width: 0;
  }

  .split {
    display: grid;
    grid-template-columns: 1.4fr 1fr;
    gap: var(--space-12);
    align-items: start;
  }

  .r {
    text-align: right;
  }

  td .tag {
    margin-left: var(--space-2);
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
    content: '■' / '';
    color: var(--color-accent-text);
  }

  .promise .btn {
    justify-self: start;
  }

  @media (max-width: 900px) {
    .hero,
    .split,
    .steps {
      grid-template-columns: 1fr;
    }
  }
</style>
