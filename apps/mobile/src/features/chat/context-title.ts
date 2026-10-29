import { type Conversation } from '@patudos/shared';
import { type Translate } from '@/features/posts/time';

/**
 * "Sobre o alerta de Bolinhas" / "Sobre um cão encontrado" (species code → translated) /
 * "Leitura do QR de Bolinhas". An empty title means the context is gone (the animal, and with
 * it its alerts and scans, was deleted): "Alerta eliminado" and the like.
 */
export function conversationContext(
  conversation: Pick<Conversation, 'contextType' | 'contextTitle'>,
  t: Translate,
  locale: string,
): string {
  if (!conversation.contextTitle) {
    if (conversation.contextType === 'FOUND_REPORT') return t('chat.foundDeleted');
    if (conversation.contextType === 'QR_SCAN') return t('chat.qrDeleted');
    return t('chat.alertDeleted');
  }
  if (conversation.contextType === 'FOUND_REPORT') {
    const species = t(`animals.species.${conversation.contextTitle}`);
    return t('chat.aboutFound', { species: species.toLocaleLowerCase(locale) });
  }
  if (conversation.contextType === 'QR_SCAN') {
    return t('chat.aboutQr', { name: conversation.contextTitle });
  }
  return t('chat.aboutAlert', { name: conversation.contextTitle });
}
