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
