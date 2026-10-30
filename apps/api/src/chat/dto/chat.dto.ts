import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CONVERSATION_CONTEXT,
  type Conversation,
  type ConversationContext,
  type CreateConversationBody,
  MESSAGE_MAX,
  type Message,
  type SendMessageBody,
  type UpdateSharingBody,
} from '@patudos/shared';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CursorPageDto } from '../../common/pagination/cursor.js';
import { PhotoVariantDto } from '../../media/photo.mapper.js';
import { trim } from '../../posts/dto/post.dto.js';
import { PublicUserDto } from '../../users/dto/user.dto.js';

/**
 * Contexts a conversation can be started about. `QR_SCAN`: contextId = a QrScan id (the
 * caller's own find, or a signed-in find of the caller's animal). `SIGHTING`: contextId = a
 * signed-in sighting on the caller's alert; it opens the `ALERT` conversation with the reporter.
 */
export const CHAT_START_CONTEXTS = [
  'ALERT',
  'FOUND_REPORT',
  'QR_SCAN',
  'SIGHTING',
] as const;

// ---------- output ----------

export class MessageDto implements Message {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) conversationId!: string;
  @ApiProperty({ format: 'uuid' }) senderId!: string;
  @ApiProperty() body!: string;
  @ApiProperty() createdAt!: string;
  @ApiProperty({ nullable: true, type: String }) readAt!: string | null;
}

export class MessagePageDto extends CursorPageDto<MessageDto> {
  @ApiProperty({ type: [MessageDto] }) declare items: MessageDto[];
}

export class ContactsDto {
  @ApiProperty({ nullable: true, type: String }) phone!: string | null;
  @ApiProperty({ nullable: true, type: String }) email!: string | null;
}

export class SharingDto {
  @ApiProperty() phone!: boolean;
  @ApiProperty() email!: boolean;
}

/** Mirrors `conversationCounterpartSchema`. */
export class ConversationCounterpartDto extends PublicUserDto {
  @ApiProperty({
    description:
      'Suspended by moderation: the app shows a warning and disables sending',
  })
  suspended!: boolean;
}

export class ConversationDto implements Conversation {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: CONVERSATION_CONTEXT })
  contextType!: ConversationContext;
  @ApiProperty({ format: 'uuid' }) contextId!: string;
  @ApiProperty({
    description:
      'Animal name (alert) or species code (found report, translated by the client)',
  })
  contextTitle!: string;
  @ApiProperty({ type: PhotoVariantDto, nullable: true })
  contextThumb!: PhotoVariantDto | null;
  @ApiProperty({
    type: ConversationCounterpartDto,
    nullable: true,
    description: 'The counterpart; null when that account was deleted',
  })
  other!: ConversationCounterpartDto | null;
  @ApiProperty({
    type: ContactsDto,
    description: 'Counterpart phone/email, each only if they opted in here',
  })
  otherContacts!: ContactsDto;
  @ApiProperty({ type: SharingDto }) mySharing!: SharingDto;
  @ApiProperty({ type: MessageDto, nullable: true })
  lastMessage!: MessageDto | null;
  @ApiProperty({ description: 'Unread messages from the counterpart' })
  unreadCount!: number;
  @ApiProperty({ nullable: true, type: String }) lastMessageAt!: string | null;
  @ApiProperty() createdAt!: string;
}

export class ConversationPageDto extends CursorPageDto<ConversationDto> {
  @ApiProperty({ type: [ConversationDto] }) declare items: ConversationDto[];
}

// ---------- input ----------

/** Mirrors `createConversationBodySchema`. */
export class CreateConversationDto implements CreateConversationBody {
  @ApiProperty({ enum: CHAT_START_CONTEXTS })
  @IsIn(CHAT_START_CONTEXTS)
  contextType!: (typeof CHAT_START_CONTEXTS)[number];

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  contextId!: string;
}

/** Mirrors `sendMessageBodySchema`. */
export class SendMessageDto implements SendMessageBody {
  @ApiProperty({ minLength: 1, maxLength: MESSAGE_MAX })
  @trim()
  @IsString()
  @MinLength(1)
  @MaxLength(MESSAGE_MAX)
  body!: string;
}

/** Mirrors `updateSharingBodySchema`: omitted fields keep their value. */
export class UpdateSharingDto implements UpdateSharingBody {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  phone?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  email?: boolean;
}
