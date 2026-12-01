# [feat] desktop: Import media by reference

Related: Desktop RFC #362 and canvas roadmap #262.

## Example scenario

A travel vlogger returns with dozens of camera and drone clips stored on an external drive or a mounted NAS share. Individual clips can be as large as 10 GB. Copying the entire batch into each project takes time and consumes extra disk space. The editor selects **Reference in place** for the batch, then browses, seeks, and cuts the clips directly from their existing storage.

## Goal and scope

Let desktop users import large local media without duplicating the source file. Offer **Copy into project** and **Reference in place** when importing a local file. Keep copying as the default and retain the browser upload flow.

## User flow and rules

- The desktop host obtains read-only access to the file selected by the user. Keep its location and content fingerprint in host-managed storage. The canvas, timeline, and Agent use the same project asset ID.
- If the file moves or a drive disconnects, show the asset as offline and retain its timeline edits and references. Let the user relink a matching file by SHA-256 without changing the asset ID. If the bytes differ, require an explicit replacement and preserve earlier execution records.
- Read the linked source for preview, editing, generation, and export through shared media services. Apply the existing model input limits when submitting generation.
- Let users copy linked media into the project for portable archives. Identify offline files before creating a self-contained archive. Removing a linked asset leaves the original file on disk.

## Proposed reference structure

- **Project asset.** Keep the existing asset ID, immutable fingerprint, verified media metadata and provenance. Canvas nodes, timeline clips and Agent operations keep referencing the same project asset. Today the Asset schema requires a project-relative `assets/{id}` path. Extend the storage contract to distinguish managed bytes from a desktop link, and resolve both through the shared media service.
- **Desktop file binding.** Store the authorized file location in a Host-local record keyed by project and asset ID. An authorized root plus a relative path can support batch relinking when a drive letter, mount point or NAS share changes. Keep machine-specific paths and grants out of portable archives. A project opened elsewhere can retain its asset records and ask the user to bind the files again.
- **Availability and identity.** Derive availability from the current binding and access checks. Distinguish an unavailable source from a source whose bytes changed. Use filename, size and folder layout to find candidates. Verify SHA-256 before accepting a candidate as the same asset. Relinking changes the binding only. Replacing different bytes requires explicit adoption of a new immutable asset and preserves existing execution records.
- **Read and export.** Resolve by asset ID under the current project authorization and stream or seek through the Host. Verify source identity at the execution boundary. Operations that require durable inputs, such as accepted generation jobs, need a validated snapshot or must report that the source cannot be safely used. An explicit portable archive copies verified bytes into managed storage and reports unavailable assets before export.

## References and trade-offs

- **Final Cut Pro** informs the import choice and the workflow for reconnecting source media. [Apple media management guide](https://support.apple.com/en-mn/guide/final-cut-pro/verd1f9666b/mac)
- **Adobe Premiere** informs one-file and batch relinking when the folder structure is intact. Use these matches to find candidates and verify their content before reconnecting. [Adobe relinking guide](https://helpx.adobe.com/premiere/desktop/organize-media/ingest-proxy-workflow/relink-offline-clips.html)
- **OpenTimelineIO** separates a clip's media reference from its available time range. OpenDirector also needs Host-local authorization and immutable content identity. [OpenTimelineIO schema](https://opentimelineio.readthedocs.io/en/latest/api/python/opentimelineio.schema.html)

## Decisions to confirm

- For large batches, propose registering links with an explicit verification state and computing full SHA-256 in the background with bounded concurrency. Decide when unverified files may be previewed and how generation and export wait for verification. Measure first-preview latency and NAS reads using the 10 GB case.
- Start with file selection and an explicit folder selection for batch relinking. Confirm which platform access grants survive restart and how the app requests access again.

## Acceptance criteria

- [ ] Import a batch of dozens of clips by reference from an external drive and repeat on a mounted NAS share. Include a 10 GB clip in each run. Verify that the project creates no full-size copies of the source clips. Reopen the project, seek in the large clip, add it to the timeline, and reference it from the Agent.
- [ ] Move the file or disconnect its drive. Verify the offline state, then relink an identical file and confirm the asset ID, nodes, and timeline edits survive.
- [ ] Change the contents at the original path. Verify that the project requires explicit replacement before using the new bytes.
- [ ] Export a timeline that uses linked media. Copy the media into the project, archive it, and verify playback on another machine without access to the source path.
- [ ] Remove a linked asset and verify the source file remains intact. Verify import and recovery flows in English and Chinese.
