-- SSD-SUC-001 stage E3: why the stock moved when it goes from one branch to another (D-INV-04). On its
-- own because PostgreSQL does not let a transaction use a value it has just added.
ALTER TYPE "CausaMovimiento" ADD VALUE IF NOT EXISTS 'TRANSFERENCIA';
