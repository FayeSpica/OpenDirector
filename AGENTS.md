# OpenDirector development guidance

Use the persisted project as the source of truth.

Users and agents must be able to continue each other’s creative work under
the same business rules and authorization. Design around editable results
and creative intent. Keep creative acceptance with the user. Preserve
advanced editing and model support when changing shared services or default
workflows. Add production-studio scope, new model capabilities, or background
rendering only when explicitly required.

Choose evidence that fits the affected behavior. Trace entry points through
persisted state and actual side effects. Distinguish mocks, real media, and
real services. Verify visible changes in both interface languages. Evaluate
efficiency on comparable end-to-end creative tasks.

Use the [architecture](docs/architecture/unified-project.md),
[roadmap](docs/development/roadmap.md) and
[validation guide](docs/development/validation.md) for task-specific context.

## AI-authored PR submission

Before opening a PR, changing its head, or marking a draft ready, run the
[OpenDirector candidate review](.agents/skills/opendirector-review/SKILL.md#score-an-unpublished-candidate)
on the committed diff against the full target base SHA. Include the intended
PR body and validation evidence. Address findings and rerun the review.

Ask a separate subagent that did not contribute to the change to score the
same base, head, body and evidence using the same rubric. Submit only with an
independent score of at least 80/100 and all blockers resolved. Rescore when
the base, head or material evidence changes. Keep submission pending if an
independent reviewer is unavailable. Record the score, reviewed SHAs and
material validation gaps in the PR body.
