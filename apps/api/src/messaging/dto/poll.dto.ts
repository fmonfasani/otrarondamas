import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

/** Composer stage 2 — a poll the team posts: the question and 2 to 10 options. */
export class CreatePollDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  clientMessageId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(300)
  question!: string;

  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  options!: string[];

  @IsOptional()
  @IsBoolean()
  multiple?: boolean;
}

/** Composer stage 2 — the viewer's choice; empty takes the vote back. */
export class PollVoteDto {
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  optionIds!: string[];
}
