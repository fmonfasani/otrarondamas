import { PartialType } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateCustomerDto } from './create-customer.dto';

export class UpdateCustomerDto extends PartialType(CreateCustomerDto) {
  /**
   * SSD-CUS-001 D-CUS-01 A: false gives the customer a low (they leave the sale searches and
   * keep their history); true brings them back. Only on edit: a new customer is always active.
   */
  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
