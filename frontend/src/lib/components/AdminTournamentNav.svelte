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
  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  [aria-current='page'] {
    font-weight: 700;
    text-decoration: none;
  }
</style>
