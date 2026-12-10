import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** P04-V05 — the customer's rating of a delivered order. */
export class RateOrderDto {
  @IsInt()
  @Min(1)
  @Max(5)
  estrellas!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  comentario?: string;
}
