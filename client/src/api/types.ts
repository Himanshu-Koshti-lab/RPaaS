/** ServiceNow field returned with sysparm_display_value=all */
export type SnField = { value: string; display_value: string };
export type SnRecord = Record<string, SnField>;

export type User = { email: string; name: string; snUserSysId: string };
export type Paged<T> = { items: T[]; total: number };
export type Choice = { value: string; label: string };
export type JournalEntry = SnRecord;
