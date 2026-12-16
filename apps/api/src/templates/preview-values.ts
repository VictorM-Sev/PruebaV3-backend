/**
 * Valores de ejemplo de la vista previa (ticket TPL-02).
 *
 * La plantilla guarda los textos con marcadores `{{nombre}}`. La vista previa no
 * genera ningún archivo: devuelve los valores para que el cliente sustituya los
 * marcadores y muestre cómo queda el certificado antes de emitirlo.
 */

/** Marcadores reconocidos por el editor de plantillas y su valor de ejemplo. */
const SAMPLE_VALUES: Record<string, string> = {
  participantName: 'Ana Pérez',
  studentName: 'Ana Pérez',
  programName: 'Técnico en Enfermería',
  academicArea: 'Área de Salud',
  campusName: 'Campus Central',
  grade: '95',
  duration: '1.200 horas',
  folio: 'CAP-2026-000123',
  issueDate: '2026-12-15',
  description: 'Certificado de ejemplo emitido por el SIGCE.',
  verificationUrl: 'https://sigce.example/verificar/CAP-2026-000123',
  qrCode: 'https://sigce.example/verificar/CAP-2026-000123',
  signer1_Name: 'María Gómez',
  signer1_Title: 'Directora Académica',
  signer2_Name: 'Carlos Ruiz',
  signer2_Title: 'Coordinador Académico',
};

/** `{{nombre}}`, con espacios opcionales dentro de las llaves. */
const MARKER = /\{\{\s*([A-Za-z0-9_.]+)\s*\}\}/g;

/** Elemento de plantilla con lo mínimo que mira la vista previa. */
export interface PreviewElement {
  type: string;
  text?: string;
}

/**
 * Marcadores usados en los textos de la plantilla: sin repetir y en orden de
 * aparición. Solo los elementos TEXT pueden llevar marcadores.
 */
export function markersIn(elements: PreviewElement[]): string[] {
  const found = new Set<string>();

  for (const element of elements) {
    if (element.type !== 'TEXT' || !element.text) {
      continue;
    }

    for (const match of element.text.matchAll(MARKER)) {
      found.add(match[1]);
    }
  }

  return [...found];
}

/** Valor de ejemplo de un marcador; si no está en el catálogo, se dice cuál es. */
export function sampleValue(marker: string): string {
  return SAMPLE_VALUES[marker] ?? `Ejemplo de ${marker}`;
}

/** Un valor de ejemplo por cada marcador que usa la plantilla. */
export function sampleValuesFor(elements: PreviewElement[]): Record<string, string> {
  return Object.fromEntries(markersIn(elements).map((marker) => [marker, sampleValue(marker)]));
}
