# Learning-path type schema validation

Migration `0032_learning_path_types_and_steps` adds:

- `learning_path_types`: unique code, display name, description, active state, ordering and timestamps.
- `learning_path_type_steps`: type foreign key, unique step key per type, display name, description, ordering, required status and path/module scope.
- `learning_paths.type_id`: nullable foreign key, indexed, with restricted deletion of referenced types. No implicit type default or reclassification.

Initial definitions contain three types and 18 step rows (six per type). All seeded steps are required metadata; modules/units and lesson plans have module scope, others have path scope.

The step definitions do not provision research tooling, jobs, advisors, enrollment, exams, diagnostics or capstones on standalone paths. Existing runtime settings remain course-scoped. No setup UI was changed.

## Executed checks

Rollback-only executable regression tests are retained in the migration. They verify exact ordered step mappings, seeded required/scope values, unique codes and type/step pairs, invalid scope rejection, missing-parent rejection, catalog foreign keys, restricted type deletion, and anonymous/bypass privilege restrictions.

Authenticated non-admin and admin role checks were executed inside the rollback subtransaction: active definition reads, inactive definition filtering, non-admin write denial, and admin create/read/update/delete of fixture definitions. Admin and profile fixtures were available, so neither conditional check was skipped. No fixture rows remain.

Read-back queries confirmed all three types and their six-step profiles, zero catalog paths, and zero retained fixtures. Generated application types were refreshed automatically. Eight existing capstone rule tests passed. Preview build reports `build OK`.

The database advisor reported 44 findings concerning existing functions, public extension placement and existing policies; no new-table finding was reported. These unrelated findings were not changed.

## Limitations

There is no UI flow for this schema-only addition. Per-path overrides, required-type enforcement, existing-path classification, and automatic configuration of linked courses are not implemented.