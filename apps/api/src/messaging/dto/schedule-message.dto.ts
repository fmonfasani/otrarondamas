import { IsISO8601, IsString, MaxLength, MinLength } from 'class-validator';

/** Composer stage 2 — a message to send later (1 minute to 90 days ahead, checked by the service). */
export class ScheduleMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  content!: string;

  @IsISO8601({ strict: true })
  sendAt!: string;
}
