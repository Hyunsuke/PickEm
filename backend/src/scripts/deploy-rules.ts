// Déploie firestore.rules (racine du dépôt) sur le projet Firebase.
// Usage : npm run deploy-rules
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { getSecurityRules } from 'firebase-admin/security-rules';
import '../firebase.js';

const rules = readFileSync(new URL('../../../firestore.rules', import.meta.url), 'utf8');
await getSecurityRules().releaseFirestoreRulesetFromSource(rules);
console.log('Règles Firestore déployées.');
