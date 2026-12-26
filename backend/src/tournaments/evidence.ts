// Pièce jointe d'un litige (capture d'écran, photo, PDF).
//
// Le projet Firebase n'a pas de stockage de fichiers (Cloud Storage demande l'offre payante) :
// le fichier est donc gardé dans Firestore, encodé en base64, dans la collection
// `disputeEvidence`. Cette collection n'est lisible par aucun client (firestore.rules) :
// le fichier ne sort que par l'API, pour l'admin et les participants du match.

import { z } from 'zod';
import { HttpError } from '../errors.js';
import { db } from '../firebase.js';

export const EVIDENCE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
// 500 Ko : une fois encodé en base64, le document reste sous la limite de 1 Mo de Firestore.
export const EVIDENCE_MAX_BYTES = 500 * 1024;

/** Fichier envoyé par le client : nom, type et contenu en base64. */
export const evidenceFileSchema = z.object({
  name: z.string().trim().min(1, 'Nom de fichier manquant').max(120),
  type: z.enum(EVIDENCE_TYPES, { error: 'Format accepté : image PNG, JPEG, WebP ou PDF' }),
  data: z.string().min(1, 'Fichier vide'),
});

export type EvidenceFileInput = z.infer<typeof evidenceFileSchema>;

/** Ce qui est gardé dans le litige (pas le contenu, seulement de quoi le décrire). */
export interface EvidenceFileInfo {
  id: string;
  name: string;
  type: string;
  size: number;
}

/** Enregistre le fichier et renvoie sa description. 400 s'il est vide ou trop lourd. */
export async function saveEvidence(
  file: EvidenceFileInput,
  context: { tournamentId: string; matchId: string; uploadedBy: string },
): Promise<EvidenceFileInfo> {
  const size = Buffer.from(file.data, 'base64').length;
  if (size === 0) {
    throw new HttpError(400, 'Fichier vide ou illisible', { evidenceFile: 'Fichier vide' });
  }
  if (size > EVIDENCE_MAX_BYTES) {
    throw new HttpError(400, 'Fichier trop lourd : 500 Ko maximum (réduisez la capture)', {
      evidenceFile: '500 Ko maximum',
    });
  }
  const ref = db.collection('disputeEvidence').doc();
  await ref.set({
    ...context,
    name: file.name,
    type: file.type,
    size,
    data: file.data,
    at: new Date(),
  });
  return { id: ref.id, name: file.name, type: file.type, size };
}

/** Contenu du fichier, pour le renvoyer au client. */
export async function readEvidence(id: string) {
  const data = (await db.collection('disputeEvidence').doc(id).get()).data();
  if (!data) throw new HttpError(404, 'Pièce jointe introuvable');
  return Buffer.from(String(data.data), 'base64');
}

/** Supprime une pièce jointe (litige remplacé, ou litige qui n'a pas pu être enregistré). */
export async function deleteEvidence(id: string) {
  await db.collection('disputeEvidence').doc(id).delete();
}
