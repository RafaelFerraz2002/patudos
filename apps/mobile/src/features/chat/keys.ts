export const chatKeys = {
  all: ['chat'] as const,
  list: () => ['chat', 'list'] as const,
  detail: (id: string) => ['chat', id] as const,
  messages: (id: string) => ['chat', id, 'messages'] as const,
};
