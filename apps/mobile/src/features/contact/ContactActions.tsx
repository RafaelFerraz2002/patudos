import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { formatPhone, openPhoneCall } from '@/lib/phone';

interface Props {
  /** Phone the person left: "Ligar para +351 913 000 111". */
  phone?: string | null;
  /** Person with an account: "Enviar mensagem" (chat). */
  onMessage?: () => void;
  messagePending?: boolean;
  /**
   * `strong` (pinned "Está comigo", collar finds): the first action is a primary button.
   * `quiet` (plain sightings in a long list): both secondary.
   */
  emphasis: 'strong' | 'quiet';
  /** testIDs `${testIDPrefix}-call` / `${testIDPrefix}-message`. */
  testIDPrefix: string;
}

/**
 * How the owner reaches whoever reported: always "Ligar para …" first (formatted number), then
 * "Enviar mensagem" — the same order and hierarchy on the "Está comigo" card, the sighting
 * rows and the collar finds.
 */
export function ContactActions({
  phone,
  onMessage,
  messagePending,
  emphasis,
  testIDPrefix,
}: Props) {
  const { t } = useTranslation();
  const strong = emphasis === 'strong';
  return (
    <>
      {phone ? (
        <Button
          testID={`${testIDPrefix}-call`}
          label={t('sightings.item.callNumber', { phone: formatPhone(phone) })}
          variant={strong ? 'primary' : 'secondary'}
          onPress={() => void openPhoneCall(phone, t)}
        />
      ) : null}
      {onMessage ? (
        <Button
          testID={`${testIDPrefix}-message`}
          label={t('sightings.item.sendMessage')}
          variant={strong && !phone ? 'primary' : 'secondary'}
          onPress={onMessage}
          loading={messagePending}
        />
      ) : null}
    </>
  );
}
