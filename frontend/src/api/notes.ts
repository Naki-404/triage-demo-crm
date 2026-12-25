/** Client notes (routers/notes.py): GET AMV, POST AM. Note bodies are rendered only by features/clients/components/NotesList.tsx. */
import { get, post, type CallOptions } from "./client";
import type { Note } from "./types";

export function listNotes(clientId: number, opts?: CallOptions): Promise<Note[]> {
  return get<Note[]>(`/api/customers/${clientId}/notes`, undefined, opts);
}

export function createNote(clientId: number, body: string): Promise<Note> {
  return post<Note>(`/api/customers/${clientId}/notes`, { body });
}
