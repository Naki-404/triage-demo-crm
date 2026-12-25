/** Study groups, lessons and the timetable (routers/schedule.py). */
import { del, get, patch, post, put, type CallOptions } from "./client";
import type { Enrollment, Group, GroupCreate, GroupDetail, GroupMember, GroupPatch, Lesson, LessonPatch, LessonSeriesIn } from "./types";

/** Lessons between two Almaty dates, both included. */
export function listLessons(from: string, to: string, opts?: CallOptions): Promise<Lesson[]> {
  return get<Lesson[]>("/api/schedule", { from, to }, opts);
}

export function listGroups(query: { course_id?: number; include_closed?: boolean } = {}, opts?: CallOptions): Promise<Group[]> {
  return get<Group[]>("/api/groups", query, opts);
}

export function getGroup(id: number, opts?: CallOptions): Promise<GroupDetail> {
  return get<GroupDetail>(`/api/groups/${id}`, undefined, opts);
}

/** Groups and lessons are changed by administrators. */
export function createGroup(body: GroupCreate): Promise<Group> {
  return post<Group>("/api/groups", body);
}

export function updateGroup(id: number, body: GroupPatch): Promise<Group> {
  return patch<Group>(`/api/groups/${id}`, body);
}

export function addLessons(groupId: number, body: LessonSeriesIn): Promise<Lesson[]> {
  return post<Lesson[]>(`/api/groups/${groupId}/lessons`, body);
}

export function updateLesson(id: number, body: LessonPatch): Promise<Lesson> {
  return patch<Lesson>(`/api/lessons/${id}`, body);
}

export function deleteLesson(id: number): Promise<void> {
  return del(`/api/lessons/${id}`);
}

/** Enrollments on the group's course without a group (AM; a manager gets own clients only). */
export function listCandidates(groupId: number, opts?: CallOptions): Promise<GroupMember[]> {
  return get<GroupMember[]>(`/api/groups/${groupId}/candidates`, undefined, opts);
}

/** Seat, move, or with null remove (AM). */
export function setEnrollmentGroup(enrollmentId: number, groupId: number | null): Promise<Enrollment> {
  return put<Enrollment>(`/api/enrollments/${enrollmentId}/group`, { group_id: groupId });
}
