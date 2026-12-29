<!--
  Déclaration d'accessibilité (exigée par le sujet, sur le modèle du RGAA).
  À mettre à jour à chaque audit : docs/accessibilite/audit.md.
-->
<svelte:head>
  <title>Accessibilité – NOSTRA</title>
</svelte:head>

<h1>Déclaration d’accessibilité</h1>

<p>
  L’équipe de NOSTRA s’engage à rendre la plateforme accessible à toutes et à tous, quel que soit le
  handicap. Cette déclaration s’applique au site web de la plateforme.
</p>

<section class="card" aria-labelledby="etat">
  <h2 id="etat">État de conformité</h2>
  <p>
    La plateforme est <strong>partiellement conforme</strong> au niveau AA des WCAG 2.2 (équivalent RGAA),
    en raison des non-conformités et des tests manquants listés ci-dessous.
  </p>
</section>

<section class="card" aria-labelledby="resultats">
  <h2 id="resultats">Résultats des tests</h2>
  <p>
    Audits du 17 et du 19 décembre 2026, sur 24 pages (publiques et d’administration), dont les
    formulaires de pronostic et de Pick’em ouverts sur un tournoi en cours. Le 28 décembre 2026,
    après l’application de la charte graphique, l’audit automatique a été refait sur 37 pages
    (publiques, connectées et d’administration), en thème sombre et en thème clair. Il est rejoué à
    chaque modification du site :
  </p>
  <ul>
    <li>
      <strong>Tests automatiques</strong> (axe-core, critères WCAG 2.2 A et AA) : aucune erreur après
      corrections, contrastes compris dans les deux thèmes.
    </li>
    <li>
      <strong>Navigation au clavier</strong> : toutes les pages sont utilisables au clavier, avec un focus
      toujours visible et contrasté, et un lien « Aller au contenu ».
    </li>
    <li>
      <strong>Zoom à 200 %</strong> : aucune perte de contenu ni défilement horizontal de la page (les
      arbres défilent dans leur propre zone).
    </li>
    <li>
      <strong>Lecteur d’écran</strong> : parcours inscription, page d’un tournoi (titres, vue liste, tableaux),
      Pick’em et pronostics, dashboard en direct et administration. Les erreurs de saisie sont lues (le
      focus revient sur le champ concerné) et le dashboard annonce chaque résultat sans flot d’annonces.
    </li>
    <li>
      <strong>Arbres de tournoi</strong> : dans la vue graphique, chaque match est lu en une phrase
      : numéro, joueurs, score, vainqueur et, pour nos tournois, match suivant. Une
      <strong>vue liste</strong> équivalente reste proposée à côté.
    </li>
    <li>
      <strong>Animations</strong> : réduites quand l’utilisateur le demande (<code
        >prefers-reduced-motion</code
      >).
    </li>
  </ul>
</section>

<section class="card" aria-labelledby="limites">
  <h2 id="limites">Limites connues</h2>
  <ul>
    <li>
      Les parcours au <strong>lecteur d’écran</strong> ont été écoutés avec VoiceOver sur macOS le 19
      décembre 2026. Ils n’ont pas été réécoutés depuis l’application de la charte graphique, la nouvelle
      lecture des arbres et les nouvelles pages (groupes, classements, comptes, journal).
    </li>
    <li>
      Tournois importés de start.gg : la source n’indique pas le <strong>match suivant</strong>, il
      n’est donc ni dessiné ni lu.
    </li>
    <li>
      L’<strong>application mobile</strong> n’est pas encore auditée.
    </li>
  </ul>
</section>

<section class="card" aria-labelledby="actions">
  <h2 id="actions">Actions prévues</h2>
  <ul>
    <li>Nouvelle écoute des parcours avec VoiceOver, arbres et nouvelles pages compris.</li>
    <li>Audit de l’application mobile (VoiceOver ou TalkBack, texte dynamique, zones tactiles).</li>
    <li>
      Nouvel audit automatique à chaque évolution importante (<code>npm run audit:a11y</code>).
    </li>
  </ul>
</section>

<section class="card" aria-labelledby="technique">
  <h2 id="technique">Établissement de cette déclaration</h2>
  <ul>
    <li>Technologies : HTML, CSS, JavaScript (SvelteKit).</li>
    <li>
      Environnement de test : Google Chrome 159 sur macOS et Chromium 140 sous Linux, axe-core 4.14.
    </li>
    <li>Méthode et détail des résultats : rapport d’audit dans la documentation du projet.</li>
  </ul>
</section>

<section class="card" aria-labelledby="contact">
  <h2 id="contact">Retour d’information</h2>
  <p>
    Si vous ne parvenez pas à accéder à un contenu ou à un service, signalez-le en ouvrant une issue
    sur le
    <a href="https://github.com/Hyunsuke/PickEm/issues/new/choose">dépôt du projet</a> (modèle « Bug »,
    en précisant la page). Nous vous proposerons une alternative et corrigerons le problème.
  </p>
</section>
