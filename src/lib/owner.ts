import type { DocumentItem, Teacher } from './types';

/** Label used when a document has no owner at all. */
export const NO_OWNER = 'Tanpa pemilik';

/** Cached id → name lookup; rebuild only when the teacher list changes. */
export function teacherNameMap(teachers: Teacher[]): Map<string, string> {
  return new Map(teachers.map((t) => [t.id, t.name]));
}

/**
 * Display name for a document owner.
 *
 * Order: current teacher list → the snapshot stored on the document →
 * `NO_OWNER`. The snapshot is what keeps old documents readable after their
 * teacher row is deleted.
 */
export function ownerOf(doc: DocumentItem, names: Map<string, string>): string {
  if (doc.teacherId && names.has(doc.teacherId)) return names.get(doc.teacherId) as string;
  const snapshot = doc.teacherName?.trim();
  if (snapshot) return snapshot;
  return NO_OWNER;
}

/** Documents that still point at a given teacher. */
export function docsOwnedBy(docs: DocumentItem[], teacherId: string): DocumentItem[] {
  return teacherId ? docs.filter((d) => d.teacherId === teacherId) : [];
}
