<script lang="ts">
  import { formatCountdown, isUrgent } from './countdown.ts';

  // `until` = heure de verrouillage. Le vrai verrouillage est décidé par le serveur :
  // ce compte à rebours ne sert qu'à l'affichage.
  let { until }: { until: Date } = $props();

  let now = $state(Date.now());

  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(timer);
  });

  const remaining = $derived(until.getTime() - now);
  const text = $derived(formatCountdown(remaining));
</script>

<!-- aria-live désactivé : un lecteur d'écran n'annonce pas chaque seconde -->
<time
  class="countdown mono"
  class:urgent={isUrgent(remaining)}
  datetime={until.toISOString()}
  aria-live="off"
>
  {text ?? 'Verrouillé'}
</time>

<style>
  .countdown {
    font-size: 1.375rem;
    font-weight: 600;
    line-height: 1;
  }

  .urgent {
    color: var(--color-accent-text);
  }
</style>
