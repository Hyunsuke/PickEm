// Liste des connecteurs disponibles. Pour en ajouter un : une ligne dans CONNECTORS.

import { createStartggConnector } from './startgg/index.js';
import type { Connector } from './types.js';

const CONNECTORS: Record<string, () => Connector> = {
  startgg: () => createStartggConnector(process.env.STARTGG_API_TOKEN),
};

// Une seule instance par connecteur, pour que la limite de requêtes soit partagée.
const instances = new Map<string, Connector>();

/** Renvoie le connecteur de cette source, ou undefined s'il n'existe pas. */
export function getConnector(source: string): Connector | undefined {
  const create = CONNECTORS[source];
  if (!create) return undefined;
  if (!instances.has(source)) instances.set(source, create());
  return instances.get(source);
}
