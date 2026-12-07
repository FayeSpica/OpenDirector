# HappyWan canvas acceptance

The [recording](canvas-acceptance.mp4) shows the English and Chinese canvas.
Select the preconfigured HappyWan Prime node, run the text prompt, play the
result, then reload to verify that the clip is still available. The selected
node requests a final frame. The [receipt](receipt.json) identifies the job and
both stored outputs. The [video](fixture-output.mp4) contains a test tone, and
the [final frame](fixture-final-frame.jpg) is saved as a separate JPEG.

A local HTTP fixture supplied all provider responses. The backend
`tests/test_happywan_video.py` also checks 70 mixed references with real media
files, the provider request and recovery by task ID. Real Model Studio
credentials and creative quality are outside this recording.

[录像](canvas-acceptance.mp4)在中英文画布分别提交视频任务、播放产物并重开工程。
[任务回执](receipt.json)记录了模型、参数、测试视频和单独保存的 JPEG 尾帧。
远端响应由本地测试替身提供。

[Setup and canvas modes](canvas-modes.mp4) shows both presets being saved,
a final-frame-only request, 70 mixed inputs, an edit and a forward
extension. In the 70-input run the adapter sends 50 images, 10 videos and
10 audio clips. The [Agent walkthrough](agent-references.mp4) covers a
first-party upload of the same distribution of distinct files, reopening
the draft and sending the instruction through the normal Agent gateway.
[Mode receipts](mode-receipts.json) identify the requests and results.
The fixture returned the same playable video for each operation, so this
evidence covers request mapping, persistence and playback.

[模式录像](canvas-modes.mp4)覆盖模型保存、仅尾帧、70 个混合参考、
视频编辑和向后续写。[Agent 录像](agent-references.mp4)覆盖上传 70 个独立素材、
重开草稿和提交对话任务。[模式回执](mode-receipts.json)记录实际提交的媒体类型、
参数和结果。模型测试替身对各操作返回同一个可播放视频。
