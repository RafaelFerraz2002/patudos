/** A filled honeypot field (`website`, hidden from people) means a bot: drop it silently. */
export const isBot = (website: string | undefined | null): boolean =>
  !!website?.trim();
