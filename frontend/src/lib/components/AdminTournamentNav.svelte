<!--
  En-tête des pages d'administration d'un tournoi : son nom et son état, le titre de la page,
  puis le menu du tournoi. Un tournoi importé n'a que les pages qui le concernent.
-->
<script lang="ts">
  import { page } from '$app/state';
  import { SOURCE_LABELS, STATUS_LABELS, type Tournament } from '#lib/types.ts';

  let { tournament, title }: { tournament: Tournament; title: string } = $props();

  const links = $derived.by(() => {
    const { id, readOnly } = tournament;
    return [
      ...(readOnly
        ? []
        : [
            { href: `/admin/tournois/${id}`, label: 'Configuration' },
            { href: `/admin/tournois/${id}/participants`, label: 'Participants' },
            { href: `/admin/tournois/${id}/matchs`, label: 'Matchs et litiges' },
            { href: `/admin/tournois/${id}/import`, label: 'Import de fichier' },
          ]),
      { href: `/admin/pickem/${id}`, label: "Pick'em" },
      { href: `/admin/pronostics/${id}`, label: 'Pronostics' },
      { href: `/tournois/${id}`, label: 'Page publique' },
      { href: `/dashboard/${id}`, label: 'Dashboard' },
    ];
  });
</script>

<div class="context">
  <span class="label">{tournament.name}</span>
  {#if tournament.isTemplate}
    <span class="tag">Modèle</span>
  {:else if tournament.status === 'ongoing'}
    <span class="live">En direct</span>
  {:else}
    <span class="tag">{STATUS_LABELS[tournament.status]}</span>
  {/if}
  {#if tournament.readOnly}
    <span class="tag">{SOURCE_LABELS[tournament.source] ?? tournament.source}</span>
  {/if}
</div>
<h1>{title}</h1>

<nav aria-label="Administration de {tournament.name}">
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
  .context {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    margin-bottom: var(--space-3);
  }
  nav {
    margin-bottom: var(--space-6);
    border-block: var(--border) solid var(--color-line);
  }
  ul {
    display: flex;
    flex-wrap: wrap;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  a {
    display: block;
    padding: var(--space-3);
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
