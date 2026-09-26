import { type Message } from '@patudos/shared';

export interface DayLabels {
  today: string;
  yesterday: string;
  /** Label for older days (e.g. "20 de setembro"). */
  date: (day: Date) => string;
}

export interface DaySection {
  /** Local calendar day, `YYYY-MM-DD`. */
  key: string;
  title: string;
  /** Newest first, like the API pages. */
  data: Message[];
}

export type ChatItem =
  { kind: 'message'; key: string; message: Message } | { kind: 'day'; key: string; title: string };

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Newest-first messages → one section per local calendar day, newest day first. */
export function groupByDay(messages: Message[], now: Date, labels: DayLabels): DaySection[] {
  const today = dayKey(now);
  const yesterdayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterday = dayKey(yesterdayDate);
  const sections: DaySection[] = [];
  for (const message of messages) {
    const date = new Date(message.createdAt);
    const key = dayKey(date);
    const last = sections[sections.length - 1];
    if (last && last.key === key) {
      last.data.push(message);
      continue;
    }
    const title =
      key === today ? labels.today : key === yesterday ? labels.yesterday : labels.date(date);
    sections.push({ key, title, data: [message] });
  }
  return sections;
}

/**
 * Flat rows for an inverted FlatList: each day's messages (newest first) followed by its
 * separator, which the inversion draws above them.
 */
export function toChatItems(sections: DaySection[]): ChatItem[] {
  return sections.flatMap((section) => [
    ...section.data.map((message): ChatItem => ({ kind: 'message', key: message.id, message })),
    { kind: 'day', key: `day-${section.key}`, title: section.title } as ChatItem,
  ]);
}
