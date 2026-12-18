import { randomBytes } from 'node:crypto';

process.env.JWT_SECRET ??= randomBytes(32).toString('hex');

await jest.unstable_mockModule('../auth/auth-jwt.module', () => ({
  AuthJwtModule: class AuthJwtModuleMock {},
}));

// Sales (D-SAL-06) asks AuthorizationsModule who authorizes a discount; that module pulls the
// whole AuthModule (Google OAuth config). This spec only checks Messaging's own wiring.
await jest.unstable_mockModule('../authorizations/authorizations.module', () => ({
  AuthorizationsModule: class AuthorizationsModuleMock {},
}));

// SSD-CRE-001: the creator's chat reads the buyer session with CompradorService, which lives in
// the whole AuthModule (Google OAuth config). Same reason: a stand-in that exports only that.
const { Module } = await import('@nestjs/common');
const { CompradorService } = await import('../auth/comprador/comprador.service');
class AuthModuleMock {}
Module({
  providers: [{ provide: CompradorService, useValue: { personOf: jest.fn() } }],
  exports: [CompradorService],
})(AuthModuleMock);
await jest.unstable_mockModule('../auth/auth.module', () => ({ AuthModule: AuthModuleMock }));

await jest.unstable_mockModule('./messaging.gateway', () => ({
  MessagingGateway: class MessagingGatewayMock {},
}));

import { Test, TestingModule } from '@nestjs/testing';
const { BusinessContextModule } = await import('../business-context/business-context.module');
const { MessagingModule } = await import('./messaging.module');

describe('MessagingModule', () => {
  it('declares the canonical BusinessContextModule dependency', () => {
    const metadata = Reflect.getMetadata('imports', MessagingModule) as unknown[];

    expect(metadata).toContain(BusinessContextModule);
  });

  it('compiles with the existing Commerce engine dependency', async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [MessagingModule],
    }).compile();

    expect(moduleRef).toBeDefined();
  });
});
