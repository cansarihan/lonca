export const FORUM_TAGS = [
  { id: "feedback", label: "Feedback" },
  { id: "testing", label: "Testing" },
  { id: "code", label: "Code review" },
  { id: "design", label: "Design review" },
  { id: "show", label: "Show & tell" },
] as const;
export type ForumTagId = (typeof FORUM_TAGS)[number]["id"];
export const tagLabel = (id: string) => FORUM_TAGS.find((t) => t.id === id)?.label ?? id;
