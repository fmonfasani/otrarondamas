# Wapsell — Stripe Connect Platform Eligibility: Owner Ruling

**Document ID:** WPS-PAY-STRIPE-OWNER-001  
**Version:** 0.1  
**Date:** 2026-12-03  
**Status:** OWNER RULING RECORDED — IMPLEMENTATION NOT AUTHORIZED  
**Authority:** Owner confirmation in the Phase 3 Payments/Cash/AR technical review  
**Related contract:** [Payments, Cash & AR Technical Contract v0.2](06-PAYMENTS-CASH-AR-TECHNICAL-CONTRACT-v0.1.md)  
**Related decisions:** P3-03 and TECH-02

---

## 1. Context

The Owner confirmed that the legal entity operating the Wapsell platform is constituted in **Argentina**.

Wapsell is the SaaS platform. Each Business is a tenant using that platform. The country of a tenant Business does not, by itself, establish the platform's eligibility to operate a Stripe Connect platform.

Stripe's published global availability information, reviewed on 2026-12-03, does not list Argentina as a supported country for opening a Stripe Payments account. Stripe's published requirements for opening an account in another country include a genuine legal entity and operational requirements in that country. A foreign tenant or customer is not a substitute for platform eligibility.

## 2. Owner ruling

The Owner agrees to retain Argentina as the platform's baseline jurisdiction and **not to establish or assume a foreign legal entity solely to enable Stripe**.

The following constraints apply to P3-03 / TECH-02:

1. Mercado Pago remains the default and active provider for the Argentina launch.
2. Stripe Connect must not be enabled for Wapsell while the platform operator remains an Argentine entity and Stripe's official platform eligibility does not support that jurisdiction.
3. A Business being incorporated outside Latin America is not sufficient to make Stripe Connect available to Wapsell.
4. Business-country eligibility is a necessary routing input, but it is not sufficient: platform-country eligibility and the applicable Connect product/account capabilities must also be verified.
5. The domain may retain a provider abstraction and future Stripe capability boundary, but no Stripe Connect onboarding, account creation, credential configuration, provider routing, or production activation is authorized by this ruling.
6. Do not use nominee entities, borrowed accounts, inaccurate country information, or other workarounds to bypass Stripe's eligibility requirements.
7. Reconsider Stripe only if Stripe officially enables the Argentine platform jurisdiction or the Owner later approves a genuine change to the platform's legal/operational structure after legal and provider eligibility review.

## 3. Technical consequences

- Treat platform jurisdiction and Business jurisdiction as separate eligibility dimensions.
- Provider selection must fail closed when platform eligibility is unknown or false.
- Mercado Pago remains the only enabled external provider for the Argentina launch scope, subject to its own Business-account and operational requirements.
- No runtime code, Prisma schema, migration, permission, API contract, credential, or production configuration change is authorized by this document.
- TECH-02's earlier regional Stripe option is constrained by this ruling; it must not be interpreted as an unconditional entitlement for foreign Businesses.

## 4. Reopening criteria

A future Stripe review requires all of the following evidence before implementation is considered:

- Current official Stripe documentation confirming platform-country and Connect availability for the actual platform entity.
- Confirmation of eligible connected-account countries, supported currencies, payment methods and charge/transfer model.
- Verified legal entity, tax, banking, operational and compliance requirements.
- A new explicit Owner ruling covering account ownership, flow of funds, fees, refunds, disputes, negative balances and responsibility allocation.
- A separate approved technical contract and implementation scope.

## 5. Decision status

**Resolved for current launch scope:** Wapsell remains Argentina-based; Stripe Connect is not enabled; Mercado Pago remains the default provider.

**Not resolved or authorized:** any future foreign-entity structure, Stripe Connect architecture, account onboarding, provider implementation or production activation.

This ruling constrains provider eligibility only. It does not approve the broader Payments/Cash/AR technical contract or authorize implementation.

## 6. Change history

| Version | Date | Description |
|---|---|---|
| 0.1 | 2026-12-03 | Records Owner confirmation that Wapsell's platform operator is Argentine and the decision not to create a foreign entity solely to enable Stripe. |
