---
name: character-replacement
description: Replace people in source footage with H3 in OpenDirector. Plan segments, write Ref2VA prompts, and execute a Pipeline from a visible, verified canvas plan.
---

# Character replacement

> For Chinese requests, read [SKILL.zh.md](SKILL.zh.md) and its linked `.zh.md` guides.

**[Governing prompt principle](prompt-writing.md#governing-principle)** — Specify which source person gets which portrait and which features to replace, let the source video determine the performance, camera and scene, and describe a critical existing occlusion in one sentence about what stays in front. Define the source performer and portrait identity as separate Subjects. For every shot, record which assigned source tracks are visible and which are out of frame. At a cut from a group shot to a close-up, inspect the source crop and both frame edges before writing the shot prompt.

## Choose the path

- **Reuse an example group.** Read back the example group. Carry over the prompts verbatim, ordered references and asset versions, model parameters, guides, trims, and audio policy. Bind equivalent material in the target project and compare the saved configuration before starting. Surface unsupported fields before execution.
- **Edit or retry part of a group.** Read the target group, the affected segment, and its dependent joins. Follow [review and retry](workflow.md#review-and-retry-a-take) to edit its saved spec or retry a failed Pipeline step and verify the requested change.
- **Plan new footage.** [Check the project and model](workflow.md#1-select-the-project-and-model), [plan source ranges](video-segment.md), then [write Ref2VA prompts](prompt-writing.md). Keep source audio in generation references.

[Save the visible plan and check the Pipeline](workflow.md#save-the-visible-plan-and-check-the-pipeline) before generation. [Execute and review](workflow.md#3-execute-and-review) when authorized. For a plan-only or prompt-only request, stop at that deliverable. Read [failure lessons](pitfall.md) when diagnosing a regression or deciding whether to retry.
