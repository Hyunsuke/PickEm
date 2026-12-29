<!-- Badges gagnés par un pronostiqueur, avec le nombre de fois. -->
<script lang="ts">
  import { earnedBadges, type BadgeCounts } from '#lib/badges.ts';

  let { counts, empty }: { counts: BadgeCounts | undefined; empty: string } = $props();
  const badges = $derived(earnedBadges(counts));
</script>

{#if badges.length === 0}
  <p>{empty}</p>
{:else}
  <ul>
    {#each badges as badge (badge.id)}
      <li>
        <strong class="tag">{badge.title}{badge.count > 1 ? ` × ${badge.count}` : ''}</strong>
        {badge.description}
      </li>
    {/each}
  </ul>
{/if}

<style>
  ul {
    margin: 0 0 var(--space-4);
    padding: 0;
    list-style: none;
  }
  li {
    padding: var(--space-2) 0;
    border-bottom: var(--border) solid var(--color-line);
  }
</style>
