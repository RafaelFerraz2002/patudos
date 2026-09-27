import { type Conversation } from '@patudos/shared';
import { type Translate } from '@/features/posts/time';

/**
 * "Sobre o alerta de Bolinhas" / "Sobre um cão encontrado" (species code → translated) /
 * "Leitura do QR de Bolinhas".
 */
export function conversationContext(
  conversation: Pick<Conversation, 'contextType' | 'contextTitle'>,
  t: Translate,
  locale: string,
): string {
  if (conversation.contextType === 'FOUND_REPORT') {
    const species = t(`animals.species.${conversation.contextTitle}`);
    return t('chat.aboutFound', { species: species.toLocaleLowerCase(locale) });
  }
  if (conversation.contextType === 'QR_SCAN') {
    return t('chat.aboutQr', { name: conversation.contextTitle });
  }
  return t('chat.aboutAlert', { name: conversation.contextTitle });
}
