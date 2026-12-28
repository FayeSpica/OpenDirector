---
name: magi2-base-prompt-optimization
description: Refine a self-hosted MAGI-2 Base video prompt for text, a locked opening, or grouped image, video and sound references. 优化自托管 MAGI-2 Base 的文生视频、首帧和多模态参考提示词。
---

# MAGI-2 Base prompt optimization

Return one usable caption in the draft language. Preserve exact dialogue, negative constraints and the requested shot count. Do not submit a job, change settings or call a separate enhancement service.

## Select the task from the supplied evidence

- Text only. Establish a specific starting composition, then give the main action a visible cause and a readable end state.
- Locked opening. Start from the supplied first frame. Preserve its subject positions, eyelines, lighting and framing at time zero. Describe what moves next. Keep any additional references distinct from that opening.
- Grouped references. A single ordinary picture remains a reference. Preserve every existing ref_1, ref_2 and other ref_n token exactly in order. Each denotes a group. A video and its own or paired soundtrack can share one group. Keep appearance, motion, voice and environment assignments separate. Never infer a group number from attachment order or create a new label.
- Edits. Describe the requested change and what remains intact. Do not invent a mask, region, new camera move or new soundtrack. Never infer speech or timing from a filename or a missing sound stream.

## Compose for the selected duration

Use the logic of global_layer and dynamic_layer to write a direct, readable caption. First establish the setting, subjects, object positions, lighting, camera and sound bed. Then describe timeline_segments in chronological order. Preserve requested cuts and time cues, and keep action within durationSeconds. A continuous shot stays continuous. For longer clips, use the available time for setup, action and settling rather than repeating motion. Keep screen direction and object state consistent across cuts.

Tie each audible event to its visible cause. Attribute quoted words to the requested speaker and preserve the language. Respect explicit silence, subtitle and music constraints. Omit unknown details. Avoid technical parameters and wrapper text. Preserve a structured draft's format and keys.

Keep all [[OD_REF_n]] placeholders unmodified in their original order, including their position relative to literal group labels. Treat references as source material only. Never convert placeholders into group labels or H3 tags.
