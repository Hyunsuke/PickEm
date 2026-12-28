<script lang="ts">
  // Carte d'un match : équipes, scores, répartition du public, ton pronostic, verrouillage.
  import LockIcon from '#lib/brand/LockIcon.svelte';
  import type { CardMatch } from './match-card.ts';

  let { match, compact = false }: { match: CardMatch; compact?: boolean } = $props();

  // La barre part de la gauche : elle montre la part de la première équipe.
  const firstCrowd = $derived(match.teams[0]?.crowd);
  const summary = $derived(
    match.teams
      .map((team) => (team.score === null ? team.name : `${team.name} ${team.score}`))
      .join(' contre ') + (match.pick ? `, ton pronostic ${match.pick}` : ''),
  );
</script>

<article class="match" class:compact aria-label={summary}>
  <div class="head">
    <span class="label">{match.label}</span>
    {#if match.live}<span class="live">{compact ? 'Live' : 'En direct'}</span>{/if}
  </div>

  <!-- Clé = position : deux équipes peuvent porter le même nom. -->
  {#each match.teams as team, index (index)}
    <div class="team" class:pick={team.name === match.pick}>
      <span class="name">
        {team.name}
        {#if team.name === match.pick}<span class="tag tag-mine"
            >{compact ? 'Toi' : 'Ton prono'}</span
          >{/if}
      </span>
      {#if team.crowd !== undefined}<span class="crowd-pct mono">{team.crowd} %</span>{/if}
      <span class="score mono">{team.score ?? '–'}</span>
    </div>
    {#if index === 0 && firstCrowd !== undefined}
      <div class="crowd" aria-hidden="true"><i style:width="{firstCrowd}%"></i></div>
    {/if}
  {/each}

  <div class="foot" class:locked={match.footer.locked}>
    <span>
      {#if match.footer.locked}<LockIcon />{/if}
      {match.footer.left}
    </span>
    <span class="mono">{match.footer.right}</span>
  </div>
</article>

<style>
  .match {
    border: var(--border) solid var(--color-line);
    background: var(--color-surface);
    min-width: 0;
  }

  .head,
  .foot {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
  }

  .head {
    border-bottom: var(--border) solid var(--color-line);
  }

  .team {
    display: grid;
    grid-template-columns: 1fr auto 48px;
    gap: var(--space-3);
    align-items: center;
    padding: var(--space-3) var(--space-4);
  }

  .team + .team {
    border-top: var(--border) solid var(--color-line);
  }

  .team.pick {
    box-shadow: inset 6px 0 0 var(--color-accent);
  }

  .name {
    min-width: 0;
    overflow-wrap: anywhere;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    font: 800 1.75rem / 1 var(--font-display);
    text-transform: uppercase;
  }

  .score {
    font-size: 1.75rem;
    font-weight: 600;
    text-align: right;
  }

  .crowd-pct {
    font-size: 0.8125rem;
    color: var(--color-text-muted);
  }

  .crowd {
    display: flex;
    height: 8px;
    margin: 0 var(--space-4) var(--space-3);
    background: var(--color-line);
  }

  .crowd i {
    background: var(--color-text);
  }

  .foot {
    border-top: var(--border) solid var(--color-line);
    font: 600 0.8125rem / 1 var(--font-mono);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .foot.locked {
    background: var(--pattern-locked);
  }

  .compact .name,
  .compact .score {
    font-size: 1.375rem;
  }

  .compact .team {
    grid-template-columns: 1fr 40px;
  }
</style>
