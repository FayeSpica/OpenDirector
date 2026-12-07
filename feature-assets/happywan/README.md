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

[Provider setup](provider-setup.mp4) shows the Alibaba Cloud Model Studio provider and both HappyWan models being saved and reopened in English and Chinese.
[Canvas modes](canvas-modes.mp4) shows the earlier fixture run for a final-frame-only request, 70 mixed inputs, an edit and a forward extension. In the 70-input run the adapter sends 50 images, 10 videos and
10 audio clips. The [Agent walkthrough](agent-references.mp4) covers a
first-party upload of the same distribution of distinct files, reopening
the draft and sending the instruction through the normal Agent gateway.
[Mode receipts](mode-receipts.json) identify the requests and results.
The fixture returned the same playable video for each operation, so this
evidence covers request mapping, persistence and playback.

[提供商设置录像](provider-setup.mp4)覆盖中英文下选择阿里云百炼、保存并重开两个 HappyWan 模型。
[模式录像](canvas-modes.mp4)覆盖仅尾帧、70 个混合参考、
视频编辑和向后续写。[Agent 录像](agent-references.mp4)覆盖上传 70 个独立素材、
重开草稿和提交对话任务。[模式回执](mode-receipts.json)记录实际提交的媒体类型、
参数和结果。模型测试替身对各操作返回同一个可播放视频。

The [workspace setup recording](workspace-setup.mp4) shows the required
Workspace ID and region fields in Chinese and English. Save stays disabled
for a placeholder ID. A test workspace on an isolated local API is saved
and reopened under the selected region.

[工作空间配置录像](workspace-setup.mp4)覆盖中英文界面中的工作空间 ID 和地域。
保存会拦截占位 ID。录像用隔离的本地 API 保存测试工作空间并核对地域回显。

[Live Standard text-to-video output](live-standard-text.mp4) came from the
Beijing workspace using the canvas with HappyWan Standard on the adapter
at `a66a376c37fe91485ba7f108952fdc431561ced0`. The input was a Chinese
prompt describing a sunset lake, distant mountains and ambient lakeside
sound. The canvas requested 480P, 16:9, three seconds and audio. The
generated clip was saved and adopted in the project.

[标准版实网文生视频](live-standard-text.mp4)使用北京地域的百炼工作空间。
输入为夕阳湖面、远山和自然环境声的中文提示词，参数为 480P、16:9、3 秒和音频。
生成视频已保存并采用到画布。

[All seven live Standard cases](live-standard/README.md) include the original
provider outputs, the separate final frame, and the associated receipts.

[7 个标准版实网用例](live-standard/README.md)包含百炼返回的全部视频、独立尾帧和任务回执。
