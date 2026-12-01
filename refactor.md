# Keep provider rules in OpenDirector's provider modules

Discussion draft based on `upstream/main` at `838f8d7a`.

Provider adapters already handle their own protocols, but adding an image model still means editing shared input rules, output choices, execution snapshots, and error declarations. Start with GLM-Image to see whether those rules can live together while the canvas and Agent keep the same generation behavior.

## Merge conflicts show where responsibilities overlap

| Case | Conflict evidence | What it shows |
| --- | --- | --- |
| [#251 GLM-Image](https://github.com/ThinkFlowLab/OpenDirector/pull/251) and [#280 H3-Image](https://github.com/ThinkFlowLab/OpenDirector/pull/280) | Replaying `55b740ce` produced eight conflicted files. Both providers added a branch next to the same `return` in `input_rules.py`. Both also changed output choices, `responseFormat` in the execution snapshot, and error declarations. | One provider's input, output, and protocol rules are spread across several shared files. |
| [#254 CogVideoX-3](https://github.com/ThinkFlowLab/OpenDirector/pull/254) and [#193 timeline](https://github.com/ThinkFlowLab/OpenDirector/pull/193) | Replaying `dfd1e62f` produced three conflicted files. CogVideoX error codes and the timeline's `TimelineIssueCode` changed the same declaration. The later merge at `4c98a3af` conflicted only in generated TypeScript. | Each feature can declare its own diagnostics. The public contract can collect them into one type. Merge the source contract before regenerating TypeScript. |
| [#397 desktop](https://github.com/ThinkFlowLab/OpenDirector/pull/397) and [#266 capability discovery](https://github.com/ThinkFlowLab/OpenDirector/pull/266) | Replaying `46000068` produced two conflicted files. The CLI default-model flag and the connection check both changed how `agent.py` accepts a conversation turn. The other conflict was in an H3 browser fixture. | Model selection, connection validation, and turn acceptance could share one application service. The fixture conflict shows overlapping test edits. |
| [#398 model setup](https://github.com/ThinkFlowLab/OpenDirector/pull/398) and [#266 capability discovery](https://github.com/ThinkFlowLab/OpenDirector/pull/266) | A trial merge of `a94b0715` against the baseline produced two conflicted files. The setup action for an empty selector and the model availability description changed the same JSX block. Both PRs also added entries at the same point in the browser test manifest. | The code that builds model options can evolve independently of the setup action. The manifest conflict came from adjacent entries. |

Run `git merge-tree --write-tree --name-only <merge>^1 <merge>^2` to reproduce a historical merge. Use `git show --remerge-diff <merge>` to inspect the recorded resolution. These cases identify specific points of coupling. The sample is too small to estimate how often conflicts occur across the repository.

## Adding an image provider changes several shared decisions

Both panels show what happens when an image provider uses the existing generation workflow. Arrows show where a contributor edits or adds code.

```mermaid
flowchart TB
    subgraph Before["Before · Providers edit the same shared files"]
        direction TB
        GLM["Add GLM-Image"]
        H3["Add H3-Image"]
        GLM --> Rules["input_rules.py<br/>Which inputs and limits apply?"]
        H3 --> Rules
        GLM --> Output["image_output.py<br/>Which output sizes can users select?"]
        H3 --> Output
        GLM --> Execution["CreationGeneration._execution<br/>Which response format goes in the job snapshot?"]
        H3 --> Execution
        GLM --> Issues["commands.py<br/>Which provider errors can a receipt carry?"]
        H3 --> Issues
        GLM --> Adapters["model_adapters.py and providers.py<br/>Which adapter sends the request?"]
        H3 --> Adapters
    end

    subgraph After["After · Provider rules live with each provider"]
        direction TB
        AddGLM["Add GLM-Image"] --> GLMPackage["GLM-Image module and tests<br/>Input limits, output sizes, execution parameters,<br/>request and response mapping, and diagnostics"]
        AddH3["Add H3-Image"] --> H3Package["H3-Image module and tests<br/>Input limits, output sizes, execution parameters,<br/>request and response mapping, and diagnostics"]
        AddGLM --> Register["Existing provider registration"]
        AddH3 --> Register
    end

    classDef shared fill:#fff1db,stroke:#a65a19,color:#3d270d
    class Rules,Output,Execution,Issues,Adapters,Register shared
```

Before the refactor, each provider adds its own rules to the same shared code. The contributor has to keep those edits consistent so a choice offered to the user also passes validation and reaches the provider in the expected format. The GLM-Image and H3-Image merge shows where those independent additions collide.

After the proposed refactor, provider-specific decisions and tests stay together. Each provider still needs registration. New diagnostics still need bilingual messages and regenerated contracts. The shared generation service consumes the declared constraints and records the effective parameters before the adapter sends the request.

- Each provider module owns model matching, static input limits, output sizes, request mapping, and provider diagnostics. Connection probes and dynamic constraints continue to use the existing capability contract. [Capability mapping contract](docs/architecture/capability-contract.md)
- The shared generation service owns reference resolution, validation of actual assets, acceptance, result adoption, and recovery. It records the assets and effective parameters for each accepted job. Recovery uses that record.
- The public contract retains the receipt shape and existing error codes. Provider and timeline modules declare their own diagnostics. The contract generator combines those declarations into the existing strict type, and the bilingual checks verify message coverage.

The existing generation entry point stays in place. As a sketch, the image profile exposes `describe(config) → ImageConstraints` for the model catalog and prechecks. It exposes `resolve(intent, constraints) → ImageExecutionParameters` for the accepted job snapshot. The adapter translates those parameters into the provider request. Reuse existing types where they fit.

A registry-wide change could standardize how profiles are registered, but it would affect several media types and the validation path added in #266. Moving one provider first gives us a test of the proposed ownership. Extract a common interface when a second caller needs the same behavior.

## GLM-Image is the first implementation

1. Record the current input limits, output sizes, provider request parameters, and job snapshots for GLM-Image and H3-Image. Use H3-Image to check for regressions in the shared path.
2. Move the GLM-Image input, output, and protocol rules into its existing provider module. Check whether `input_rules.py`, `image_output.py`, or `CreationGeneration._execution` still needs a GLM-Image-specific branch.
3. Submit equivalent requests through the canvas and Agent. Compare effective parameters, provider requests, results, and receipts. Exercise invalid input, inspect the accepted job snapshot, and recover an accepted job after restart. Record which checks use a protocol stub, real files, or a live provider.
4. Verify that existing jobs can still be read and recovered. If the change touches contracts or user-visible messages, run `python scripts/generate_contracts.py --check` and `npm run check:i18n`. Check error messages in both languages in the browser.

For the next model that uses an existing generation workflow, review which shared rule, execution, and persistence files the change touches. The expected edits are in the provider module, its registration, and its tests. A change to project-wide behavior still calls for an explicit shared contract change. Assess the Agent turn and model selector boundaries separately.
