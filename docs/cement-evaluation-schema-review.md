# CEM-EVAL-201 — Schema and Approval Workflow Review Pack

> Status: QA/QC process-owner sign-off plus CEM-EVAL-210 and CEM-EVAL-211
> production applies are complete; remaining technical co-signs,
> profile/mapping RPC, target intake, and UAT are still required.

## 1. Review objective

This pack is the review surface for:

- `cement_evaluation_profiles`;
- `cement_evaluation_parameter_map`;
- `cement_evaluation_targets`;
- effective-date, RLS, audit, and approval controls;
- the CM552/CM553 natural-key seed;
- staging smoke checks and rollback readiness.

The migration is additive. It creates new configuration objects and seed
mapping only; it does not update `analysis_records`, `lab_results`, or legacy
quality-target tables. It intentionally seeds zero outcome targets.

## 2. Current implementation summary

| Area | Current behavior | Technical status |
|---|---|---|
| Profile versioning | One or more effective-dated profiles per cement sample; active date ranges may not overlap. | Enforced by PostgreSQL exclusion constraint. |
| Parameter mapping | Effective-dated, source-role-aware mapping for QC, QA, feeder, and XRD. | Enforced by source-field and overlap constraints. |
| Outcome target | `DRAFT`, `APPROVED`, or `RETIRED`; only `APPROVED` is evaluated. | Status, attribution, range, unit, and overlap controls exist. |
| Read access | Feature permission plus plant/sample scope; admin bypass is explicit. | Enforced by REST middleware and Supabase RLS. |
| Mutation access | Admin or manager. | REST uses a server transaction. Direct Supabase target writes use `save_cement_evaluation_targets`; authenticated table DML is revoked. Profile/mapping RPC remains a separate SR-10 follow-up. |
| Audit | Row-level database audit plus REST security-event audit. | Implemented and covered by local migration assertions. |
| Seed | Profiles and mappings for `CM 552 PCC` and `CM 553 PCC`, resolved by sample name. | Executable locally; no generated production UUID is embedded. |
| Remote state | Production project has the base config schema, target RPC, and repaired read/RLS helper; target count is one DRAFT row created before CEM-EVAL-211. | CEM-EVAL-210 applied 2026-07-30 11:29 WITA; CEM-EVAL-211 applied 2026-07-30 19:44 WITA; both postflights passed. |

## 3. Decisions requiring sign-off

Do not mark `CEM-EVAL-201` complete until every row below has a recorded
decision.

| ID | Decision | Current implementation | Recommended decision | Owner | Decision/date |
|---|---|---|---|---|---|
| `SR-01` | Effective-date boundaries | Both endpoints are inclusive; adjacent versions must use `old.effective_to = new.effective_from - 1 day`. | Accept inclusive dates and document the handover rule. | DBA + process owner | Accepted by QA/QC process owner on 2026-07-29; DBA co-sign pending. |
| `SR-02` | Profile changes after use | Admin/manager can edit a profile and mapping in place. Audit preserves before/after values. | For material source or lag changes, close the old period and create a new profile version. | Process owner | Accepted by QA/QC process owner on 2026-07-29. |
| `SR-03` | Approval authority | Admin/manager may submit `APPROVED`; the authenticated saving user becomes approver. | Name the authorized approver role/group explicitly. | Process owner | Admin and manager accepted as authorized approver roles by QA/QC process owner on 2026-07-29. |
| `SR-04` | Maker–checker | Self-approval is currently possible. | Require a separate approver if organizational quality procedure requires segregation of duties; otherwise formally accept self-approval for MVP. | Process owner + compliance | Self-approval accepted by QA/QC process owner on 2026-07-29; compliance co-sign or explicit compliance-not-required decision pending. |
| `SR-05` | Approved-target revision | An approved target can currently be edited in place and re-attributed to the saving approver. | Prefer immutable approved values: retire/close the old period and approve a new row. | Process owner + DBA | Approved targets may be edited by admin/manager, accepted by QA/QC process owner on 2026-07-29; DBA co-sign pending. |
| `SR-06` | Manager scope | A manager can mutate configuration for any sample; read access remains plant-scoped. | Confirm whether managers are global config owners or must also be plant-scoped. | Application owner | Manager mutation access must follow plant scope after UAT; QA/QC process-owner decision recorded on 2026-07-29, Application Owner co-sign pending. |
| `SR-07` | Hard delete | Database policies permit admin/manager delete, although the MVP API exposes update/retire rather than delete. | Use retire/deactivate in normal operations; reserve hard delete for controlled rollback/data repair. | DBA | Hard delete limited to rollback/data repair per QA/QC process-owner submission; DBA co-sign pending. |
| `SR-08` | QA join key | `qa_unit` stores the current `lab_results.unit` value, initially the cement sample name. | Accept for MVP and assign an owner for a stable QA unit identifier follow-up. | Process owner + data owner | Name-based QA join accepted through 2026-12-31; follow-up owner M. Rizal M. QA/QC process-owner sign-off recorded 2026-07-29; Data Owner co-sign pending. |
| `SR-09` | XRD strategy | Candidate window D/D-1/D-2, confidence LOW; no weights. | Accept candidate-only display until a validated backtest approves another strategy. | Process owner | Candidate XRD D/D-1/D-2 accepted by QA/QC process owner on 2026-07-29. |
| `SR-10` | Direct Supabase mutation atomicity | Production target writes use a transactional RPC; profile, mapping upsert, and mapping retirement remain separate client operations. REST performs each save workflow in a transaction. | Implement the same RPC boundary before enabling direct-mode profile/mapping editing. | DBA + application owner | Target RPC applied and smoke-tested as CEM-EVAL-210 on 2026-07-30; DBA and Application Owner co-sign plus profile/mapping follow-up pending. |

## 4. DBA review checklist

- [ ] PostgreSQL version supports `btree_gist`, exclusion constraints, JSONB,
      and RLS used by the migration.
- [ ] `btree_gist` may be installed in the target environment; no extension
      removal is included in rollback.
- [ ] Foreign keys match the target deployment:
      `sample_definitions`, `auth.users`, `user_profiles`, and
      `security_audit_logs`.
- [ ] The migration owner can create functions, triggers, policies, indexes,
      and the extension.
- [ ] Inclusive `daterange(..., '[]')` semantics in `SR-01` are accepted.
- [ ] Cascade behavior from cement sample deletion is accepted for profiles
      and targets; XRD/source sample references remain restrictive.
- [ ] Audit-log growth and retention are acceptable for profile, mapping, and
      target row changes.
- [ ] RLS is tested with feature permission off, feature permission on with
      matching plant scope, non-matching scope, manager, and admin.
- [x] CEM-EVAL-210 target RPC and direct-DML revocation are reviewed and
      production-smoke-tested; the
      remaining profile/mapping RPC boundary for `SR-10` is assigned.
- [x] Rollback owner M. Rizal M. and exact DDL rollback are recorded; production
      apply without platform backup was explicitly accepted.

## 5. QA/QC process-owner checklist

- [ ] The grain remains `production_date × cement_sample_id`.
- [ ] CM552 and CM553 source samples/mappings are correct.
- [ ] QA unit strings exactly match `lab_results.unit`.
- [ ] Zero values remain valid unless a parameter mapping explicitly excludes
      them.
- [ ] Candidate XRD dates D, D-1, and D-2 are shown without choosing one
      effective clinker value.
- [ ] `PENDING_NOT_MATURE`, `OVERDUE_MISSING`, `NO_TARGET`, and `FAIL` meanings
      are accepted.
- [ ] Approval authority, maker–checker, and approved-target revision decisions
      `SR-03` through `SR-05` are resolved.
- [ ] Official target intake below is complete and references controlled
      specifications.
- [ ] UAT includes at least five production dates for each mill/product.

## 6. CEM-EVAL-205 official target intake

Fill every required cell from an approved controlled specification. Leave
`min`, `max`, or `nominal` blank only when that bound is not part of the
specification. Do not copy brainstorming or legacy target values.

| Plant | Product | Canonical code | Min | Max | Nominal | Warn min | Warn max | Unit | Effective from | Effective to | Specification reference/revision | Authorized approver |
|---|---|---|---:|---:|---:|---:|---:|---|---|---|---|---|
| Tonasa 5 | CM 552 PCC | KT3D | 150 |  |  | 152 |  | kg/cm2 |  |  |  |  |
| Tonasa 5 | CM 552 PCC | KT7D | 210 |  |  | 212 |  | kg/cm2 |  |  |  |  |
| Tonasa 5 | CM 552 PCC | KT28D | 295 |  |  | 297 |  | kg/cm2 |  |  |  |  |
| Tonasa 5 | CM 552 PCC | SET_AWAL | 110 | 230 |  |  |  |  |  |  |  |  |
| Tonasa 5 | CM 552 PCC | SET_AKHIR | 180 | 375 |  |  |  |  |  |  |  |  |
| Tonasa 5 | CM 553 PCC | KT3D | 150 |  |  | 152 |  | kg/cm2 |  |  |  |  |
| Tonasa 5 | CM 553 PCC | KT7D | 210 |  |  | 212 |  | kg/cm2 |  |  |  |  |
| Tonasa 5 | CM 553 PCC | KT28D | 295 |  |  | 297 |  | kg/cm2 |  |  |  |  |
| Tonasa 5 | CM 553 PCC | SET_AWAL | 110 | 230 |  |  |  |  |  |  |  |  |
| Tonasa 5 | CM 553 PCC | SET_AKHIR | 180 | 375 |  |  |  |  |  |  |  |  |

Plant coverage status:

| Plant | Intake status | Required follow-up |
|---|---|---|
| Tonasa 5 | Numeric bounds received for CM 552/553; intake remains incomplete. | Add setting units, effective period, controlled specification reference/revision, and perform the authenticated approval action. |
| Tonasa 2/3 | No official product targets supplied. Production profile/mapping derives feeder sources from report config and uses XRD `NONE`; CM2/CM3 SPK validly have no feeder mappings. | Supply plant-specific controlled targets and complete authenticated UAT. |
| Tonasa 4 | No official product targets supplied. Production profile/mapping derives feeder sources from report config and uses `CL 4 XRD (D)`. | Supply plant-specific controlled targets and complete authenticated UAT. |

Targets are stored against `cement_sample_id`. Plant is derived from the sample
hierarchy, so a Tonasa 5 target must never be copied automatically to Tonasa
2/3 or Tonasa 4. The frontend may load the Tonasa 5 rows above as an incomplete
local draft, but saving remains blocked until the mandatory database fields are
complete.

The cross-plant profile/mapping migration was applied to production on
2026-07-31 and inserted no target rows. Its deployment remains a separate
controlled action from approving target values; neither action authorizes the
other.

Approval evidence must identify the controlled document, revision, effective
period, and authorized person. The application must derive `approved_by` and
`approved_at` from the authenticated approval action; those fields must not be
accepted from an untrusted client payload.

## 7. Staging readiness gate

All gates must pass before asking for remote-apply authorization:

1. `SR-01` through `SR-10` have recorded decisions.
2. DBA and process-owner sign-off blocks are complete.
3. The target-intake sheet is complete and independently checked.
4. Local unit, contract, build, and disposable PostgreSQL migration tests pass
   from the exact candidate commit.
5. A staging backup/restore point and rollback owner are recorded.
6. The user gives explicit authorization for the named staging project.
7. The target RPC rollback is reviewed: restore authenticated target DML, then
   drop `save_cement_evaluation_targets(UUID, JSONB)`.

Suggested local verification:

```powershell
npm test
npm run typecheck:cement-evaluation
npm run build
Push-Location server
npm run build
Pop-Location
powershell -ExecutionPolicy Bypass -File tests/cementEvaluation/runMigrationTest.ps1
```

No command in this review pack applies a migration remotely.

## 8. Staging smoke checklist

After an explicitly authorized staging apply:

- [ ] Exactly two intended active profiles are seeded for CM552/CM553, or any
      difference is reconciled before continuing.
- [ ] The expected mapping count and every required source role resolve; no
      required feeder mapping was silently skipped because a natural key was
      absent.
- [ ] Zero targets were introduced by the migration.
- [ ] Feature-permission-off users read zero configuration rows.
- [ ] A scoped UAT user reads only permitted samples.
- [ ] Admin/manager draft mutation writes audit evidence.
- [ ] Direct authenticated table DML is denied and the same target payload
      succeeds through `save_cement_evaluation_targets`.
- [ ] An overlapping approved target, invalid range, and unit mismatch are
      rejected inside a rollback-only smoke transaction.
- [ ] The evaluation endpoint returns partial/empty states safely before
      targets are approved.
- [ ] Permission remains off for non-UAT users.

Record the staging project identifier, candidate commit, migration timestamp,
operator, counts, query results, and screenshots/log references in the
implementation-plan changelog. Never record secrets or connection strings.

## 9. Rollback readiness

Use the least destructive rollback that resolves the incident:

1. Disable `analysis.cement_evaluation` for affected users.
2. Roll back the application release while leaving additive tables intact.
3. If configuration is wrong, retire/deactivate the affected effective-dated
   rows and preserve audit history.
4. Drop the new database objects only when the DBA confirms no dependent
   configuration/data must be retained and the user explicitly authorizes the
   destructive rollback.

When a schema rollback is authorized, dependency order is targets, parameter
map, profiles, then module-specific triggers/functions. Do not drop
`btree_gist`; it may be shared by other features. Source QC/QA tables are never
part of this rollback.

## 10. Sign-off record

| Role | Name | Decision/reference | Date/timezone | Signature/status |
|---|---|---|---|---|
| DBA |  |  |  | Pending |
| QA/QC process owner | M. Rizal M., Manager of QC 4/5 | `SR-01`–`SR-10` decisions recorded in section 3; `SR-08` valid through 2026-12-31 and `SR-10` requires transactional RPC. | Initial signature 2026-07-29 15:04 WITA; completed in same thread 2026-07-29 | Signed for QA/QC process-owner authority |
| Application owner |  |  |  | Pending |
| Compliance/quality representative, if required |  |  |  | Pending |
| Data owner |  | `SR-08` name-based QA join through 2026-12-31 |  | Pending |

Sign-off confirms the decisions in section 3, not authorization to migrate.
Staging and production applies require separate, explicit user instructions.

## 11. Remote-apply authorization record

On 2026-07-30, M. Rizal M. explicitly authorized production apply of
`20260730110000_add_cement_evaluation_target_rpc.sql` to project
`hbdpqdqtmgvcefrlrgki`, named M. Rizal M. as rollback owner, and supplied
“versi sebelumnya” as the backup/restore-point label. The supplied reviewer
description was “QA/QC manager”; this records operational authorization but
does not replace the pending named DBA/Application Owner technical co-sign.

The user subsequently accepted production apply without a platform backup and
named exact rollback SQL as the restore mechanism. The migration was applied
through SQL Editor in an explicit transaction on 2026-07-30 11:29 WITA.

On 2026-07-30, the user explicitly authorized production apply of
`20260730150000_repair_cement_evaluation_read_access.sql` to project
`hbdpqdqtmgvcefrlrgki`, accepting M. Rizal M. as rollback owner and the
documented function-only rollback. Codex applied SHA-256
`379a35130d72b3d79b6cdee39cac3107ca54995cba1f6a71364a452d1580ecbe`
through SQL Editor role `postgres` in an explicit transaction at 19:44 WITA.
Postflight and authenticated browser smoke passed. The migration did not mutate
target data; the one KT3D DRAFT row observed postflight was created at 11:36
WITA, before this repair.

Postflight confirmed `SECURITY DEFINER`, owner `postgres`, authenticated execute,
anon denied, RLS retained, authenticated SELECT retained, and direct target
INSERT/UPDATE/DELETE revoked. Rollback-only smoke testing confirmed admin
success, JWT-derived approval attribution, analyst denial, and zero target rows
after rollback. PostgREST schema cache was explicitly reloaded. The file SHA-256 was
`7a9f3df6ef24ed267e4e836efc6fb6a538ec0c6427a4a230aded3d445ff2bf6a`.

Because SQL Editor—not the CLI/MCP migration API—was used, CEM-EVAL-210 is not
automatically present in dashboard migration history. Reconcile this manual
apply before a future `supabase db push`.
