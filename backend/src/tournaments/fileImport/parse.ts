// Lecture d'un fichier d'import CSV ou JSON (fonctions pures).
// Format documenté dans docs/utilisateur/admin/importer-un-fichier.md.

export interface ImportError {
  /** Ligne du fichier CSV (1 = en-tête), ou position dans le JSON (ex. "results[2]"). */
  location: string;
  message: string;
}

export interface ParticipantRow {
  location: string;
  name: string;
  seed: number | null;
  members: string[];
  fields: Record<string, string>;
}

export interface ResultRow {
  location: string;
  phase: string;
  /** Duel : les deux participants, dans l'ordre des scores. */
  participants: string[];
  scores: [number, number] | null;
  /** FFA : noms dans l'ordre d'arrivée. */
  ranking: string[] | null;
}

export interface ParsedFile {
  participants: ParticipantRow[];
  results: ResultRow[];
  errors: ImportError[];
}

/** Découpe un CSV (séparateur virgule ou point-virgule, guillemets "…" acceptés). */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const separator =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const char = clean[i]!;
    if (quoted) {
      if (char === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === separator) {
      row.push(cell.trim());
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows;
}

const list = (value: string | undefined) =>
  (value ?? '')
    .split('|')
    .map((item) => item.trim())
    .filter(Boolean);

const toInt = (
  value: string | undefined,
  location: string,
  label: string,
  errors: ImportError[],
) => {
  if (value === undefined || value === '') return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) {
    errors.push({
      location,
      message: `${label} : « ${value} » n’est pas un nombre entier positif`,
    });
    return null;
  }
  return number;
};

/**
 * CSV : une ligne d'en-tête, puis une ligne par participant ou par résultat (colonne `type`).
 * Colonnes : type, name, seed, members, phase, participant1, participant2, score1, score2,
 * ranking, et field:<clé> pour les champs personnalisés. Les listes (members, ranking)
 * sont séparées par « | ».
 */
export function parseCsvImport(text: string): ParsedFile {
  const rows = parseCsv(text).filter((row) => row.some((cell) => cell !== ''));
  const errors: ImportError[] = [];
  const participants: ParticipantRow[] = [];
  const results: ResultRow[] = [];
  if (rows.length < 2) {
    return {
      participants,
      results,
      errors: [
        {
          location: 'fichier',
          message: 'Fichier vide : une ligne d’en-tête puis au moins une ligne',
        },
      ],
    };
  }
  const header = rows[0]!.map((h) => h.toLowerCase());
  if (!header.includes('type')) {
    errors.push({ location: 'ligne 1', message: 'Colonne « type » manquante dans l’en-tête' });
    return { participants, results, errors };
  }

  rows.slice(1).forEach((cells, index) => {
    const location = `ligne ${index + 2}`;
    const get = (column: string) => cells[header.indexOf(column)];
    const type = (get('type') ?? '').toLowerCase();
    if (type === 'participant') {
      const name = get('name') ?? '';
      if (!name)
        errors.push({
          location,
          message: 'Colonne « name » vide : indiquez le nom du participant',
        });
      const fields: Record<string, string> = {};
      header.forEach((column, i) => {
        if (column.startsWith('field:') && cells[i]) fields[column.slice(6)] = cells[i]!;
      });
      participants.push({
        location,
        name,
        seed: toInt(get('seed'), location, 'seed', errors),
        members: list(get('members')),
        fields,
      });
    } else if (type === 'result') {
      const ranking = list(get('ranking'));
      const pair = [get('participant1') ?? '', get('participant2') ?? ''].filter(Boolean);
      const score1 = toInt(get('score1'), location, 'score1', errors);
      const score2 = toInt(get('score2'), location, 'score2', errors);
      if (ranking.length === 0 && (pair.length !== 2 || score1 === null || score2 === null)) {
        errors.push({
          location,
          message:
            'Résultat incomplet : participant1, participant2, score1 et score2 (ou ranking pour une FFA)',
        });
        return;
      }
      results.push({
        location,
        phase: get('phase') ?? '',
        participants: ranking.length > 0 ? ranking : pair,
        scores: ranking.length > 0 ? null : [score1!, score2!],
        ranking: ranking.length > 0 ? ranking : null,
      });
    } else {
      errors.push({
        location,
        message: `Type « ${get('type') ?? ''} » inconnu : participant ou result`,
      });
    }
  });
  return { participants, results, errors };
}

/** JSON : { participants: [...], results: [...] } (voir la documentation). */
export function parseJsonImport(text: string): ParsedFile {
  const errors: ImportError[] = [];
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return {
      participants: [],
      results: [],
      errors: [{ location: 'fichier', message: `JSON invalide : ${(error as Error).message}` }],
    };
  }
  const root = (data ?? {}) as { participants?: unknown; results?: unknown };
  const participants: ParticipantRow[] = [];
  const results: ResultRow[] = [];

  const asArray = (value: unknown, key: string) => {
    if (value === undefined) return [];
    if (!Array.isArray(value)) {
      errors.push({ location: key, message: `« ${key} » doit être une liste` });
      return [];
    }
    return value as Record<string, unknown>[];
  };

  asArray(root.participants, 'participants').forEach((item, i) => {
    const location = `participants[${i}]`;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!name) errors.push({ location, message: '« name » manquant' });
    const seed = item.seed ?? null;
    if (seed !== null && (!Number.isInteger(seed) || (seed as number) < 1)) {
      errors.push({ location, message: '« seed » doit être un entier positif' });
    }
    const members = Array.isArray(item.members) ? item.members.map(String) : [];
    const fields = Object.fromEntries(
      Object.entries((item.fields as Record<string, unknown>) ?? {}).map(([k, v]) => [
        k,
        String(v),
      ]),
    );
    participants.push({
      location,
      name,
      seed: Number.isInteger(seed) ? (seed as number) : null,
      members,
      fields,
    });
  });

  asArray(root.results, 'results').forEach((item, i) => {
    const location = `results[${i}]`;
    const phase = typeof item.phase === 'string' ? item.phase : '';
    if (Array.isArray(item.ranking)) {
      const ranking = item.ranking.map(String);
      results.push({ location, phase, participants: ranking, scores: null, ranking });
      return;
    }
    const pair = Array.isArray(item.participants) ? item.participants.map(String) : [];
    const scores = Array.isArray(item.scores) ? item.scores : [];
    if (
      pair.length !== 2 ||
      scores.length !== 2 ||
      !scores.every((s) => Number.isInteger(s) && s >= 0)
    ) {
      errors.push({
        location,
        message: 'Attendu : participants (2 noms) et scores (2 entiers), ou ranking',
      });
      return;
    }
    results.push({
      location,
      phase,
      participants: pair,
      scores: [scores[0], scores[1]],
      ranking: null,
    });
  });
  return { participants, results, errors };
}
