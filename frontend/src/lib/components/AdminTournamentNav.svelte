<!-- Navigation entre les pages d'administration d'un tournoi. -->
<script lang="ts">
  import { page } from '$app/state';

  let { id, name }: { id: string; name: string } = $props();

  const links = $derived([
    { href: `/admin/tournois/${id}`, label: 'Configuration' },
    { href: `/admin/tournois/${id}/participants`, label: 'Participants' },
    { href: `/admin/tournois/${id}/matchs`, label: 'Matchs et litiges' },
    { href: `/admin/tournois/${id}/import`, label: 'Import de fichier' },
    { href: `/admin/pickem/${id}`, label: "Pick'em" },
    { href: `/admin/pronostics/${id}`, label: 'Barème des pronostics' },
    { href: `/tournois/${id}`, label: 'Page publique' },
    { href: `/dashboard/${id}`, label: 'Dashboard' },
  ]);
</script>

<nav class="card" aria-label="Administration de {name}">
  <ul>
    {#each links as link (link.href)}
      <li>
        <a href={link.href} aria-current={page.url.pathname === link.href ? 'page' : undefined}
          >{link.label}</a
        >
      </li>
    {/each}
  </ul>
</nav>

<style>
  nav {
    padding-block: var(--space-2);
  }
  ul {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  a {
    display: block;
    padding: var(--space-2) var(--space-3);
    color: var(--color-text-muted);
    font: 600 0.8125rem / 1.2 var(--font-mono);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    text-decoration: none;
  }
  a:hover {
    color: var(--color-text);
  }
  [aria-current='page'] {
    color: var(--color-text);
    box-shadow: inset 0 -3px 0 var(--color-accent);
  }
</style>
