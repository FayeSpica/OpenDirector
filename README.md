# Desktop workspace layout evidence

- Base `9f24de145389dab2186944d6fcc79acee5492dad`
- Candidate `71c3f6b352ea2f68f565cbe7eb88abbb4dc7b252`

The four screenshots compare the actual React workspace at 1291 × 907 in Chromium. The browser fixture supplies the macOS desktop bridge, a colored window backdrop and an isolated project. No user projects or live model credentials are involved.

Open a Canvas with the assistant docked on the right, then switch to Chat. On the base, the window backdrop shows through beside the dock, the Canvas shows an extra chat launcher, and the project controls disappear in Chat. On the candidate, the dock gutter matches the Canvas and the caption controls and title stay in place.

The candidate recording opens the project sidebar from Chat, switches to Canvas, collapses and reopens the assistant, then returns to Chat and reloads to verify sidebar persistence.
