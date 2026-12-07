<script lang="ts">
  let { id, title, link }: { id: string; title: string; link?: { href: string; label: string } } =
    $props();
</script>

<div class="section-head">
  <h2 {id}>{title}</h2>
  {#if link}<a href={link.href}>{link.label} →</a>{/if}
</div>

<style>
  .section-head {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: var(--space-4);
    padding-bottom: var(--space-3);
    border-bottom: var(--border) solid var(--color-text);
  }

  h2 {
    margin: 0;
    font-size: var(--text-xl);
  }

  a {
    color: var(--color-text-muted);
    font: 600 0.75rem / 1 var(--font-mono);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    white-space: nowrap;
  }
</style>
