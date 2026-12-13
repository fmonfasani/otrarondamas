# Wapsell — Source of Truth
**Status:** PROPOSED | **Version:** 0.1

| Information | Primary authority |
|---|---|
| Current implementation | Code / tests / execution |
| Existing documented behavior | Source documents |
| Intended product definition | Canonical SPEC |
| Approved decisions | Decision Register |
| Current state | AS-IS |
| Required changes | Transformation |
| Target state | TO-BE |
| Supporting detail | Annexes |

A specification is not proof that functionality is implemented.

> **R3 note (2026-09-30) — additive; this document remains `PROPOSED` and was not approved by this note.** ISS-08 (Owner ruling, R2, 2026-09-30; `04-DECISIONS/18-R2-OWNER-DECISION-CLOSURE-REPORT.md`, Decision Register §8.1) establishes the documentary precedence: **Owner Ruling > Decision Register > canonical SPEC > TO-BE > Audit (evidence only) > Workshop/preparation > historical.** Formal approval of the `00-GOVERNANCE` documents remains `OWNER APPROVAL REQUIRED`.

> **POST-OR-B2 note (2026-10-03) — additive; no normative text of this document was changed.** **ISS-08 queda aprobada formalmente por el Owner (`OR-B2-023`, sesión `OR-B2-SESSION-2026-10-03`)** como regla de precedencia documental: **OWNER RULING > DECISION REGISTER > CANONICAL SPEC > TO-BE > AUDIT > WORKSHOP / PREPARATION > HISTORICAL.** Entre dos rulings del Owner prevalece el posterior; las contradicciones se registran como conflicto, no se resuelven en silencio; los documentos derivados no adquieren autoridad por existir. `OR-B2-022`: el Workshop 001–490 no es autoridad normativa, es fuente de discovery y produce requisitos candidatos.
> - **Sigue `OPEN OWNER DECISION`:** la ubicación exacta de Requirements, Specialized Specs, Contracts y AS-IS dentro de esa precedencia (el AS-IS es evidencia del estado actual y no prueba aprobación).
> - **Este documento sigue `PROPOSED`.** La aprobación de ISS-08 no aprueba este documento ni los demás de `00-GOVERNANCE` (`00-DOCUMENT-GOVERNANCE`, `02-EVIDENCE-POLICY`, `03-CONFLICT-RESOLUTION`, `04-VERSIONING`, `05-NAMING-CONVENTIONS`, `06-DOCUMENTATION-PROTOCOL`), que permanecen `PROPOSED` / `OWNER APPROVAL REQUIRED`.
> - Texto verbatim: `03-DECISIONS/20-OR-B2-OWNER-DECISIONS-2026-10-03.md`; registro: `03-DECISIONS/00-DECISION-REGISTER.md` §9. `TECHNICAL SPECIFICATION = NOT APPROVED`. `IMPLEMENTATION = NOT AUTHORIZED`.

> **POST-OR-B3 note (2026-10-03) — additive.** OR-B3-001…OR-B3-014 son Owner Rulings posteriores y, por ISS-08, prevalecen sobre cualquier contenido anterior que las contradiga. El registro completo está en `03-DECISIONS/22-OR-B3-OWNER-DECISIONS-2026-10-03.md`. No modifican la regla de precedencia ni implican aprobación de la Technical Specification o autorización de implementación.


---

## Reconciliación de autoridad — 2026-12-13 (adenda)

ISS-08 quedó formalmente aprobada por OR-B2-023. La precedencia exacta aprobada es:

`OWNER RULING → DECISION REGISTER → CANONICAL SPEC → TO-BE → AUDIT (evidence only) → WORKSHOP / PREPARATION → HISTORICAL`.

Esta regla no aprueba este documento ni los demás documentos de `00-GOVERNANCE`; su estado continúa `PROPOSED`.

La ubicación normativa exacta de Requirements, Specialized Specs, Contracts y AS-IS dentro de esa precedencia quedó expresamente abierta en OR-B2-023. Por lo tanto:
- no insertar esas categorías en la jerarquía aprobada por inferencia;
- verificar el estado de aprobación y el alcance de cada documento;
- tratar AS-IS como evidencia del estado observado, no como autorización de comportamiento objetivo;
- resolver contradicciones mediante registro de conflicto y decisión explícita, no por fecha del archivo ni por presencia en Git.

OR-B4-001 (2026-11-10) aprobó la SPEC General v0.5 y autorizó implementación incremental mediante PR revisados, pruebas y CI requerido. OR-B4-005 mantiene las especificaciones especializadas subordinadas y pendientes de reconciliación. OR-B4-043 aprobó la dirección de preparar v0.6 y TO-BE por dominio, pero el texto v0.6 requería aprobación propia. Ninguna de estas decisiones aprueba automáticamente D1/D2 de Process Platform.
