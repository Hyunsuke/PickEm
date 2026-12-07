<script lang="ts">
  // En-tête commun NOSTRA. Pour l'instant utilisé par la maquette de l'accueil ;
  // il remplacera la navigation de +layout.svelte une fois validé par l'équipe.
  import Logo from '#lib/brand/Logo.svelte';
  import type { DemoUser } from './demo-data.ts';

  let { user = null }: { user?: DemoUser | null } = $props();

  const links = [
    { href: '/maquette/accueil', label: 'Accueil', current: true },
    { href: '/tournois', label: 'Tournois', current: false },
    { href: '/pronostics', label: 'Pronostics', current: false },
    { href: '/classements', label: 'Classements', current: false },
    { href: '/groupes', label: 'Groupes', current: false },
  ];
</script>

<a class="sr-only sr-only-focusable skip" href="#contenu">Aller au contenu</a>

<header class="site">
  <div class="wrap bar">
    <a class="logo" href="/maquette/accueil" aria-label="NOSTRA, accueil">
      <Logo label={null} />
    </a>

    <nav aria-label="Navigation principale">
      <ul>
        {#each links as link (link.label)}
          <li>
            <a href={link.href} aria-current={link.current ? 'page' : undefined}>{link.label}</a>
          </li>
        {/each}
      </ul>
    </nav>

    <div class="right">
      {#if user}
        <a class="me" href="/profil" aria-label="Mon profil, {user.points} points">
          <span class="pts mono">{user.points.toLocaleString('fr-FR')} pts</span>
          <span class="avatar" aria-hidden="true">{user.pseudo[0]}</span>
        </a>
      {:else}
        <a class="btn btn-sm secondary" href="/connexion">Se connecter</a>
        <a class="btn btn-sm btn-primary" href="/inscription">Créer un compte</a>
      {/if}
    </div>
  </div>
</header>

<style>
  .skip {
    padding: var(--space-2) var(--space-4);
    background: var(--color-accent);
    color: var(--color-on-accent);
  }

  .site {
    position: sticky;
    top: env(safe-area-inset-top, 0px);
    z-index: 5;
    border-bottom: var(--border) solid var(--color-line);
    background: var(--color-bg);
  }

  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    min-height: 68px;
  }

  .logo {
    color: var(--color-text);
  }

  ul {
    display: flex;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  nav a {
    display: block;
    padding: var(--space-3);
    color: var(--color-text-muted);
    font: 600 0.8125rem / 1 var(--font-mono);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    text-decoration: none;
  }

  nav a:hover {
    color: var(--color-text);
  }

  nav a[aria-current='page'] {
    color: var(--color-text);
    box-shadow: inset 0 -3px 0 var(--color-accent);
  }

  .right {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-left: auto;
  }

  .me {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: 6px 6px 6px var(--space-4);
    border: var(--border) solid var(--color-line);
    text-decoration: none;
  }

  .me:hover {
    border-color: var(--color-text);
  }

  .pts {
    font-size: 0.875rem;
    font-weight: 600;
  }

  .avatar {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    background: var(--color-accent);
    color: var(--color-on-accent);
    font: 800 1.125rem / 1 var(--font-display);
  }

  /* Écran étroit : la navigation passe sur sa propre ligne et défile horizontalement */
  @media (max-width: 900px) {
    .bar {
      flex-wrap: wrap;
      row-gap: 0;
    }

    nav {
      order: 3;
      width: 100%;
      overflow-x: auto;
      border-top: var(--border) solid var(--color-line);
    }

    ul {
      width: max-content;
    }
  }

  @media (max-width: 520px) {
    .bar {
      gap: var(--space-4);
    }

    .secondary,
    .pts {
      display: none;
    }
  }
</style>
