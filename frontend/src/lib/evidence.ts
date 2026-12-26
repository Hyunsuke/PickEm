// Pièce jointe d'un litige : vérification avant envoi et lecture du fichier.
// Mêmes limites que l'API (backend/src/tournaments/evidence.ts).
import { apiFile } from '#lib/api.ts';

export const EVIDENCE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
export const EVIDENCE_MAX_BYTES = 500 * 1024;
/** Valeur de l'attribut `accept` du champ fichier. */
export const EVIDENCE_ACCEPT = '.png,.jpg,.jpeg,.webp,.pdf';

/** Message d'erreur pour ce fichier, ou '' s'il est accepté. */
export function evidenceError(file: { type: string; size: number }) {
  if (!EVIDENCE_TYPES.includes(file.type)) {
    return 'Format non accepté : choisissez une image PNG, JPEG ou WebP, ou un PDF.';
  }
  if (file.size === 0) return 'Ce fichier est vide : choisissez-en un autre.';
  if (file.size > EVIDENCE_MAX_BYTES) {
    return `Fichier trop lourd (${Math.ceil(file.size / 1024)} Ko) : 500 Ko maximum. Réduisez la capture ou recadrez-la.`;
  }
  return '';
}

/** Fichier au format attendu par l'API : nom, type et contenu en base64. */
export function readEvidence(file: File): Promise<{ name: string; type: string; data: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    // Le résultat est « data:<type>;base64,<contenu> » : on garde le contenu.
    reader.onload = () =>
      resolve({
        name: file.name,
        type: file.type,
        data: String(reader.result).split(',')[1] ?? '',
      });
    reader.onerror = () => reject(new Error('Lecture du fichier impossible, réessayez.'));
    reader.readAsDataURL(file);
  });
}

/** Taille lisible, ex. « 120 Ko ». */
export const formatSize = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} Ko`;

/** Télécharge la pièce jointe d'un litige (réservée à l'admin et aux joueurs du match). */
export async function downloadEvidence(tournamentId: string, matchId: string, name: string) {
  const blob = await apiFile(`/tournaments/${tournamentId}/matches/${matchId}/dispute/evidence`);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}
