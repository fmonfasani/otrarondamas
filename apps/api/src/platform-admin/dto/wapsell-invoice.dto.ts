import { Matches } from 'class-validator';

/* eslint-disable indent -- known false positive of the base `indent` rule with decorators */
/** OR-B4-086 — what is written next to the PDF of an invoice (multipart: every field is text). */
export class UploadWapsellInvoiceDto {
  @Matches(/^[A-Za-z0-9][A-Za-z0-9 -]{0,29}$/, { message: 'Revisá el número de la factura.' })
  numero: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Revisá la fecha de la factura.' })
  fecha: string;

  @Matches(/^\d{1,12}(\.\d{1,2})?$/, { message: 'Revisá el importe de la factura.' })
  monto: string;
}
/* eslint-enable indent */
