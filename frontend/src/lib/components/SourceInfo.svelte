<!--
  Pour un tournoi importé : lien obligatoire vers la source (règle d'or n° 3)
  et état de la synchronisation (mode dégradé si la source ne répond pas).
  À afficher sur toute page qui montre un tournoi importé.
-->
<script lang="ts">
  import { formatDate, SOURCE_LABELS, type Tournament } from '#lib/types.ts';

  let { tournament }: { tournament: Tournament } = $props();
  const sourceName = $derived(SOURCE_LABELS[tournament.source] ?? tournament.source);
</script>

{#if tournament.readOnly}
  <section class="card" aria-labelledby="source-title">
    <h2 id="source-title">Source des données</h2>
    <p>
      Tournoi importé en lecture seule : les résultats viennent de {sourceName}.
      {#if tournament.sourceUrl}
        <a href={tournament.sourceUrl} target="_blank" rel="noopener noreferrer">
          Voir le tournoi d’origine sur {sourceName} (nouvel onglet)
        </a>
      {/if}
    </p>
    <p role="status" class={tournament.syncError ? 'notice' : 'muted'}>
      {#if tournament.syncError}
        ⚠ {sourceName} est indisponible pour le moment : les données affichées datent du
        {formatDate(tournament.lastSyncedAt)}. Nouvelle tentative automatique dans quelques minutes.
      {:else}
        Dernière mise à jour : {formatDate(tournament.lastSyncedAt)}.
      {/if}
    </p>
  </section>
{/if}
