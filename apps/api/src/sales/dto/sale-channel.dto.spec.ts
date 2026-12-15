import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateSaleDto } from './create-sale.dto';
import { QuoteSaleDto } from './quote-sale.dto';

/** D-SAL-10: the counter has no «mayorista» channel; the customer gives the wholesale price. */
describe('D-SAL-10 — canal de venta', () => {
  const items = [{ productoId: '6f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f', cantidad: 1 }];
  const errorsOf = async (dto: object, canal: string) =>
    (await validate(plainToInstance(dto as never, { canal, items }))).map((e) => e.property);

  it.each([
    ['venta', CreateSaleDto],
    ['cotización', QuoteSaleDto],
  ])('%s: refuses «mayorista», accepts presencial', async (_label, dto) => {
    expect(await errorsOf(dto, 'mayorista')).toContain('canal');
    expect(await errorsOf(dto, 'presencial')).not.toContain('canal');
  });
});
