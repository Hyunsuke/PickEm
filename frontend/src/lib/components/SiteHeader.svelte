<!--
  En-tête commun NOSTRA : logo, navigation principale (et administration pour un admin),
  compte. La page en cours est signalée par aria-current (et un trait sodium).
  L'administration a sa propre ligne. Sur un écran étroit, la navigation passe sur sa propre ligne et défile horizontalement.
-->
<script lang="ts">
  import { page } from '$app/state';
  import { signOut } from 'firebase/auth';
  import Logo from '#lib/brand/Logo.svelte';
  import { auth } from '#lib/firebase.ts';
  import { session } from '#lib/session.svelte.ts';

  const links = $derived([
    { href: '/tournois', label: 'Tournois' },
    { href: '/classements', label: 'Classements' },
    ...(session.user ? [{ href: '/groupes', label: 'Groupes' }] : []),
    ...(session.user ? [{ href: '/notifications', label: 'Notifications' }] : []),
  ]);
  const adminLinks = [
    { href: '/admin/tournois', label: 'Gérer les tournois' },
    { href: '/admin/jeux', label: 'Jeux' },
    { href: '/admin/imports', label: 'Importer de start.gg' },
    { href: '/admin/comptes', label: 'Comptes' },
    { href: '/admin/journal', label: 'Journal' },
  ];

  // Page en cours : le lien exact ou une de ses sous-pages (/tournois/abc → Tournois).
  const current = (href: string) =>
    page.url.pathname === href || page.url.pathname.startsWith(`${href}/`) ? 'page' : undefined;
</script>

<header class="site">
  <div class="wrap bar">
    <a class="logo" href="/" aria-label="NOSTRA, accueil" aria-current={current('/')}>
      <Logo label={null} width={120} />
    </a>

    <nav aria-label="Navigation principale">
      <ul>
        {#each links as link (link.href)}
          <li><a href={link.href} aria-current={current(link.href)}>{link.label}</a></li>
        {/each}
      </ul>
    </nav>

    <div class="account">
      {#if session.user}
        <a class="btn btn-sm" href="/profil" aria-current={current('/profil')}>Mon profil</a>
        <button type="button" class="secondary btn-sm" onclick={() => signOut(auth)}>
          Se déconnecter
        </button>
      {:else if session.ready}
        <a class="btn btn-sm" href="/connexion" aria-current={current('/connexion')}>Se connecter</a
        >
        <!-- Sur mobile, l'inscription reste accessible depuis la page de connexion et l'accueil. -->
        <a
          class="btn btn-sm btn-primary signup"
          href="/inscription"
          aria-current={current('/inscription')}>Créer un compte</a
        >
      {/if}
    </div>
  </div>

  <!-- Administration sur sa propre ligne : tous les liens restent visibles. -->
  {#if session.role === 'admin'}
    <div class="admin">
      <nav class="wrap" aria-label="Administration">
        <span class="tag" aria-hidden="true">Admin</span>
        <ul>
          {#each adminLinks as link (link.href)}
            <li><a href={link.href} aria-current={current(link.href)}>{link.label}</a></li>
          {/each}
        </ul>
      </nav>
    </div>
  {/if}
</header>

<style>
  .site {
    border-bottom: var(--border) solid var(--color-line);
    background: var(--color-bg);
  }

  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-6);
    min-height: 68px;
  }

  .logo {
    flex: none;
    padding-block: var(--space-2);
    color: var(--color-text);
  }

  nav {
    display: flex;
    align-items: center;
    gap: var(--space-2);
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
    font: 600 0.8125rem / 1.2 var(--font-mono);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    text-decoration: none;
    white-space: nowrap;
  }

  nav a:hover {
    color: var(--color-text);
  }

  nav a[aria-current='page'] {
    color: var(--color-text);
    box-shadow: inset 0 -3px 0 var(--color-accent);
  }

  .admin {
    border-top: var(--border) solid var(--color-line);
    background: var(--color-surface);
  }

  .account {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin-left: auto;
  }

  .account .btn[aria-current='page'] {
    background: var(--color-text);
    color: var(--color-bg);
  }

  /* Écran étroit : la navigation passe sur sa propre ligne et défile horizontalement */
  @media (max-width: 1000px) {
    .bar {
      flex-wrap: wrap;
      row-gap: 0;
    }

    nav {
      width: 100%;
      overflow-x: auto;
    }

    .bar nav {
      order: 3;
      border-top: var(--border) solid var(--color-line);
    }

    nav > * {
      flex: none;
    }
  }

  @media (max-width: 520px) {
    .bar {
      gap: var(--space-3);
    }

    .logo :global(svg) {
      width: 88px;
    }

    .signup {
      display: none;
    }
  }
</style>
