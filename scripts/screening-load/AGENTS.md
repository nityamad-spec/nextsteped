- Keep screening pressure tests opt-in and fixture-ID-restricted, with simulated provider execution only in expiring temporary copies; this prevents benchmark modes from affecting real candidates or grading.

- Keep the real-provider pipeline separate from historical mocks; confirmed Judge0 limits/budget and fixture-only APIs protect live candidate data and provider quota.
- Restrict unthrottled provider dispatch to the explicit single-burst shape with 200 normal completers, validated passed-canary evidence and the owner-approved execution cap; four-wave runs still require confirmed provider limits.
- Checkpoint before writes and refuse uncertain operations rather than blindly retrying; resume only acknowledged steps or inspect/reconcile the exact fixture.
- Paginate integrity reads and retain aggregate reports without candidate credentials; four-wave runs exceed a single Data API page.
- Validate every fixture row locally against the screening tables' stored-data rules before the first write, and update that mirror whenever those rules change; a live run must never discover a shape mismatch on the shared backend.
- Remove published fixtures only through the admin-only unlock with a real administrator session; never flip status directly or mint admin access to finish cleanup — unpublishing is an integrity control.
- Resume interrupted grading only through `reconcile`, which aligns grading checkpoints with the fixture's stored evaluations; grading claims reuse saved cases, while every other interrupted step must keep refusing.
